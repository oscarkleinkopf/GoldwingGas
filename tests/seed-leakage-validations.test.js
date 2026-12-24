'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const honest = require('../js/honest-data.js');
const utils = require('../js/date-csv-utils.js');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const reportJs = fs.readFileSync(path.join(root, 'js/report.js'), 'utf8');
const dateCsvJs = fs.readFileSync(path.join(root, 'js/date-csv-utils.js'), 'utf8');
const honestJs = fs.readFileSync(path.join(root, 'js/honest-data.js'), 'utf8');
const sanitizeJs = fs.readFileSync(path.join(root, 'js/sanitize.js'), 'utf8');

function sliceFn(src, name, nextName) {
  const start = src.indexOf(`function ${name}`);
  assert.ok(start >= 0, `missing ${name}`);
  const end = nextName ? src.indexOf(`function ${nextName}`, start + 1) : src.indexOf('\nfunction ', start + 1);
  assert.ok(end > start, `could not bound ${name}`);
  return src.slice(start, end);
}

function seedFuel(overrides) {
  return {
    id: 'seed-fuel-1',
    date: '2026-05-15',
    odometer: 45150,
    liters: 15.2,
    cost: 16500,
    type: 'Turismo',
    station: 'Shell Apoquindo',
    notes: 'Carga inicial',
    isSeed: true,
    ...overrides
  };
}

function seedMaint(overrides) {
  return {
    id: 'seed-maint-1',
    date: '2026-05-10',
    type: 'Cambio de Aceite y Filtro',
    odometer: 45000,
    cost: 35000,
    notes: 'Aceite de ejemplo',
    isSeed: true,
    ...overrides
  };
}

function loadReportContext(state, stats) {
  const context = {
    state,
    calculateStats: () => stats || {
      currentOdo: 0,
      totalDist: 0,
      totalFuel: 0,
      totalCost: 0,
      avgConsumption: 0
    },
    getDateLocale: () => 'es-ES',
    escapeHtml: (value) => String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;'),
    formatLocalIsoDate: () => '2026-12-24',
    downloadBlob: () => {},
    console
  };
  context.globalThis = context;
  vm.runInNewContext(reportJs, context, { filename: 'js/report.js' });
  return context;
}

function createMemoryStorage(initial) {
  const data = { ...(initial || {}) };
  return {
    data,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    }
  };
}

function loadAppHarness(initialState) {
  const storage = createMemoryStorage();
  if (initialState) {
    storage.setItem('goldwing_gas_state', JSON.stringify(initialState));
  }
  const documentStub = {
    addEventListener() {},
    getElementById() { return null; },
    querySelectorAll() { return []; },
    documentElement: { lang: 'es' }
  };
  const context = {
    console,
    document: documentStub,
    window: {},
    localStorage: storage,
    sessionStorage: createMemoryStorage(),
    navigator: {},
    indexedDB: {
      open() {
        const req = { result: null, onerror: null, onsuccess: null, onupgradeneeded: null };
        setTimeout(() => {
          if (typeof req.onerror === 'function') req.onerror();
        }, 0);
        return req;
      }
    },
    alert() {},
    confirm() { return true; },
    setTimeout,
    clearTimeout,
    Date,
    Math,
    JSON,
    Number,
    String,
    Array,
    Object,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    Infinity,
    undefined
  };
  context.window = context;
  context.globalThis = context;
  context.self = context;
  vm.runInNewContext(sanitizeJs, context, { filename: 'js/sanitize.js' });
  vm.runInNewContext(dateCsvJs, context, { filename: 'js/date-csv-utils.js' });
  vm.runInNewContext(honestJs, context, { filename: 'js/honest-data.js' });
  vm.runInNewContext(
    `${appJs}\nthis.__getState = function () { return state; };\nthis.__setState = function (next) { state = next; };`,
    context,
    { filename: 'app.js' }
  );
  if (initialState) {
    context.__setState(JSON.parse(JSON.stringify(initialState)));
  }
  Object.defineProperty(context, 'state', {
    configurable: true,
    get() { return context.__getState(); },
    set(next) { context.__setState(next); }
  });
  return { context, storage };
}

