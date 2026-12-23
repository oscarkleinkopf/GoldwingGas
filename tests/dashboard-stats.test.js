'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const honest = require('../js/honest-data.js');
const utils = require('../js/date-csv-utils.js');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function sliceFn(src, name, nextName) {
  const start = src.indexOf(`function ${name}`);
  assert.ok(start >= 0, `missing ${name}`);
  const end = nextName ? src.indexOf(`function ${nextName}`, start + 1) : src.indexOf('\nfunction ', start + 1);
  assert.ok(end > start, `could not bound ${name}`);
  return src.slice(start, end);
}

describe('dashboard stats exclude seed rows', () => {
  it('nonSeedLogs drops isSeed entries and keeps real logs', () => {
    const logs = honest.nonSeedLogs([
      { id: 'seed-fuel-1', liters: 15.2, cost: 16500, odometer: 45150, isSeed: true },
      { id: 'user-fuel-1', liters: 10, cost: 12000, odometer: 46000 }
    ]);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].id, 'user-fuel-1');
  });

  it('calculateStats reads realFuelLogs/realMaintLogs instead of raw seed arrays', () => {
    const statsFn = sliceFn(appJs, 'calculateStats', 'updateGauges');
    assert.match(statsFn, /realFuelLogs\(\)/);
    assert.match(statsFn, /realMaintLogs\(\)/);
    assert.match(statsFn, /isSeedLog/);
    assert.match(statsFn, /statsBaselineOdo\(\)/);
    assert.match(appJs, /function statsBaselineOdo\(/);
    assert.match(appJs, /function hasSeedLogs\(/);
    assert.equal(statsFn.includes('state.fuelLogs.reduce'), false);
    assert.equal(statsFn.includes('Math.max(...state.fuelLogs.map'), false);
  });

  it('seed-only totals stay empty while mixed logs keep only real figures', () => {
    const seedFuel = [
      { id: 'seed-fuel-1', date: '2026-05-15', liters: 15.2, cost: 16500, odometer: 45150, isSeed: true },
      { id: 'seed-fuel-2', date: '2026-05-28', liters: 14.8, cost: 16100, odometer: 45360, isSeed: true }
    ];
    const seedMaint = [
      { id: 'seed-maint-1', date: '2026-05-10', odometer: 45000, cost: 120000, isSeed: true }
    ];
    const realFuel = honest.nonSeedLogs(seedFuel);
    const realMaint = honest.nonSeedLogs(seedMaint);
    assert.equal(realFuel.length, 0);
    assert.equal(realMaint.length, 0);
    assert.equal(utils.computeTotalDistance(realFuel, realMaint, 45000), 0);

    const mixedFuel = honest.nonSeedLogs([
      ...seedFuel,
      { id: 'user-1', date: '2026-07-01', liters: 10, cost: 11000, odometer: 46000 },
      { id: 'user-2', date: '2026-07-20', liters: 12, cost: 13000, odometer: 46200 }
    ]);
    const totalFuel = mixedFuel.reduce((sum, log) => sum + log.liters, 0);
    const totalCost = mixedFuel.reduce((sum, log) => sum + log.cost, 0);
    assert.equal(totalFuel, 22);
    assert.equal(totalCost, 24000);
    // While seed rows remain, the sample initialOdo must not inflate real km.
    assert.equal(utils.computeTotalDistance(mixedFuel, [], 0), 200);
    assert.equal(utils.computeTotalDistance(mixedFuel, [], 45000), 1200);
  });

  it('dashboard gauges, lamps, and extra charts consume the seed-filtered stats path', () => {
    assert.match(appJs, /function realFuelLogs\(/);
    assert.match(appJs, /function realMaintLogs\(/);
    const lamps = sliceFn(appJs, 'updateMaintenanceStatus', 'getLampId');
    assert.match(lamps, /realMaintLogs\(\)/);
    const extra = sliceFn(appJs, 'renderExtraCharts', 'initFormListeners');
    assert.match(extra, /realFuelLogs\(\)/);
    assert.match(extra, /realMaintLogs\(\)/);
    const styleChart = sliceFn(appJs, 'updateEfficiencyStyleChart');
    assert.match(styleChart, /realFuelLogs\(\)/);
    assert.match(styleChart, /statsBaselineOdo\(\)/);
    assert.equal(styleChart.includes('state.settings.initialOdo'), false);
  });

  it('seed-only header, lamps, and style chart use statsBaselineOdo instead of seed initialOdo', () => {
    const statsFn = sliceFn(appJs, 'calculateStats', 'updateGauges');
    assert.match(statsFn, /hasSeedLogs\(\) \? initialOdo : settingsInitialOdo/);
    assert.match(statsFn, /displayFloorOdo/);
    const lamps = sliceFn(appJs, 'updateMaintenanceStatus', 'getLampId');
    assert.match(lamps, /statsBaselineOdo\(\)/);
    assert.equal(lamps.includes('state.settings.initialOdo'), false);
    const styleChart = sliceFn(appJs, 'updateEfficiencyStyleChart');
    assert.match(styleChart, /statsBaselineOdo\(\)/);
  });
});
