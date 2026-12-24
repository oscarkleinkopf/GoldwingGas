'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const manifestRaw = fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8');

function sliceBetween(src, startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  assert.ok(start >= 0, `missing ${startMarker}`);
  const end = src.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, `could not bound ${startMarker}`);
  return src.slice(start, end);
}

function makeChartDom(ids) {
  const nodes = Object.create(null);
  for (const id of ids) {
    const wrap = {
      _note: null,
      querySelector(sel) {
        return sel === '.chart-offline-placeholder' ? this._note : null;
      },
      appendChild(el) {
        this._note = el;
      }
    };
    nodes[id] = {
      id,
      hidden: false,
      parentElement: wrap,
      closest(sel) {
        return sel === '.chart-wrapper' ? wrap : null;
      },
      getContext() {
        throw new Error(`getContext should not run for ${id} when Chart is missing`);
      }
    };
  }
  return {
    nodes,
    document: {
      getElementById(id) {
        return nodes[id] || null;
      },
      createElement() {
        return { className: '', hidden: false, textContent: '' };
      },
      querySelector() {
        return null;
      }
    }
  };
}

describe('manifest.webmanifest', () => {
  it('is valid JSON with a relative id that matches start_url and scope', () => {
    const manifest = JSON.parse(manifestRaw);
    assert.equal(manifest.id, './');
    assert.equal(manifest.start_url, './');
    assert.equal(manifest.scope, './');
    assert.notEqual(manifest.id, '/');
    assert.equal(typeof manifest.name, 'string');
    assert.ok(manifest.share_target);
    assert.equal(manifest.share_target.action, './share-target');
  });
});