describe('HTML report excludes seed rows', () => {
  it('omits isSeed fuel, maintenance, and ride rows from the generated HTML', () => {
    const ctx = loadReportContext({
      fuelLogs: [
        seedFuel(),
        { id: 'user-fuel-1', date: '2026-07-01', odometer: 12000, liters: 10, cost: 11000, type: 'Ciudad', station: 'Copec Real' }
      ],
      maintLogs: [
        seedMaint(),
        { id: 'user-maint-1', date: '2026-07-02', type: 'Ajuste de Válvulas', odometer: 12100, cost: 20000, notes: 'Servicio real' }
      ],
      rides: [
        { id: 'seed-ride', date: '2026-05-16', name: 'Viaje seed', distanceKm: 80, durationMin: 90, isSeed: true },
        { id: 'user-ride', date: '2026-07-03', name: 'Viaje real', distanceKm: 42.5, durationMin: 50 }
      ],
      settings: { currency: '$', modelYear: '1978' }
    }, {
      currentOdo: 12100,
      totalDist: 100,
      totalFuel: 10,
      totalCost: 11000,
      avgConsumption: 10
    });

    const html = ctx.buildReportHtml();
    assert.match(html, /Copec Real/);
    assert.match(html, /Servicio real/);
    assert.match(html, /Viaje real/);
    assert.equal(html.includes('Shell Apoquindo'), false);
    assert.equal(html.includes('Aceite de ejemplo'), false);
    assert.equal(html.includes('Viaje seed'), false);
    assert.match(html, /10\.0 L/);
    assert.equal(html.includes('15.20 L'), false);
  });

  it('shows empty tables when only seed rows exist', () => {
    const ctx = loadReportContext({
      fuelLogs: [seedFuel()],
      maintLogs: [seedMaint()],
      rides: [{ id: 'seed-ride', date: '2026-05-16', name: 'Viaje seed', distanceKm: 10, isSeed: true }],
      settings: { currency: '$', modelYear: '1978' }
    });
    const html = ctx.buildReportHtml();
    assert.match(html, /Sin cargas/);
    assert.match(html, /Sin servicios/);
    assert.match(html, /Sin GPX/);
    assert.equal(html.includes('Shell Apoquindo'), false);
  });
});

describe('editing a seed row clears isSeed', () => {
  it('applyUserLogEdit marks a sample row as real so stats can include it', () => {
    const edited = honest.applyUserLogEdit(seedFuel(), {
      id: 'seed-fuel-1',
      date: '2026-05-15',
      odometer: 12000,
      liters: 11,
      cost: 12000,
      type: 'Ciudad',
      station: 'Copec Real'
    });
    assert.equal(edited.isSeed, false);
    const real = honest.nonSeedLogs([edited, seedFuel({ id: 'seed-fuel-2' })]);
    assert.equal(real.length, 1);
    assert.equal(real[0].odometer, 12000);
    assert.equal(real[0].liters, 11);

    const reloaded = honest.applyIsSeedFallback({
      fuelLogs: [{ ...edited }],
      maintLogs: []
    });
    assert.equal(reloaded.fuelLogs[0].isSeed, false);
  });

  it('fuel and maintenance save paths call applyUserLogEdit', () => {
    assert.match(appJs, /honest\.applyUserLogEdit\(previous, logData\)/);
    assert.match(appJs, /honest\.applyUserLogEdit\(previous, maintData\)/);
  });
});

