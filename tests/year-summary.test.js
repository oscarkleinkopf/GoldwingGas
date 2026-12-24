'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const summary = require('../js/year-summary.js');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const i18nJs = fs.readFileSync(path.join(root, 'js/i18n.js'), 'utf8');

function fuel(overrides) {
  return {
    id: 'fuel-1',
    date: '2026-06-01',
    odometer: 45200,
    liters: 15.2,
    cost: 16500,
    type: 'Turismo',
    isSeed: false,
    ...overrides
  };
}

function emptyState(overrides) {
  return {
    fuelLogs: [],
    maintLogs: [],
    rides: [],
    settings: { currency: '$', lang: 'es' },
    ...overrides
  };
}

describe('extractIsoYear', () => {
  it('reads the year from YYYY-MM-DD without Date timezone shifts', () => {
    assert.equal(summary.extractIsoYear('2026-01-01'), 2026);
    assert.equal(summary.extractIsoYear('2025-12-31'), 2025);
  });

  it('returns null for invalid or non-ISO strings', () => {
    assert.equal(summary.extractIsoYear(''), null);
    assert.equal(summary.extractIsoYear('2026-1-01'), null);
    assert.equal(summary.extractIsoYear('2026/01/01'), null);
    assert.equal(summary.extractIsoYear('01-01-2026'), null);
    assert.equal(summary.extractIsoYear('2026-01-01T00:00:00'), null);
    assert.equal(summary.extractIsoYear(null), null);
    assert.equal(summary.extractIsoYear(20260101), null);
  });

  it('keeps 2026-01-01 as 2026 even when Date would shift it in UTC-3', () => {
    const result = spawnSync(process.execPath, ['-e', `
      const { extractIsoYear } = require(${JSON.stringify(path.join(root, 'js/year-summary.js'))});
      const shifted = new Date('2026-01-01').getFullYear();
      process.stdout.write(JSON.stringify({
        extracted: extractIsoYear('2026-01-01'),
        shifted
      }));
    `], {
      encoding: 'utf8',
      env: { ...process.env, TZ: 'America/Santiago' }
    });
    assert.equal(result.status, 0, result.stderr);
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.extracted, 2026);
    assert.equal(parsed.shifted, 2025);
  });
});

describe('getAvailableSummaryYears', () => {
  it('always includes the current year and sorts descending', () => {
    const years = summary.getAvailableSummaryYears(emptyState({
      fuelLogs: [
        fuel({ id: 'a', date: '2024-03-01' }),
        fuel({ id: 'b', date: '2025-08-12' })
      ]
    }), 2026);
    assert.deepEqual(years, [2026, 2025, 2024]);
  });

  it('ignores seed years and includes non-seed rides and maintenance', () => {
    const years = summary.getAvailableSummaryYears(emptyState({
      fuelLogs: [fuel({ id: 'seed-fuel-1', date: '2023-05-01', isSeed: true })],
      rides: [{ id: 'r1', date: '2025-11-02', distanceKm: 40 }],
      maintLogs: [{ id: 'm1', date: '2024-07-01', cost: 1000 }]
    }), 2026);
    assert.deepEqual(years, [2026, 2025, 2024]);
  });
});

