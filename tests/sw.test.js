'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function cacheVersionFromSw(src) {
  const match = src.match(/const CACHE_VERSION = '([^']+)'/);
  assert.ok(match, 'sw.js must declare CACHE_VERSION');
  return match[1];
}

function shareInboxFromSw(src) {
  const match = src.match(/const SHARE_INBOX = '([^']+)'/);
  assert.ok(match, 'sw.js must declare SHARE_INBOX');
  return match[1];
}

function shellAssetsFromSw(src) {
  const match = src.match(/const SHELL_ASSETS = \[([\s\S]*?)\];/);
  assert.ok(match, 'sw.js must declare SHELL_ASSETS');
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

function isRemoteUrl(href) {
  return /^(?:https?:)?\/\//i.test(href);
}

function normalizeLocalAsset(href) {
  if (!href || isRemoteUrl(href) || href.startsWith('data:') || href.startsWith('#')) {
    return null;
  }
  const cleaned = href.split('?')[0].split('#')[0].replace(/^\.\//, '');
  if (!cleaned || cleaned === '/') return './';
  return `./${cleaned}`;
}

function localScriptAndStylesheetHrefs(html) {
  const hrefs = [];
  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
    hrefs.push(match[1]);
  }
  for (const match of html.matchAll(/<link\b[^>]*\brel=["']stylesheet["'][^>]*>/gi)) {
    const href = match[0].match(/\bhref=["']([^"']+)["']/i);
    if (href) hrefs.push(href[1]);
  }
  for (const match of html.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']stylesheet["'][^>]*>/gi)) {
    hrefs.push(match[1]);
  }
  return [...new Set(hrefs.map(normalizeLocalAsset).filter(Boolean))];
}

function localIndexAssets(html) {
  const hrefs = [];
  for (const match of html.matchAll(/\b(?:src|href)=["']([^"']+)["']/gi)) {
    const normalized = normalizeLocalAsset(match[1]);
    if (normalized) hrefs.push(normalized);
  }
  return [...new Set(hrefs)];
}

function createCacheStorage() {
  const stores = new Map();

  function bucket(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  }

  function requestKey(request) {
    return typeof request === 'string' ? request : request.url;
  }

  function openCache(name) {
    const entries = bucket(name);
    return {
      async put(request, response) {
        entries.set(requestKey(request), response);
      },
      async match(request) {
        return entries.get(requestKey(request));
      },
      async keys() {
        return [...entries.keys()];
      },
      async delete(request) {
        return entries.delete(requestKey(request));
      },
      async addAll(urls) {
        for (const url of urls) {
          entries.set(url, new Response(`cached:${url}`, { status: 200 }));
        }
      }
    };
  }

  return {
    stores,
    caches: {
      async open(name) {
        bucket(name);
        return openCache(name);
      },
      async keys() {
        return [...stores.keys()];
      },
      async delete(name) {
        return stores.delete(name);
      },
      async match(request) {
        const key = requestKey(request);
        for (const entries of stores.values()) {
          if (entries.has(key)) return entries.get(key);
        }
        return undefined;
      }
    }
  };
}

function loadServiceWorker() {
  const listeners = Object.create(null);
  const storage = createCacheStorage();
  const selfObj = {
    location: { origin: 'https://goldwinggas.test' },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    addEventListener(type, handler) {
      listeners[type] = handler;
    }
  };

  const context = {
    self: selfObj,
    caches: storage.caches,
    addEventListener: selfObj.addEventListener,
    Response,
    URL,
    console,
    fetch: async () => {
      throw new Error('network disabled in sw tests');
    }
  };
  context.globalThis = context;

  vm.runInNewContext(swSrc, context, { filename: 'sw.js' });
  return { listeners, storage, self: selfObj };
}

async function dispatchExtendable(handler, extra) {
  assert.equal(typeof handler, 'function', 'service worker handler missing');
  let pending = Promise.resolve();
  const event = {
    ...extra,
    waitUntil(promise) {
      pending = Promise.resolve(promise);
    }
  };
  handler(event);
  await pending;
}

describe('sw.js precache covers local index.html assets', () => {
  const shell = shellAssetsFromSw(swSrc);

  it('lists every local script and stylesheet from index.html', () => {
    const required = localScriptAndStylesheetHrefs(indexHtml);
    assert.ok(required.includes('./js/honest-data.js'));
    assert.ok(required.includes('./js/date-csv-utils.js'));
    assert.ok(required.includes('./js/year-summary.js'));
    assert.ok(required.includes('./js/year-summary-card.js'));
    assert.ok(required.includes('./style.css'));
    assert.ok(required.includes('./app.js'));
    for (const asset of required) {
      assert.ok(
        shell.includes(asset),
        `${asset} is referenced by index.html but missing from SHELL_ASSETS`
      );
    }
  });

  it('lists every other local index.html asset used by the shell', () => {
    const required = localIndexAssets(indexHtml).filter((asset) => asset !== './');
    for (const asset of required) {
      assert.ok(
        shell.includes(asset),
        `${asset} is referenced by index.html but missing from SHELL_ASSETS`
      );
      const diskPath = path.join(root, asset.replace(/^\.\//, ''));
      assert.equal(fs.existsSync(diskPath), true, `${asset} is listed but missing on disk`);
    }
  });

  it('precaches the Corte 1 and Corte 2 modules plus the rest of js/', () => {
    for (const file of [
      './js/sanitize.js',
      './js/date-csv-utils.js',
      './js/i18n.js',
      './js/ocr-enhance.js',
      './js/report.js',
      './js/honest-data.js',
      './js/year-summary.js',
      './js/year-summary-card.js'
    ]) {
      assert.ok(shell.includes(file), `${file} missing from SHELL_ASSETS`);
    }
  });

  it('bumps CACHE_VERSION so installed PWAs recache the new shell', () => {
    const version = cacheVersionFromSw(swSrc);
    assert.match(version, /^goldwinggas-v\d+$/);
    assert.notEqual(version, 'goldwinggas-v9');
    assert.notEqual(version, 'goldwinggas-v10');
  });

  it('keeps SHARE_INBOX aligned with the cache name read by app.js', () => {
    const inbox = shareInboxFromSw(swSrc);
    assert.equal(inbox, 'goldwinggas-share-inbox');
    assert.match(appJs, /caches\.open\('goldwinggas-share-inbox'\)/);
    assert.match(swSrc, /caches\.open\(SHARE_INBOX\)/);
  });
});

describe('sw.js activate cache pruning', () => {
  let harness;
  const cacheVersion = cacheVersionFromSw(swSrc);
  const shareInbox = shareInboxFromSw(swSrc);
  const gpxKey = './share-inbox/1700000000000-0.gpx';
  const gpxBody = '<?xml version="1.0"?><gpx version="1.1" creator="Beeline"><trk><name>Ruta</name></trk></gpx>';

  beforeEach(async () => {
    harness = loadServiceWorker();
    const staleV1 = await harness.storage.caches.open('goldwing-gas-v1');
    await staleV1.put('./index.html', new Response('old-v1'));
    const staleOld = await harness.storage.caches.open('old-cache');
    await staleOld.put('./app.js', new Response('old-app'));
    const previousShell = await harness.storage.caches.open('goldwinggas-v9');
    await previousShell.put('./style.css', new Response('old-css'));
    const currentShell = await harness.storage.caches.open(cacheVersion);
    await currentShell.put('./index.html', new Response('current-shell'));
    const inbox = await harness.storage.caches.open(shareInbox);
    await inbox.put(
      gpxKey,
      new Response(gpxBody, {
        headers: {
          'Content-Type': 'application/gpx+xml',
          'X-Filename': encodeURIComponent('beeline-ruta.gpx')
        }
      })
    );
  });

  it('deletes stale app caches, keeps CACHE_VERSION, and preserves the GPX inbox entry', async () => {
    await dispatchExtendable(harness.listeners.activate);

    const remaining = await harness.storage.caches.keys();
    assert.equal(remaining.includes('goldwing-gas-v1'), false);
    assert.equal(remaining.includes('old-cache'), false);
    assert.equal(remaining.includes('goldwinggas-v9'), false);
    assert.equal(remaining.includes(cacheVersion), true);
    assert.equal(remaining.includes(shareInbox), true);

    const shell = await harness.storage.caches.open(cacheVersion);
    const shellHit = await shell.match('./index.html');
    assert.ok(shellHit);
    assert.equal(await shellHit.text(), 'current-shell');

    const inbox = await harness.storage.caches.open(shareInbox);
    const stored = await inbox.match(gpxKey);
    assert.ok(stored, 'shared GPX entry was wiped during activate');
    assert.equal(await stored.text(), gpxBody);
    assert.equal(stored.headers.get('Content-Type'), 'application/gpx+xml');
    assert.equal(decodeURIComponent(stored.headers.get('X-Filename')), 'beeline-ruta.gpx');
    assert.deepEqual(await inbox.keys(), [gpxKey]);
  });

  it('install precaches honest-data.js and date-csv-utils.js into CACHE_VERSION', async () => {
    await dispatchExtendable(harness.listeners.install);
    const shell = await harness.storage.caches.open(cacheVersion);
    const honest = await shell.match('./js/honest-data.js');
    const dates = await shell.match('./js/date-csv-utils.js');
    assert.ok(honest, 'install did not precache ./js/honest-data.js');
    assert.ok(dates, 'install did not precache ./js/date-csv-utils.js');
    const keys = await shell.keys();
    for (const asset of shellAssetsFromSw(swSrc)) {
      assert.ok(keys.includes(asset), `install did not precache ${asset}`);
    }
  });
});