describe('odometer validators ignore seed initialOdo 45000', () => {
  it('lets a 12000 km fill-up pass while seed rows keep settings.initialOdo at 45000', () => {
    const { context } = loadAppHarness({
      fuelLogs: [seedFuel()],
      maintLogs: [seedMaint()],
      rides: [],
      settings: { modelYear: '1978', initialOdo: 45000, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] }
    });

    assert.equal(context.hasSeedLogs(), true);
    assert.equal(context.statsBaselineOdo(), 0);
    const fuel = context.validateFuelLogForm({
      date: '2026-07-01',
      odometer: 12000,
      liters: 10,
      cost: 11000,
      logId: null
    });
    const maint = context.validateMaintLogForm({
      date: '2026-07-02',
      odometer: 12000,
      cost: 20000,
      logId: null
    });
    assert.equal(fuel.errors.length, 0);
    assert.equal(maint.errors.length, 0);
    assert.equal(utils.odometerViolatesInitial(12000, context.statsBaselineOdo()), false);
    assert.equal(utils.odometerViolatesInitial(12000, 45000), true);
  });

  it('validators and max-odometer lookup use statsBaselineOdo', () => {
    const fuelVal = sliceFn(appJs, 'validateFuelLogForm', 'validateMaintLogForm');
    const maintVal = sliceFn(appJs, 'validateMaintLogForm', 'confirmIfWarnings');
    const maxOdo = sliceFn(appJs, 'getMaxLoggedOdometer', 'validateFuelLogForm');
    assert.match(fuelVal, /statsBaselineOdo\(\)/);
    assert.match(maintVal, /statsBaselineOdo\(\)/);
    assert.match(maxOdo, /statsBaselineOdo\(\)/);
    assert.equal(fuelVal.includes('state.settings.initialOdo'), false);
    assert.equal(maintVal.includes('state.settings.initialOdo'), false);
  });
});