describe('computeYearSummary seed exclusion', () => {
  it('returns hasData false for a seed-only / demo state', () => {
    const seedState = emptyState({
      isDemo: true,
      fuelLogs: [
        fuel({ id: 'seed-fuel-1', isSeed: true, liters: 15.2, cost: 16500, odometer: 45150 }),
        fuel({ id: 'seed-fuel-2', isSeed: true, date: '2026-05-28', liters: 14.8, cost: 16100, odometer: 45360 })
      ],
      maintLogs: [{ id: 'seed-maint-1', date: '2026-05-10', cost: 120000, isSeed: true }]
    });
    const result = summary.computeYearSummary(seedState, 2026);
    assert.equal(result.hasData, false);
    assert.equal(result.fillups, 0);
    assert.equal(result.totalLiters, 0);
    assert.equal(result.totalCost, 0);
    assert.equal(result.odometerKm, null);
  });

  it('ignores isSeed entries mixed with real logs', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [
        fuel({ id: 'seed-fuel-1', isSeed: true, liters: 99, cost: 99999, odometer: 99999 }),
        fuel({ id: 'real-1', liters: 10, cost: 12000, odometer: 41000, date: '2026-03-01' }),
        fuel({ id: 'real-2', liters: 12, cost: 14000, odometer: 42000, date: '2026-08-01' })
      ]
    }), 2026);
    assert.equal(result.hasData, true);
    assert.equal(result.fillups, 2);
    assert.equal(result.totalLiters, 22);
    assert.equal(result.totalCost, 26000);
    assert.equal(result.odometerKm, 1000);
  });
});

describe('computeYearSummary liters and cost', () => {
  it('sums finite liters > 0 and finite cost >= 0, skipping missing values', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [
        fuel({ id: 'a', liters: 10.5, cost: 10000, date: '2026-02-01', odometer: 40000 }),
        fuel({ id: 'b', liters: null, cost: 5000, date: '2026-03-01', odometer: 40100 }),
        fuel({ id: 'c', liters: 0, cost: 0, date: '2026-04-01', odometer: 40200 }),
        fuel({ id: 'd', liters: 'x', cost: undefined, date: '2026-05-01', odometer: 40300 }),
        fuel({ id: 'e', liters: 4.5, cost: 6000, date: '2026-06-01', odometer: 40400 })
      ]
    }), 2026);
    assert.equal(result.fillups, 5);
    assert.equal(result.totalLiters, 15);
    assert.equal(result.totalCost, 21000);
    assert.equal(result.avgPricePerLiter, 21000 / 15);
  });

  it('returns avgPricePerLiter null when liters or cost cannot form a rate', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [fuel({ liters: 0, cost: 0, odometer: 41000 })]
    }), 2026);
    assert.equal(result.avgPricePerLiter, null);
  });
});

describe('computeYearSummary odometer km', () => {
  it('excludes odometer 0 from km calculation', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [
        fuel({ id: 'z', date: '2026-01-10', odometer: 0, liters: 8, cost: 9000 }),
        fuel({ id: 'a', date: '2026-06-01', odometer: 45200, liters: 15, cost: 16000 })
      ]
    }), 2026);
    assert.equal(result.fillups, 2);
    assert.equal(result.odometerKm, null);
  });

  it('uses the last prior-year odometer as the base', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [
        fuel({ id: 'p', date: '2025-12-20', odometer: 40000, liters: 14, cost: 15000 }),
        fuel({ id: 'y', date: '2026-06-01', odometer: 45200, liters: 15, cost: 16000 })
      ]
    }), 2026);
    assert.equal(result.odometerKm, 5200);
    assert.equal(result.baseOdo, 40000);
    assert.equal(result.maxOdoInYear, 45200);
  });

  it('uses min/max in-year readings when there is no prior-year base', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [
        fuel({ id: 'a', date: '2026-02-01', odometer: 41000, liters: 12, cost: 13000 }),
        fuel({ id: 'b', date: '2026-09-01', odometer: 44500, liters: 14, cost: 15000 })
      ]
    }), 2026);
    assert.equal(result.odometerKm, 3500);
  });

  it('returns null km when there is only one in-year reading and no prior base', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [
        fuel({ id: 'a', date: '2026-06-01', odometer: 45200, liters: 15, cost: 16000 })
      ]
    }), 2026);
    assert.equal(result.hasData, true);
    assert.equal(result.odometerKm, null);
  });

  it('never reports negative km when the year max is below the prior base', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [
        fuel({ id: 'p', date: '2025-12-20', odometer: 46000, liters: 14, cost: 15000 }),
        fuel({ id: 'y', date: '2026-06-01', odometer: 45200, liters: 15, cost: 16000 })
      ]
    }), 2026);
    assert.equal(result.odometerKm, null);
  });
});

