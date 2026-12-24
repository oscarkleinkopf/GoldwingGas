'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const card = require('../js/year-summary-card.js');
const summaryApi = require('../js/year-summary.js');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const i18nJs = fs.readFileSync(path.join(root, 'js/i18n.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

function sampleSummary(overrides) {
  return {
    year: 2026,
    fillups: 2,
    totalLiters: 412.5,
    totalCost: 589400,
    avgPricePerLiter: 589400 / 412.5,
    odometerKm: 5840,
    gpxKm: 120.4,
    gpxRides: 2,
    maintenanceCost: 0,
    maintenanceCount: 0,
    hasData: true,
    ...overrides
  };
}

function createMockCanvas() {
  const calls = [];
  const gradient = {
    addColorStop() {}
  };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    lineWidth: 1,
    fillRect() { calls.push('fillRect'); },
    fillText(text) { calls.push(['fillText', String(text)]); },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    clip() {},
    rect() {},
    createLinearGradient() { return gradient; },
    createRadialGradient() { return gradient; },
    measureText(text) { return { width: String(text).length * 12 }; },
    drawImage() { calls.push('drawImage'); }
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext(type) {
      assert.equal(type, '2d');
      return ctx;
    },
    toBlob(cb, type) {
      const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      cb(new Blob([png], { type: type || 'image/png' }));
    },
    toDataURL() {
      return 'data:image/png;base64,iVBORw0KGgo=';
    },
    _calls: calls,
    _ctx: ctx
  };
  return canvas;
}

function sliceFn(src, name) {
  const start = src.indexOf(`function ${name}`);
  assert.ok(start >= 0, `missing ${name}`);
  const end = src.indexOf('\nfunction ', start + 1);
  return src.slice(start, end > start ? end : undefined);
}

describe('year summary card helpers', () => {
  it('builds the PNG filename from the selected year', () => {
    assert.equal(card.yearSummaryCardFilename(2026), 'goldwinggas-resumen-2026.png');
    assert.equal(card.yearSummaryCardFilename('2025'), 'goldwinggas-resumen-2025.png');
  });

  it('formats the Spanish view-model with grouped liters, cost, and odometer km', () => {
    const view = card.buildYearSummaryCardViewModel(sampleSummary(), {
      lang: 'es',
      currency: '$',
      generatedDate: '2026-12-22'
    });
    assert.equal(view.width, 1080);
    assert.equal(view.height, 1350);
    assert.equal(view.brand, 'GOLDWINGGAS');
    assert.equal(view.title, 'Resumen 2026');
    assert.equal(view.litersValue, '412,5 L');
    assert.equal(view.costValue, '$589.400');
    assert.equal(view.kmValue, '5.840 km');
    assert.equal(view.fillupsText, '2 cargas');
    assert.match(view.avgPriceText, /\/L promedio$/);
    assert.equal(view.gpxText, 'GPX 120,4 km · 2 viajes');
    assert.equal(view.generatedDate, '2026-12-22');
    assert.equal(view.filename, 'goldwinggas-resumen-2026.png');
    assert.equal(view.bikeName, '');
  });

  it('formats the English view-model', () => {
    const view = card.buildYearSummaryCardViewModel(sampleSummary(), {
      lang: 'en',
      currency: '$',
      generatedDate: '2026-12-22'
    });
    assert.equal(view.title, 'Summary 2026');
    assert.equal(view.litersLabel, 'Liters');
    assert.equal(view.costLabel, 'Total spend');
    assert.equal(view.kmLabel, 'Kilometers');
    assert.equal(view.litersValue, '412.5 L');
    assert.equal(view.costValue, '$589,400');
    assert.equal(view.kmValue, '5,840 km');
    assert.equal(view.fillupsText, '2 fill-ups');
    assert.equal(view.gpxText, 'GPX 120.4 km · 2 rides');
  });

  it('shows an em dash when odometer km is missing and keeps GPX km separate', () => {
    const view = card.buildYearSummaryCardViewModel(sampleSummary({
      odometerKm: null,
      gpxKm: 80.5,
      gpxRides: 1
    }), { lang: 'es', generatedDate: '2026-12-22' });
    assert.equal(view.kmValue, '—');
    assert.equal(view.gpxText, 'GPX 80,5 km · 1 viaje');
    assert.equal(view.kmValue.includes('80'), false);
  });

  it('omits GPX when there are no rides and omits a bike name unless settings provide one', () => {
    const withoutGpx = card.buildYearSummaryCardViewModel(sampleSummary({
      gpxKm: 0,
      gpxRides: 0
    }), { lang: 'es', settings: { currency: '$' } });
    assert.equal(withoutGpx.gpxText, null);
    assert.equal(withoutGpx.bikeName, '');

    const named = card.buildYearSummaryCardViewModel(sampleSummary(), {
      lang: 'es',
      settings: { bikeName: '  GL-1000  ', currency: '$' }
    });
    assert.equal(named.bikeName, 'GL-1000');
  });

  it('does not treat a maintenance-only year as a fuel PNG card', async () => {
    const maintOnly = summaryApi.computeYearSummary({
      fuelLogs: [],
      maintLogs: [{ id: 'm-only', date: '2026-04-12', cost: 35000 }],
      rides: []
    }, 2026);
    assert.equal(maintOnly.hasData, true);
    assert.equal(maintOnly.fillups, 0);
    assert.equal(card.canRenderYearSummaryCard(maintOnly), false);
    const view = card.buildYearSummaryCardViewModel(maintOnly, { lang: 'es', generatedDate: '2026-12-22' });
    assert.equal(view.litersValue, '—');
    assert.equal(view.costValue, '—');
    assert.equal(view.kmValue, '—');
    assert.equal(view.fillupsText, 'Sin cargas');
    await assert.rejects(
      () => card.renderYearSummaryCard(maintOnly, { canvas: createMockCanvas(), skipFontWait: true, lang: 'es' }),
      /fuel records/
    );
  });

  it('does not invent seed figures when the annual summary has no real data', () => {
    const empty = summaryApi.computeYearSummary({
      isDemo: true,
      fuelLogs: [
        { id: 'seed-fuel-1', date: '2026-05-15', liters: 15.2, cost: 16500, odometer: 45150, isSeed: true }
      ],
      maintLogs: [],
      rides: []
    }, 2026);
    assert.equal(empty.hasData, false);
    const view = card.buildYearSummaryCardViewModel(empty, { lang: 'es', generatedDate: '2026-12-22' });
    assert.equal(view.hasData, false);
    assert.equal(view.litersValue, '—');
    assert.equal(view.costValue, '—');
    assert.equal(view.kmValue, '—');
    assert.equal(String(view.litersValue).includes('15'), false);
    assert.equal(String(view.costValue).includes('16'), false);
  });
});

describe('renderYearSummaryCard canvas export', () => {
  it('draws typography-only and returns a PNG blob without throwing', async () => {
    const canvas = createMockCanvas();
    const blob = await card.renderYearSummaryCard(sampleSummary(), {
      canvas,
      skipFontWait: true,
      lang: 'es',
      currency: '$',
      generatedDate: '2026-12-22'
    });
    assert.equal(canvas.width, 1080);
    assert.equal(canvas.height, 1350);
    assert.equal(blob instanceof Blob, true);
    assert.equal(blob.type, 'image/png');
    assert.ok(blob.size > 0);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    assert.equal(canvas._calls.includes('drawImage'), false);
    const texts = canvas._calls.filter((row) => Array.isArray(row) && row[0] === 'fillText').map((row) => row[1]);
    assert.ok(texts.includes('GOLDWINGGAS'));
    assert.ok(texts.includes('Resumen 2026'));
    assert.ok(texts.includes('412,5 L'));
    assert.ok(texts.includes('$589.400'));
    assert.ok(texts.includes('5.840 km'));
    assert.ok(texts.includes('2026-12-22'));
    assert.equal(texts.some((text) => /https?:\/\//i.test(text)), false);
  });

  it('falls back to toDataURL when toBlob returns null', async () => {
    const canvas = createMockCanvas();
    canvas.toBlob = (cb) => cb(null);
    const blob = await card.renderYearSummaryCard(sampleSummary({ odometerKm: null }), {
      canvas,
      skipFontWait: true,
      lang: 'en',
      generatedDate: '2026-12-22'
    });
    assert.equal(blob.type, 'image/png');
    assert.ok(blob.size > 0);
  });
});

describe('year summary card wiring', () => {
  it('loads year-summary-card.js before app.js and precaches it', () => {
    const cardAt = indexHtml.indexOf('js/year-summary-card.js');
    const summaryAt = indexHtml.indexOf('js/year-summary.js');
    const appAt = indexHtml.indexOf('app.js');
    assert.ok(summaryAt >= 0 && cardAt > summaryAt && appAt > cardAt);
    assert.match(swSrc, /goldwinggas-v18/);
    assert.match(swSrc, /\.\/js\/year-summary-card\.js/);
  });

  it('declares bilingual export labels and keeps the empty-state export gated', () => {
    assert.match(i18nJs, /Compartir \/ Descargar tarjeta/);
    assert.match(i18nJs, /Descargar tarjeta PNG/);
    assert.match(i18nJs, /Share \/ Download card/);
    assert.match(i18nJs, /Download PNG card/);
    assert.match(appJs, /year-summary-export-slot/);
    assert.match(appJs, /hasData !== true/);
    assert.match(appJs, /navigator\.canShare/);
    assert.match(appJs, /goldwinggas-resumen-/);
  });

  it('disables the export button with a preparing label until the PNG file is cached', () => {
    assert.match(i18nJs, /Preparando tarjeta\.\.\./);
    assert.match(i18nJs, /Preparing card\.\.\./);
    assert.match(appJs, /yearSummaryExportPreparingLabel/);
    assert.match(appJs, /btn\.disabled = preparing/);
    const clickFn = sliceFn(appJs, 'onYearSummaryExportClick');
    assert.match(clickFn, /navigator\.share/);
    assert.match(clickFn, /AbortError/);
    assert.match(clickFn, /downloadYearSummaryCard/);
  });

  it('re-enables the export button after a PNG render failure and retries on click', () => {
    const prepareFn = sliceFn(appJs, 'prepareYearSummaryCardExport', 'downloadYearSummaryCard');
    assert.match(prepareFn, /\.catch\(/);
    assert.match(prepareFn, /clearYearSummaryCardCache\(\)/);
    assert.match(prepareFn, /syncYearSummaryExportButton\(summary\)/);
    const syncFn = sliceFn(appJs, 'syncYearSummaryExportButton', 'clearYearSummaryCardCache');
    assert.match(syncFn, /yearSummaryCardCachePreparing/);
    assert.match(syncFn, /btn\.disabled = preparing/);
    assert.match(syncFn, /yearSummaryExportLabel\(\)/);
    const clickFn = sliceFn(appJs, 'onYearSummaryExportClick');
    assert.match(clickFn, /prepareYearSummaryCardExport\(summary\)/);
    assert.match(clickFn, /yearSummaryExportFailedLabel/);
    assert.match(clickFn, /notifyUser/);
    assert.match(i18nJs, /No se pudo generar la tarjeta PNG/);
    assert.match(i18nJs, /Could not generate the PNG card/);
  });

  it('wires optional settings.bikeName into Ajustes and the PNG signature', () => {
    assert.match(indexHtml, /id="settings-bike-name"/);
    assert.match(i18nJs, /Nombre de la moto/);
    assert.match(i18nJs, /Bike name/);
    assert.match(appJs, /settings-bike-name/);
    assert.match(appJs, /state\.settings\.bikeName/);
    assert.match(appJs, /typeof state\.settings\.bikeName !== 'string'/);
    const named = card.buildYearSummaryCardViewModel(sampleSummary(), {
      lang: 'es',
      settings: { bikeName: 'La Negra', currency: '$' }
    });
    assert.equal(named.bikeName, 'La Negra');
    const signature = card.yearSummaryCardSignature(sampleSummary(), {
      lang: 'es',
      settings: { bikeName: 'La Negra', currency: '$' },
      generatedDate: '2026-12-22'
    });
    assert.match(signature, /La Negra/);
  });
});

describe('PNG bottom strip wrap and fit', () => {
  it('wraps or shrinks fill-ups, avg price, and GPX so the strip stays inside 1080px', () => {
    const view = card.buildYearSummaryCardViewModel(sampleSummary({
      fillups: 128,
      avgPricePerLiter: 1234567,
      gpxKm: 12345.6,
      gpxRides: 99
    }), { lang: 'es', currency: '$', generatedDate: '2026-12-22' });
    const chips = [view.fillupsText, view.avgPriceText, view.gpxText];
    const layout = card.layoutYearSummaryCardStrip(chips, {
      maxWidth: 872,
      startSize: 26,
      minSize: 16,
      measureWidth: (text, size) => String(text).length * size * 0.62
    });
    assert.ok(layout.lines.length === 1 || layout.lines.length === 2);
    layout.lines.forEach((line) => {
      let width = 0;
      line.forEach((chip, index) => {
        if (index > 0) width += 18 + 8 + 18;
        width += String(chip).length * layout.fontSize * 0.62;
      });
      assert.ok(width <= 872, `strip line overflowed: ${width}`);
    });
    assert.ok(layout.fontSize <= 26);
    assert.ok(layout.fontSize >= 16);
  });

  it('draws all three secondary metrics without throwing on a mock canvas', async () => {
    const canvas = createMockCanvas();
    await card.renderYearSummaryCard(sampleSummary({
      fillups: 48,
      gpxKm: 980.4,
      gpxRides: 12
    }), {
      canvas,
      skipFontWait: true,
      lang: 'es',
      currency: '$',
      generatedDate: '2026-12-22',
      settings: { bikeName: 'La Negra' }
    });
    const texts = canvas._calls.filter((row) => Array.isArray(row) && row[0] === 'fillText').map((row) => row[1]);
    assert.ok(texts.includes('La Negra'));
    assert.ok(texts.some((text) => /cargas/.test(text)));
    assert.ok(texts.some((text) => /\/L promedio$/.test(text)));
    assert.ok(texts.some((text) => /^GPX /.test(text)));
  });

  it('revokes download object URLs after at least 10000 ms', () => {
    const fn = sliceFn(appJs, 'downloadBlob');
    const match = fn.match(/setTimeout\(\s*\(\)\s*=>\s*URL\.revokeObjectURL\(url\)\s*,\s*(\d+)\s*\)/);
    assert.ok(match, 'downloadBlob must revoke the object URL on a timer');
    assert.ok(Number(match[1]) >= 10000, `revoke timeout ${match[1]} is below 10000 ms`);
  });
});