describe('remaining seed reads use real logs', () => {
  it('GPX matching, CSV/batch duplicates, OCR odometer ref, and post-CSV initialOdo ignore seed rows', () => {
    const matchFn = sliceFn(appJs, 'matchFuelLogForRide', 'isDuplicateRide');
    const segmentFn = sliceFn(appJs, 'fuelSegmentKm', 'matchFuelLogForRide');
    const csvFn = sliceFn(appJs, 'parseAndImportCSV', 'initBatchImporter');
    const mergeFn = sliceFn(appJs, 'parseAndMergeCSVData', 'extractMaintOcrProperties');
    const ocrRef = sliceFn(appJs, 'highestKnownOdometer', 'parseHonestOcrDate');
    const batchFuel = sliceFn(appJs, 'commitPendingBatchFuelReviews', 'renderBatchMaintReviewCard');
    const batchMaint = sliceFn(appJs, 'commitPendingBatchMaintReviews', 'markBatchReviewDiscarded');

    assert.match(matchFn, /realFuelLogs\(\)/);
    assert.equal(matchFn.includes('state.fuelLogs.filter'), false);
    assert.match(segmentFn, /realFuelLogs\(\)/);
    assert.match(csvFn, /dedupeFuelCsvRows\(realFuelLogs\(\)/);
    assert.match(csvFn, /realFuelLogs\(\)/);
    assert.match(mergeFn, /dedupeFuelCsvRows\(realFuelLogs\(\)/);
    assert.match(ocrRef, /realFuelLogs\(\)/);
    assert.match(ocrRef, /statsBaselineOdo\(\)/);
    assert.equal(ocrRef.includes('state.fuelLogs.length'), false);
    assert.match(batchFuel, /realFuelLogs\(\)/);
    assert.match(batchMaint, /realMaintLogs\(\)/);
    assert.match(appJs, /existingOdos = new Set\(realFuelLogs\(\)/);
  });

  it('CSV dedupe and batch duplicate helpers skip isSeed rows', () => {
    const existing = [
      seedFuel({ odometer: 45150 }),
      { id: 'user-1', odometer: 46000 }
    ];
    const csv = utils.dedupeFuelCsvRows(existing, [
      { odometer: 45150, date: '2026-07-01' },
      { odometer: 46000, date: '2026-07-02' }
    ]);
    assert.equal(csv.duplicateCount, 1);
    assert.deepEqual(csv.accepted.map((row) => row.odometer), [45150]);

    assert.equal(honest.isFuelLogDuplicate([seedFuel({ odometer: 45150 })], { odometer: 45150 }), false);
    assert.equal(honest.isFuelLogDuplicate([{ odometer: 45150 }], { odometer: 45150 }), true);
    assert.equal(honest.isMaintLogDuplicate(
      [seedMaint()],
      { date: '2026-05-10', type: 'Cambio de Aceite y Filtro', odometer: 45000 }
    ), false);
  });

  it('OCR odometer reference stays at 0 when only seed logs exist', () => {
    const { context } = loadAppHarness({
      fuelLogs: [seedFuel()],
      maintLogs: [seedMaint()],
      rides: [],
      settings: { initialOdo: 45000, currency: '$' }
    });
    assert.equal(context.highestKnownOdometer(), 0);
  });

  it('GPX matching does not attach a ride to a seed fill-up on the same day', () => {
    const { context } = loadAppHarness({
      fuelLogs: [seedFuel({ date: '2026-07-01' })],
      maintLogs: [],
      rides: [],
      settings: { initialOdo: 45000 }
    });
    const match = context.matchFuelLogForRide({ date: '2026-07-01', distanceKm: 40 });
    assert.equal(match, null);

    context.state.fuelLogs.push({
      id: 'user-fuel-1',
      date: '2026-07-01',
      odometer: 12000,
      liters: 10,
      cost: 11000
    });
    const realMatch = context.matchFuelLogForRide({ date: '2026-07-01', distanceKm: 40 });
    assert.equal(realMatch.id, 'user-fuel-1');
  });
});

describe('efficiency math and same-day sort', () => {
  it('adds intermediate odometer 0 liters so 45000 → 0 (10 L) → 45300 (10 L) is 15.0 km/L', () => {
    const logs = [
      { id: 'a', date: '2026-07-01', odometer: 45000, liters: 12 },
      { id: 'b', date: '2026-07-02', odometer: 0, liters: 10 },
      { id: 'c', date: '2026-07-03', odometer: 45300, liters: 10 }
    ];
    utils.applyFuelLogEfficiencies(logs, 0);
    assert.equal(logs[2].efficiency, 15);
    assert.notEqual(logs[2].efficiency, 30);
    assert.equal(logs[1].efficiency, null);
  });

  it('sums several intermediate zero-odometer fill-ups into the denominator', () => {
    const logs = [
      { date: '2026-07-01', odometer: 45000, liters: 8 },
      { date: '2026-07-02', odometer: 0, liters: 4 },
      { date: '2026-07-03', odometer: 0, liters: 6 },
      { date: '2026-07-04', odometer: 45300, liters: 10 }
    ];
    utils.applyFuelLogEfficiencies(logs, 0);
    assert.equal(logs[3].efficiency, 15);
  });

  it('tie-breaks same-day fill-ups by odometer ascending and keeps 0 first', () => {
    const sorted = utils.sortFuelLogsChronologically([
      { id: 'late', date: '2026-07-01', odometer: 45300, liters: 10 },
      { id: 'missing', date: '2026-07-01', liters: 5 },
      { id: 'zero', date: '2026-07-01', odometer: 0, liters: 4 },
      { id: 'early', date: '2026-07-01', odometer: 45000, liters: 8 },
      { id: 'next-day', date: '2026-07-02', odometer: 45400, liters: 9 }
    ]);
    assert.deepEqual(sorted.map((log) => log.id), ['missing', 'zero', 'early', 'late', 'next-day']);
  });

  it('calculateStats sorts with the date-then-odometer comparator and uses applyFuelLogEfficiencies', () => {
    const statsFn = sliceFn(appJs, 'calculateStats', 'updateGauges');
    assert.match(statsFn, /compareFuelLogsByDateThenOdo/);
    assert.match(statsFn, /applyFuelLogEfficiencies/);
    const gpsAt = statsFn.indexOf('applyGpsEfficiency');
    const zeroAt = statsFn.indexOf('currentOdoVal === 0');
    assert.ok(gpsAt >= 0 && zeroAt > gpsAt, 'GPS efficiency must run before the odometer-0 continue');
  });
});

describe('CSV rejects non-positive liters/cost and negative odometer', () => {
  it('increments errorCount for liters <= 0, cost <= 0, and odometer < 0', () => {
    const csv = [
      'Fecha;Kilometraje;Litros;Costo;Tipo;Notas',
      '2026-07-01;12000;0;11000;Turismo;Litros cero',
      '2026-07-02;12100;-2;11000;Turismo;Litros negativos',
      '2026-07-03;12200;10;0;Turismo;Costo cero',
      '2026-07-04;12300;10;-500;Turismo;Costo negativo',
      '2026-07-05;-10;10;11000;Turismo;Odo negativo',
      '2026-07-06;12400;10;11000;Turismo;Fila valida',
      '2026-07-07;0;9.5;10000;Ciudad;Cero explicito'
    ].join('\n');
    const parsed = utils.parseFuelCsv(csv);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.errorCount, 5);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0].odometer, 12400);
    assert.equal(parsed.rows[1].odometer, 0);
  });
});

