'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const utils = require('../js/date-csv-utils.js');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

describe('formatLocalIsoDate', () => {
  it('keeps 2026-12-31 for a late-evening UTC-3 timestamp', () => {
    const instant = '2026-12-31T23:30:00-03:00';
    assert.equal(new Date(instant).toISOString().split('T')[0], '2027-01-01');

    const result = spawnSync(process.execPath, ['-e', `
      const { formatLocalIsoDate } = require(${JSON.stringify(path.join(root, 'js/date-csv-utils.js'))});
      process.stdout.write(formatLocalIsoDate(new Date(${JSON.stringify(instant)})));
    `], {
      encoding: 'utf8',
      env: { ...process.env, TZ: 'America/Santiago' }
    });

    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, '2026-12-31');
  });

  it('formats a local Date from year/month/day fields', () => {
    const evening = new Date(2026, 11, 31, 23, 30, 0);
    assert.equal(utils.formatLocalIsoDate(evening), '2026-12-31');
  });

  it('app.js defaults use todayIsoDate / formatLocalIsoDate instead of UTC ISO dates', () => {
    assert.match(appJs, /function todayIsoDate\(\)/);
    assert.match(appJs, /formatLocalIsoDate/);
    assert.equal(appJs.includes("toISOString().split('T')[0]"), false);
    assert.match(appJs, /fuel-date'\)\.value = todayIsoDate\(\)/);
    assert.match(appJs, /maint-date'\)\.value = todayIsoDate\(\)/);
  });
});

describe('calendar date display', () => {
  it('formats YYYY-MM-DD without shifting back a day in UTC-3', () => {
    const result = spawnSync(process.execPath, ['-e', `
      const { formatIsoDateUtc } = require(${JSON.stringify(path.join(root, 'js/date-csv-utils.js'))});
      process.stdout.write(formatIsoDateUtc('2026-05-15', 'es-ES'));
    `], {
      encoding: 'utf8',
      env: { ...process.env, TZ: 'America/Santiago' }
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, '15/5/2026');
  });

  it('last maintenance cards format dates in UTC', () => {
    const start = appJs.indexOf('function updateMaintenanceStatus');
    const end = appJs.indexOf('function getLampId', start + 1);
    const fn = appJs.slice(start, end);
    assert.match(fn, /formatIsoDateUtc|timeZone:\s*'UTC'/);
    assert.equal(fn.includes("toLocaleDateString('es-ES')"), false);
  });
});

describe('odometer 0 handling', () => {
  it('allows odometer 0 even when initialOdo > 0', () => {
    assert.equal(utils.odometerViolatesInitial(0, 45000), false);
    assert.equal(utils.odometerViolatesInitial(44999, 45000), true);
    assert.equal(utils.odometerViolatesInitial(45000, 45000), false);
    assert.match(appJs, /odometerViolatesInitial/);
  });

  it('keeps totalDist non-negative when every fuel log has odometer 0', () => {
    const dist = utils.computeTotalDistance(
      [{ odometer: 0 }, { odometer: 0 }],
      [],
      45000
    );
    assert.equal(dist, 0);
    assert.ok(dist >= 0);
  });

  it('excludes odometer 0 and null efficiency from the style chart', () => {
    const averages = utils.efficiencyByStyleAverages([
      { odometer: 0, liters: 10, type: 'Ciudad', efficiency: null },
      { odometer: 45150, liters: 15.2, type: 'Turismo', efficiency: 14 },
      { odometer: 45360, liters: 14.8, type: 'Ciudad', efficiency: 14.189 },
      { odometer: 45610, liters: 16.5, type: 'Autopista', efficiency: null }
    ], 45000);
    // Turismo: 100/14 ≈ 7.1; Ciudad uses the remaining non-null log; Autopista skipped (null)
    assert.equal(averages[0], 7.1);
    assert.ok(averages[1] > 0);
    assert.equal(averages[2], 0);
  });

  it('computes GPS efficiency for a linked ride even when odometer is 0', () => {
    const gps = utils.gpsEfficiencyForLog(
      { odometer: 0, liters: 15.2 },
      { distanceKm: 180.5, fuelLogId: 'fuel-1' }
    );
    assert.equal(gps.gpsKm, 180.5);
    assert.equal(gps.gpsEfficiency, 180.5 / 15.2);

    const statsFn = appJs.slice(appJs.indexOf('function calculateStats'), appJs.indexOf('function updateGauges'));
    const gpsAt = statsFn.indexOf('applyGpsEfficiency');
    const zeroAt = statsFn.indexOf('currentOdoVal === 0');
    assert.ok(gpsAt >= 0 && zeroAt > gpsAt, 'GPS efficiency must run before the odometer-0 continue');
  });
});

describe('CSV parser hardening', () => {
  it('parses Chilean thousands and mixed decimals', () => {
    assert.equal(utils.parseCsvOdometer('45.150'), 45150);
    assert.equal(utils.parseCsvLiters('15,2'), 15.2);
    assert.equal(utils.parseCsvLiters('15.2'), 15.2);
    assert.equal(utils.parseCsvCost('$16.500'), 16500);
    assert.equal(utils.parseCsvCost('16.500'), 16500);
    assert.equal(utils.parseCsvLiters('15.200'), 15.2);
    assert.equal(utils.parseCsvLiters('15,200'), 15.2);
    assert.equal(utils.parseCsvOdometer('45.150'), 45150);
  });

  it('accepts explicit odometer 0 and rejects empty or non-numeric cells', () => {
    assert.equal(utils.parseCsvOdometer('0'), 0);
    assert.equal(utils.parseCsvOdometer('0 km'), 0);
    assert.equal(utils.parseCsvOdometer(''), null);
    assert.equal(utils.parseCsvOdometer('   '), null);
    assert.equal(utils.parseCsvOdometer('abc'), null);
    assert.equal(utils.parseCsvOdometer(null), null);

    const csv = [
      'Fecha;Kilometraje;Litros;Costo;Tipo;Notas',
      '2026-05-15;;15.2;16500;Turismo;Sin km',
      '2026-05-16;abc;15.2;16500;Turismo;Km invalido',
      '2026-05-17;0;15.200;16500;Turismo;Cero explicito'
    ].join('\n');
    const parsed = utils.parseFuelCsv(csv);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.errorCount, 2);
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.rows[0].odometer, 0);
    assert.equal(parsed.rows[0].liters, 15.2);
  });

  it('splits quoted fields that contain the delimiter and escaped quotes', () => {
    assert.deepEqual(
      utils.splitCsvLine('2026-05-15,45150,15.2,16500,Turismo,"Copec, Ruta 5"', ','),
      ['2026-05-15', '45150', '15.2', '16500', 'Turismo', 'Copec, Ruta 5']
    );
    assert.deepEqual(
      utils.splitCsvLine('a;"dijo ""hola""";c', ';'),
      ['a', 'dijo "hola"', 'c']
    );
  });

  it('keeps delimiter detection order tab → semicolon → comma', () => {
    assert.equal(utils.detectCsvSeparator('Fecha\tKilometraje,Litros'), '\t');
    assert.equal(utils.detectCsvSeparator('Fecha;Kilometraje,Litros'), ';');
    assert.equal(utils.detectCsvSeparator('Fecha,Kilometraje,Litros'), ',');
  });

  it('imports the built-in CSV template cleanly', () => {
    const parsed = utils.parseFuelCsv(utils.BUILTIN_CSV_TEMPLATE);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.rows.length, 3);
    assert.equal(parsed.errorCount, 0);
    assert.deepEqual(parsed.rows[0], {
      date: '2026-05-15',
      odometer: 45150,
      liters: 15.2,
      cost: 16500,
      type: 'Turismo',
      notes: 'Carga inicial'
    });
  });

  it('accepts odometer 0 and Chilean numeric fields in a CSV row', () => {
    const csv = [
      'Fecha;Kilometraje;Litros;Costo;Tipo;Notas',
      '2026-05-15;0;15,2;$16.500;Turismo;Sin odo',
      '16/05/2026;45.150;15.2;16500;Ciudad;"Copec, Ruta 5"'
    ].join('\n');
    const parsed = utils.parseFuelCsv(csv);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0].odometer, 0);
    assert.equal(parsed.rows[0].liters, 15.2);
    assert.equal(parsed.rows[0].cost, 16500);
    assert.equal(parsed.rows[1].odometer, 45150);
    assert.equal(parsed.rows[1].notes, 'Copec, Ruta 5');
  });

  it('rejects impossible calendar dates and keeps leap-day 2024-02-29', () => {
    assert.equal(utils.isValidCalendarDate('2026-02-30'), false);
    assert.equal(utils.isValidCalendarDate('2026-02-29'), false);
    assert.equal(utils.isValidCalendarDate('2026-04-31'), false);
    assert.equal(utils.isValidCalendarDate('2026-13-01'), false);
    assert.equal(utils.isValidCalendarDate('2024-02-29'), true);
    assert.equal(utils.isValidCalendarDate('2026-12-23'), true);
    assert.equal(utils.parseExcelDate('2026-02-30'), '');
    assert.equal(utils.parseExcelDate('2026-02-29'), '');
    assert.equal(utils.parseExcelDate('2026-04-31'), '');
    assert.equal(utils.parseExcelDate('2026-13-01'), '');
    assert.equal(utils.parseExcelDate('00/00/2026'), '');
    assert.equal(utils.parseExcelDate('2024-02-29'), '2024-02-29');
    assert.equal(utils.parseExcelDate('2026-12-23'), '2026-12-23');
    assert.equal(utils.parseExcelDate('29/02/2024'), '2024-02-29');
    const csv = [
      'Fecha;Kilometraje;Litros;Costo;Tipo;Notas',
      '2026-02-30;45150;15.2;16500;Turismo;Fecha imposible',
      '2024-02-29;45360;14.8;16100;Ciudad;Bisiesto'
    ].join('\n');
    const parsed = utils.parseFuelCsv(csv);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.errorCount, 1);
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.rows[0].date, '2024-02-29');
  });

  it('deduplicates odometer > 0 and allows multiple odometer 0 rows', () => {
    const existing = [{ odometer: 45150 }];
    const incoming = [
      { odometer: 45150, date: '2026-05-15' },
      { odometer: 0, date: '2026-05-16' },
      { odometer: 0, date: '2026-05-17' },
      { odometer: 45360, date: '2026-05-28' }
    ];
    const result = utils.dedupeFuelCsvRows(existing, incoming);
    assert.equal(result.duplicateCount, 1);
    assert.deepEqual(result.accepted.map((r) => r.odometer), [0, 0, 45360]);
  });
});