describe('computeYearSummary GPX and maintenance', () => {
  it('sums GPX km separately and never mixes them into odometerKm', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [
        fuel({ id: 'a', date: '2026-02-01', odometer: 41000, liters: 12, cost: 13000 }),
        fuel({ id: 'b', date: '2026-09-01', odometer: 44500, liters: 14, cost: 15000 })
      ],
      rides: [
        { id: 'r1', date: '2026-03-10', distanceKm: 80.5 },
        { id: 'r2', date: '2026-04-02', distanceKm: 19.5 },
        { id: 'r3', date: '2025-12-01', distanceKm: 200 },
        { id: 'r4', date: '2026-05-01', distanceKm: 0 },
        { id: 'seed-ride', date: '2026-07-01', distanceKm: 999, isSeed: true }
      ]
    }), 2026);
    assert.equal(result.odometerKm, 3500);
    assert.equal(result.gpxKm, 100);
    assert.equal(result.gpxRides, 3);
    assert.notEqual(result.odometerKm, result.odometerKm + result.gpxKm);
  });

  it('marks a maintenance-only year as having data but not as a fuel PNG card', () => {
    const result = summary.computeYearSummary(emptyState({
      maintLogs: [{ id: 'm-only', date: '2026-04-12', cost: 35000, type: 'Cambio de Aceite y Filtro' }]
    }), 2026);
    assert.equal(result.hasData, true);
    assert.equal(result.fillups, 0);
    assert.equal(result.maintenanceCount, 1);
    assert.equal(result.totalLiters, 0);
    assert.equal(result.totalCost, 0);
    assert.equal(summary.canExportYearSummaryCard(result), false);
  });

  it('keeps maintenance spend out of fuel totalCost', () => {
    const result = summary.computeYearSummary(emptyState({
      fuelLogs: [fuel({ liters: 10, cost: 12000, odometer: 41000 })],
      maintLogs: [
        { id: 'm1', date: '2026-05-10', cost: 35000 },
        { id: 'seed-maint-1', date: '2026-05-10', cost: 120000, isSeed: true }
      ]
    }), 2026);
    assert.equal(result.totalCost, 12000);
    assert.equal(result.maintenanceCost, 35000);
    assert.equal(result.maintenanceCount, 1);
  });
});

describe('year summary wiring', () => {
  it('loads year-summary.js before app.js', () => {
    const summaryAt = indexHtml.indexOf('js/year-summary.js');
    const appAt = indexHtml.indexOf('app.js');
    assert.ok(summaryAt >= 0 && appAt > summaryAt);
  });

  it('loads year-summary-card.js after year-summary.js and before app.js', () => {
    const summaryAt = indexHtml.indexOf('js/year-summary.js');
    const cardAt = indexHtml.indexOf('js/year-summary-card.js');
    const appAt = indexHtml.indexOf('app.js');
    assert.ok(summaryAt >= 0 && cardAt > summaryAt && appAt > cardAt);
  });

  it('re-renders the annual card from updateUI and uses textContent', () => {
    assert.match(appJs, /function renderYearSummaryCard\(/);
    assert.match(appJs, /renderYearSummaryCard\(\)/);
    const start = appJs.indexOf('function renderYearSummaryCard');
    const end = appJs.indexOf('function ', start + 1);
    const fn = appJs.slice(start, end > start ? end : undefined);
    assert.match(fn, /textContent/);
    assert.equal(fn.includes('innerHTML'), false);
  });

  it('declares bilingual year-summary strings', () => {
    assert.match(i18nJs, /'yearSummary\.title'/);
    assert.match(i18nJs, /'yearSummary\.empty'/);
    assert.match(i18nJs, /Aún no hay registros reales en \{year\}/);
    assert.match(i18nJs, /No real logs recorded in \{year\} yet/);
    assert.match(i18nJs, /'yearSummary\.fillupsOne'/);
    assert.match(appJs, /useGrouping:\s*true/);
  });
});