describe('importBackupPayload rejects malformed JSON without mutating state', () => {
  it('isValidBackupPayload rejects null, primitives, and non-array logs', () => {
    assert.equal(honest.isValidBackupPayload(null), false);
    assert.equal(honest.isValidBackupPayload(undefined), false);
    assert.equal(honest.isValidBackupPayload('backup'), false);
    assert.equal(honest.isValidBackupPayload(42), false);
    assert.equal(honest.isValidBackupPayload([]), false);
    assert.equal(honest.isValidBackupPayload({
      fuelLogs: 'not-an-array',
      maintLogs: [],
      settings: {}
    }), false);
    assert.equal(honest.isValidBackupPayload({
      fuelLogs: [],
      maintLogs: [],
      settings: []
    }), false);
    assert.equal(honest.isValidBackupPayload({
      fuelLogs: [],
      maintLogs: [],
      settings: {},
      rides: 'nope'
    }), false);
    assert.equal(honest.isValidBackupPayload({
      fuelLogs: [],
      maintLogs: [],
      settings: { initialOdo: 0 }
    }), true);
  });

  it('leaves existing state untouched when the payload is invalid', async () => {
    const original = {
      fuelLogs: [{ id: 'keep-me', date: '2026-07-01', odometer: 12000, liters: 10, cost: 11000 }],
      maintLogs: [{ id: 'keep-maint', date: '2026-07-02', type: 'Ajuste de Válvulas', odometer: 12000, cost: 1 }],
      rides: [],
      settings: { modelYear: '1978', initialOdo: 12000, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] }
    };
    const { context } = loadAppHarness(original);
    const snapshot = JSON.stringify(context.state);

    assert.equal(await context.importBackupPayload(null), false);
    assert.equal(JSON.stringify(context.state), snapshot);

    assert.equal(await context.importBackupPayload('not-an-object'), false);
    assert.equal(JSON.stringify(context.state), snapshot);

    assert.equal(await context.importBackupPayload({
      fuelLogs: 'not-an-array',
      maintLogs: [],
      settings: { initialOdo: 1 }
    }), false);
    assert.equal(JSON.stringify(context.state), snapshot);
    assert.equal(context.state.fuelLogs[0].id, 'keep-me');
  });

  it('validates the payload before assigning state', () => {
    const fn = sliceFn(appJs, 'importBackupPayload', 'backupIsOverdue');
    const validateAt = fn.indexOf('isValidBackupPayload');
    const assignAt = fn.indexOf('state = next');
    assert.ok(validateAt >= 0 && assignAt > validateAt);
    assert.match(appJs, /backup\.invalidPayload/);
    assert.match(appJs, /notifyUser\(/);
    assert.match(appJs, /function showToast\(/);
  });
});

function validFuelLog(overrides) {
  return {
    id: 'user-fuel-1',
    date: '2026-07-01',
    odometer: 12000,
    liters: 10,
    cost: 11000,
    type: 'Ciudad',
    station: 'Copec',
    notes: '',
    photoId: '',
    image: '',
    ...overrides
  };
}

function validMaintLog(overrides) {
  return {
    id: 'user-maint-1',
    date: '2026-07-02',
    type: 'Ajuste de Válvulas',
    odometer: 12000,
    cost: 1,
    notes: '',
    photoId: '',
    image: '',
    ...overrides
  };
}

function validBackup(overrides) {
  return {
    fuelLogs: [validFuelLog()],
    maintLogs: [validMaintLog()],
    rides: [],
    settings: { modelYear: '1978', initialOdo: 12000, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] },
    ...overrides
  };
}