describe('offline Chart and Tesseract guards', () => {
  it('declares availability helpers and honest fallback copy', () => {
    assert.match(appJs, /function isChartAvailable\(/);
    assert.match(appJs, /function isTesseractAvailable\(/);
    assert.match(appJs, /OCR no disponible sin conexión; puedes ingresar los datos manualmente/);
    assert.match(appJs, /Gráfico no disponible sin conexión/);
    assert.match(indexHtml, /Nueva versión disponible/);
    assert.match(indexHtml, /id="btn-sw-reload"/);
    assert.match(indexHtml, /Actualizar/);
  });

  it('guards every Chart construction behind isChartAvailable', () => {
    const renderFuel = sliceBetween(appJs, 'function renderFuelChart', 'let costChart');
    const extra = sliceBetween(appJs, 'function renderExtraCharts', 'function initFormListeners');
    const styleChart = sliceBetween(appJs, 'function updateEfficiencyStyleChart', '// ==========================================');
    assert.match(renderFuel, /if\s*\(\s*!isChartAvailable\(\)\s*\)/);
    assert.match(extra, /if\s*\(\s*!isChartAvailable\(\)\s*\)/);
    assert.match(styleChart, /if\s*\(\s*!isChartAvailable\(\)\s*\)/);
    const chartNews = [...appJs.matchAll(/new Chart\(/g)];
    assert.equal(chartNews.length, 5);
  });

  it('guards fuel, maintenance, and batch OCR behind isTesseractAvailable', () => {
    const fuelOcr = sliceBetween(appJs, 'function handleOcrImage', 'function parseOcrResults');
    const maintOcr = sliceBetween(appJs, 'function handleMaintOcrImage', 'function parseMaintOcrResults');
    const batch = sliceBetween(appJs, 'async function processBatchFiles', 'function renderBatchFuelReviewCard');
    const runner = sliceBetween(appJs, 'function runTesseractOCR', 'function formatDateString');
    assert.match(fuelOcr, /if\s*\(\s*!isTesseractAvailable\(\)\s*\)/);
    assert.match(maintOcr, /if\s*\(\s*!isTesseractAvailable\(\)\s*\)/);
    assert.match(batch, /if\s*\(\s*!isTesseractAvailable\(\)\s*\)/);
    assert.match(runner, /if\s*\(\s*!isTesseractAvailable\(\)\s*\)/);
    assert.match(fuelOcr, /notifyOcrUnavailable\(\)/);
    assert.match(maintOcr, /notifyOcrUnavailable\(\)/);
    assert.match(batch, /notifyOcrUnavailable\(\)/);
  });

  it('isChartAvailable and chart placeholders do not throw when Chart is missing', () => {
    const helpers = sliceBetween(appJs, 'const CHART_OFFLINE_MESSAGE', '// Chart.js Graph Rendering');
    const renderFuel = sliceBetween(appJs, 'function renderFuelChart', 'let costChart');
    const extra = sliceBetween(appJs, 'function renderExtraCharts', 'function initFormListeners');
    const styleChart = sliceBetween(appJs, 'function updateEfficiencyStyleChart', '// ==========================================');
    const dom = makeChartDom(['fuelChart', 'costChart', 'histChart', 'serviceGapChart', 'efficiencyStyleChart']);
    const context = {
      document: dom.document,
      realFuelLogs: () => [{ date: '2026-05-15', efficiency: 15.2, cost: 16500 }],
      realMaintLogs: () => [],
      calculateStats: () => {},
      statsBaselineOdo: () => 0,
      dateCsvApi: () => null,
      getDateLocale: () => 'es-ES',
      state: { settings: { currency: '$' } },
      fuelChart: null,
      costChart: null,
      histChart: null,
      serviceGapChart: null,
      efficiencyStyleChart: null
    };
    vm.runInNewContext(
      `${helpers}\n${renderFuel}\n${extra}\n${styleChart}\nthis.isChartAvailable = isChartAvailable;\nthis.renderFuelChart = renderFuelChart;\nthis.renderExtraCharts = renderExtraCharts;\nthis.updateEfficiencyStyleChart = updateEfficiencyStyleChart;`,
      context
    );

    assert.equal(context.isChartAvailable(), false);
    assert.doesNotThrow(() => context.renderFuelChart());
    assert.doesNotThrow(() => context.renderExtraCharts());
    assert.doesNotThrow(() => context.updateEfficiencyStyleChart());
    assert.equal(dom.nodes.fuelChart.hidden, true);
    assert.equal(dom.nodes.fuelChart.parentElement._note.textContent.includes('Gráfico no disponible sin conexión'), true);
    assert.equal(dom.nodes.costChart.parentElement._note.hidden, false);
    assert.equal(dom.nodes.efficiencyStyleChart.hidden, true);
  });

  it('isTesseractAvailable is false without Tesseract and notifyOcrUnavailable shows the honest toast', () => {
    const helpers = sliceBetween(appJs, 'const CHART_OFFLINE_MESSAGE', 'function showChartOfflinePlaceholder');
    const toasts = [];
    const context = {
      notifyUser(message, type) {
        toasts.push({ message, type });
      }
    };
    vm.runInNewContext(
      `${helpers}\nthis.isTesseractAvailable = isTesseractAvailable;\nthis.notifyOcrUnavailable = notifyOcrUnavailable;\nthis.OCR_OFFLINE_MESSAGE = OCR_OFFLINE_MESSAGE;`,
      context
    );
    assert.equal(context.isTesseractAvailable(), false);
    assert.doesNotThrow(() => context.notifyOcrUnavailable());
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].message, 'OCR no disponible sin conexión; puedes ingresar los datos manualmente');
    assert.equal(toasts[0].type, 'error');
  });

  it('runTesseractOCR rejects cleanly when Tesseract is missing', async () => {
    const helpers = sliceBetween(appJs, 'const CHART_OFFLINE_MESSAGE', 'function showChartOfflinePlaceholder');
    const runner = sliceBetween(appJs, 'function runTesseractOCR', 'function formatDateString');
    const context = {
      notifyUser() {},
      tesseractRecognizeOptions() {
        return {};
      }
    };
    vm.runInNewContext(
      `${helpers}\n${runner}\nthis.runTesseractOCR = runTesseractOCR;`,
      context
    );
    await assert.rejects(
      () => context.runTesseractOCR('data:image/png;base64,aaa', () => {}),
      /OCR no disponible sin conexión/
    );
  });
});

describe('service worker update is user-initiated', () => {
  it('does not skipWaiting on install and reloads only after Actualizar', () => {
    assert.match(swSrc, /const CACHE_VERSION = 'goldwinggas-v17'/);
    assert.match(swSrc, /event\.data\.type === 'SKIP_WAITING'/);
    const install = sliceBetween(swSrc, "self.addEventListener('install'", "self.addEventListener('activate'");
    assert.equal(install.includes('skipWaiting'), false);
    const controller = sliceBetween(appJs, "navigator.serviceWorker.addEventListener('controllerchange'", 'function showSwUpdateBanner');
    assert.match(controller, /if\s*\(\s*!pendingSwUpdateReload\s*\)\s*return/);
    assert.match(controller, /hasBlockingUiForReload\(\)/);
    assert.match(appJs, /function applyPendingServiceWorkerUpdate/);
    assert.match(appJs, /reg\.waiting/);
  });
});