describe('importBackupPayload rejects corrupted records without mutating storage', () => {
  const original = {
    fuelLogs: [{ id: 'keep-me', date: '2026-07-01', odometer: 12000, liters: 10, cost: 11000 }],
    maintLogs: [{ id: 'keep-maint', date: '2026-07-02', type: 'Ajuste de Válvulas', odometer: 12000, cost: 1 }],
    rides: [],
    settings: { modelYear: '1978', initialOdo: 12000, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] }
  };

  it('accepts a well-formed backup, including omitted optional fields', () => {
    assert.equal(honest.isValidBackupPayload(validBackup()), true);
    assert.equal(honest.isValidBackupPayload({
      fuelLogs: [{ date: '2026-07-01', odometer: 0, liters: 8.5, cost: 9000 }],
      maintLogs: [{ date: '2026-07-02', type: 'Cambio de Aceite y Filtro', odometer: 0 }],
      settings: { initialOdo: 0 }
    }), true);
  });

  it('rejects impossible dates, negative numbers, and non-finite liters or cost', () => {
    const badFuel = [
      { date: '2026-02-30' },
      { odometer: -5 },
      { liters: NaN },
      { liters: null },
      { liters: -1 },
      { liters: 'bad' },
      { liters: Infinity },
      { cost: -1 }
    ];
    badFuel.forEach((patch) => {
      assert.equal(honest.isValidBackupPayload(validBackup({
        fuelLogs: [validFuelLog(patch)]
      })), false, JSON.stringify(patch));
    });
    assert.equal(honest.isValidBackupPayload(validBackup({
      maintLogs: [validMaintLog({ date: '2026-02-30' })]
    })), false);
    assert.equal(honest.isValidBackupPayload(validBackup({
      maintLogs: [validMaintLog({ odometer: -5 })]
    })), false);
    assert.equal(honest.isValidBackupPayload(validBackup({
      maintLogs: [validMaintLog({ cost: -1 })]
    })), false);
    assert.equal(honest.isValidBackupPayload(validBackup({
      fuelLogs: ['not-an-object']
    })), false);
  });

  it('leaves state and localStorage untouched when any record is corrupted', async () => {
    const { context, storage } = loadAppHarness(original);
    const snapshot = JSON.stringify(context.state);
    const stored = storage.getItem('goldwing_gas_state');

    const payloads = [
      validBackup({ fuelLogs: [validFuelLog({ date: '2026-02-30' })] }),
      validBackup({ fuelLogs: [validFuelLog({ odometer: -5 })] }),
      validBackup({ fuelLogs: [validFuelLog({ liters: NaN })] }),
      validBackup({ fuelLogs: [validFuelLog({ liters: null })] }),
      validBackup({ fuelLogs: [validFuelLog({ liters: -1 })] }),
      validBackup({ fuelLogs: [validFuelLog({ cost: -1 })] })
    ];

    for (const payload of payloads) {
      assert.equal(await context.importBackupPayload(payload), false);
      assert.equal(JSON.stringify(context.state), snapshot);
      assert.equal(storage.getItem('goldwing_gas_state'), stored);
      assert.equal(context.state.fuelLogs[0].id, 'keep-me');
    }
  });

  it('strips prototype-pollution keys and still imports a valid backup', async () => {
    const polluted = JSON.parse(`{
      "fuelLogs": [{
        "id": "imported-fuel",
        "date": "2026-08-01",
        "odometer": 13000,
        "liters": 11,
        "cost": 12000,
        "type": "Turismo",
        "__proto__": { "polluted": true },
        "constructor": { "prototype": { "polluted": true } }
      }],
      "maintLogs": [],
      "settings": {
        "initialOdo": 13000,
        "currency": "$",
        "__proto__": { "polluted": true },
        "constructor": { "prototype": { "polluted": true } },
        "prototype": { "polluted": true }
      }
    }`);
    assert.equal(honest.isValidBackupPayload(polluted), true);
    const clean = honest.sanitizeBackupPayload(polluted);
    assert.equal(Object.prototype.hasOwnProperty.call(clean.settings, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean.settings, 'constructor'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean.settings, 'prototype'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean.fuelLogs[0], '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean.fuelLogs[0], 'constructor'), false);

    const { context } = loadAppHarness(original);
    assert.equal(await context.importBackupPayload(polluted), true);
    assert.equal(context.state.fuelLogs[0].id, 'imported-fuel');
    assert.equal(Object.prototype.hasOwnProperty.call(context.state.settings, 'constructor'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(context.state.fuelLogs[0], 'constructor'), false);
    assert.equal(Object.prototype.polluted, undefined);
    assert.equal({}.polluted, undefined);
  });
});

describe('currentOdo ignores missing or non-finite odometer readings', () => {
  it('does not render NaN when a real fuel log has no odometer', () => {
    const { context } = loadAppHarness({
      fuelLogs: [],
      maintLogs: [],
      rides: [],
      settings: { modelYear: '1978', initialOdo: 12000, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] }
    });
    context.__setState({
      fuelLogs: [
        { id: 'user-fuel-missing', date: '2026-07-01', liters: 10, cost: 11000, type: 'Ciudad' },
        { id: 'user-fuel-ok', date: '2026-07-02', odometer: 12100, liters: 9, cost: 10000, type: 'Turismo' }
      ],
      maintLogs: [],
      rides: [],
      settings: { modelYear: '1978', initialOdo: 12000, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] }
    });
    const stats = context.calculateStats();
    assert.equal(Number.isFinite(stats.currentOdo), true);
    assert.equal(stats.currentOdo, 12100);
    assert.equal(String(stats.currentOdo).includes('NaN'), false);
    assert.equal(String(stats.currentOdo).padStart(6, '0').includes('NaN'), false);
  });

  it('falls back to the baseline when every real reading is missing or non-finite', () => {
    const { context } = loadAppHarness({
      fuelLogs: [],
      maintLogs: [],
      rides: [],
      settings: { modelYear: '1978', initialOdo: 12000, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] }
    });
    context.__setState({
      fuelLogs: [
        { id: 'user-fuel-undef', date: '2026-07-01', odometer: undefined, liters: 10, cost: 11000 },
        { id: 'user-fuel-nan', date: '2026-07-02', odometer: NaN, liters: 8, cost: 9000 }
      ],
      maintLogs: [
        { id: 'user-maint-undef', date: '2026-07-03', type: 'Ajuste de Válvulas', cost: 1 }
      ],
      rides: [],
      settings: { modelYear: '1978', initialOdo: 12000, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] }
    });
    const stats = context.calculateStats();
    assert.equal(Number.isFinite(stats.currentOdo), true);
    assert.equal(stats.currentOdo, 12000);
    assert.equal(String(stats.currentOdo).padStart(6, '0'), '012000');
  });
});
