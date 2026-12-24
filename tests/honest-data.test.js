'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const honest = require('../js/honest-data.js');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function memoryStorage(initial) {
  const data = { ...(initial || {}) };
  return {
    data,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    }
  };
}

describe('batch OCR zero-fabricated defaults', () => {
  it('leaves unread fuel fields empty instead of inventing liters, cost, station, date, or odometer', () => {
    const log = honest.buildHonestBatchFuelLog({
      date: '',
      odometer: 0,
      liters: 0,
      cost: 0,
      station: ''
    }, { id: 'ocr-1' });

    assert.equal(log.date, '');
    assert.equal(log.odometer, null);
    assert.equal(log.liters, null);
    assert.equal(log.cost, null);
    assert.equal(log.station, '');
    assert.deepEqual(honest.batchFuelMissingFields(log), ['date', 'odometer', 'liters', 'cost']);
    assert.equal(honest.isBatchFuelLogReady(log), false);
  });

  it('keeps values that OCR actually read', () => {
    const log = honest.buildHonestBatchFuelLog({
      date: '2026-05-15',
      odometer: 45150,
      liters: 15.2,
      cost: 16500,
      station: 'Copec'
    });
    assert.equal(log.date, '2026-05-15');
    assert.equal(log.odometer, 45150);
    assert.equal(log.liters, 15.2);
    assert.equal(log.cost, 16500);
    assert.equal(log.station, 'Copec');
    assert.equal(honest.isBatchFuelLogReady(log), true);
  });

  it('rejects OCR dates that are not real calendar days', () => {
    assert.equal(honest.honestOcrDate('2026-02-30'), '');
    assert.equal(honest.honestOcrDate('2026-02-29'), '');
    assert.equal(honest.honestOcrDate('2026-04-31'), '');
    assert.equal(honest.honestOcrDate('2026-13-01'), '');
    assert.equal(honest.honestOcrDate('2024-02-29'), '2024-02-29');
    assert.equal(honest.honestOcrDate('2026-12-23'), '2026-12-23');
    const unread = honest.buildHonestBatchFuelLog({ date: '2026-02-30', odometer: 45150, liters: 15.2, cost: 16500 });
    assert.equal(unread.date, '');
    assert.equal(honest.isBatchFuelLogReady(unread), false);
  });

  it('preview text marks missing fields and never prints invented 15 L / Hoy / Gasolinera', () => {
    const preview = honest.formatBatchFuelPreview({
      date: '',
      odometer: 0,
      liters: 0,
      cost: 0,
      station: ''
    });
    assert.equal(preview.incomplete, true);
    assert.match(preview.text, /Sin fecha/);
    assert.match(preview.text, /Sin litros/);
    assert.match(preview.text, /Sin km/);
    assert.match(preview.text, /Sin costo/);
    assert.match(preview.text, /Sin estación/);
    assert.equal(preview.text.includes('15 L'), false);
    assert.equal(preview.text.includes('Hoy'), false);
    assert.equal(preview.text.includes('Gasolinera'), false);
  });

  it('review edits can complete a draft without accepting fabricated blanks as numbers', () => {
    const draft = honest.buildHonestBatchFuelLog({});
    const stillMissing = honest.applyBatchFuelReviewEdits(draft, {
      date: '',
      odometer: '',
      liters: '',
      cost: '',
      station: ''
    });
    assert.equal(honest.isBatchFuelLogReady(stillMissing), false);
    assert.equal(Number.isNaN(stillMissing.liters), false);
    assert.equal(stillMissing.liters, null);

    const completed = honest.applyBatchFuelReviewEdits(draft, {
      date: '2026-06-01',
      odometer: '46000',
      liters: '14.5',
      cost: '17000',
      station: 'Shell'
    });
    assert.equal(honest.isBatchFuelLogReady(completed), true);
    assert.equal(completed.odometer, 46000);
    assert.equal(completed.liters, 14.5);
    assert.equal(completed.cost, 17000);

    const zeroOdo = honest.applyBatchFuelReviewEdits(draft, {
      date: '2026-06-01',
      odometer: '0',
      liters: '14.5',
      cost: '17000'
    });
    assert.equal(zeroOdo.odometer, 0);
    assert.equal(honest.isBatchFuelLogReady(zeroOdo), true);
  });

  it('batch OCR source no longer contains invented fallback literals', () => {
    assert.equal(appJs.includes('liters: parsed.liters || 15.0'), false);
    assert.equal(appJs.includes('cost: parsed.cost || 16000'), false);
    assert.equal(appJs.includes("station: parsed.station || 'Gasolinera Detectada'"), false);
    assert.equal(appJs.includes("if (!station) station = 'Gasolinera'"), false);
    assert.equal(appJs.includes("parsed.liters ? parsed.liters + ' L' : '15 L'"), false);
    assert.match(appJs, /buildHonestBatchFuelLog/);
    assert.match(appJs, /commitPendingBatchFuelReviews/);
  });
});

describe('maintenance batch OCR honesty', () => {
  it('leaves unread maintenance fields empty instead of inventing date, odometer, or cost 0', () => {
    const log = honest.buildHonestBatchMaintLog({
      date: '',
      odometer: 0,
      cost: 0,
      type: ''
    }, { id: 'ocr-maint-1' });

    assert.equal(log.date, '');
    assert.equal(log.odometer, null);
    assert.equal(log.cost, null);
    assert.equal(log.type, '');
    assert.deepEqual(honest.batchMaintMissingFields(log), ['date', 'odometer', 'type', 'cost']);
    assert.equal(honest.isBatchMaintLogReady(log), false);
  });

  it('keeps maintenance values that OCR actually read and allows a confirmed cost of 0', () => {
    const log = honest.buildHonestBatchMaintLog({
      date: '2026-05-10',
      odometer: 45000,
      cost: 35000,
      type: 'Cambio de Aceite y Filtro'
    });
    assert.equal(honest.isBatchMaintLogReady(log), true);

    const draft = honest.buildHonestBatchMaintLog({});
    const confirmedZero = honest.applyBatchMaintReviewEdits(draft, {
      date: '2026-06-01',
      odometer: '0',
      cost: '0',
      type: 'Otro'
    });
    assert.equal(confirmedZero.odometer, 0);
    assert.equal(confirmedZero.cost, 0);
    assert.equal(honest.isBatchMaintLogReady(confirmedZero), true);
  });

  it('preview text marks missing maintenance fields and never prints invented 0 km / $0', () => {
    const preview = honest.formatBatchMaintPreview({
      date: '',
      odometer: 0,
      cost: 0,
      type: ''
    });
    assert.equal(preview.incomplete, true);
    assert.match(preview.text, /Sin fecha/);
    assert.match(preview.text, /Sin km/);
    assert.match(preview.text, /Sin costo/);
    assert.match(preview.text, /Sin servicio/);
    assert.equal(preview.text.includes('$0'), false);
  });

  it('batch maintenance OCR drafts stay in review and are blocked from silent save', () => {
    assert.match(appJs, /buildHonestBatchMaintLog/);
    assert.match(appJs, /pendingBatchMaintReviews/);
    assert.match(appJs, /commitPendingBatchMaintReviews/);
    assert.match(appJs, /renderBatchMaintReviewCard/);
    const batch = appJs.slice(appJs.indexOf('async function processBatchFiles'), appJs.indexOf('function renderBatchFuelReviewCard'));
    assert.match(batch, /isBatchMaintLogReady/);
    assert.equal(batch.includes('state.maintLogs.push(maintLog)'), true);
    const saveReadyAt = batch.indexOf('isBatchMaintLogReady');
    const pushAt = batch.indexOf('state.maintLogs.push(maintLog)');
    const reviewAt = batch.indexOf('pendingBatchMaintReviews.push');
    assert.ok(saveReadyAt >= 0 && pushAt > saveReadyAt && reviewAt > pushAt);
    const maintBlock = batch.slice(batch.indexOf('if (isMaint)'), batch.indexOf('Parse as Fuel receipt'));
    assert.equal(maintBlock.includes('date: parsed.date,'), false);
    assert.equal(maintBlock.includes('odometer: parsed.odometer,'), false);
    assert.equal(maintBlock.includes('cost: parsed.cost,'), false);
    assert.match(maintBlock, /buildHonestBatchMaintLog/);
    assert.match(appJs, /n > 0/);
    const finish = appJs.slice(appJs.indexOf("finishBtn.addEventListener('click'"), appJs.indexOf('if (closeBtn)'));
    assert.match(finish, /commitPendingBatchMaintReviews/);
    assert.match(finish, /n > 0/);
    assert.match(finish, /realFuelLogs\(\)/);
  });

  it('does not invent Otro when maintenance OCR finds no service keyword', () => {
    const extractFn = appJs.slice(
      appJs.indexOf('function extractMaintOcrProperties'),
      appJs.indexOf('function extractFuelOcrProperties')
    );
    assert.match(extractFn, /let type = ''/);
    assert.equal(extractFn.includes("let type = 'Otro'"), false);

    const unreadType = honest.buildHonestBatchMaintLog({
      date: '2026-05-10',
      odometer: 45150,
      cost: 35000,
      type: ''
    });
    assert.equal(unreadType.type, '');
    assert.equal(honest.isBatchMaintLogReady(unreadType), false);
    assert.deepEqual(honest.batchMaintMissingFields(unreadType), ['type']);
  });
});

describe('corrupted localStorage backup and no silent overwrite', () => {
  it('backs up unreadable JSON and does not overwrite the original state key', () => {
    const raw = '{not-json';
    const storage = memoryStorage({ goldwing_gas_state: raw });
    const result = honest.recoverCorruptedStorage(storage, raw);

    assert.equal(result.recovered, true);
    assert.equal(result.overwroteStateKey, false);
    assert.equal(storage.getItem('goldwing_gas_state'), raw);
    assert.equal(storage.getItem(honest.CORRUPTED_BACKUP_KEY), raw);
    assert.deepEqual(result.state.fuelLogs, []);
    assert.deepEqual(result.state.maintLogs, []);
    assert.equal(result.state.settings.initialOdo, 0);
  });

  it('treats structurally invalid objects as corrupt', () => {
    const raw = JSON.stringify({ fuelLogs: 'nope', settings: {} });
    const inspection = honest.inspectPersistedState(raw);
    assert.equal(inspection.status, 'corrupt');
    assert.equal(inspection.reason, 'shape');
  });

  it('does not throw when the backup write hits quota', () => {
    const raw = '{broken';
    const storage = {
      getItem() { return raw; },
      setItem() {
        const err = new Error('quota');
        err.name = 'QuotaExceededError';
        throw err;
      }
    };
    const backup = honest.preserveCorruptedRaw(storage, raw);
    assert.equal(backup.ok, false);
    const recovered = honest.recoverCorruptedStorage(storage, raw);
    assert.equal(recovered.recovered, true);
    assert.equal(recovered.backup.ok, false);
    assert.equal(recovered.overwroteStateKey, false);
  });

  it('loadData no longer seeds over corrupt storage', () => {
    const loadFn = appJs.slice(appJs.indexOf('async function loadData'), appJs.indexOf('function seedState'));
    assert.match(loadFn, /inspectPersistedState/);
    assert.match(loadFn, /recoverCorruptedStorage/);
    const corruptStart = loadFn.indexOf("inspection.status === 'corrupt'");
    const emptySeedAt = loadFn.lastIndexOf('seedState()');
    assert.ok(corruptStart >= 0 && emptySeedAt > corruptStart);
    const corruptBlock = loadFn.slice(corruptStart, emptySeedAt);
    assert.equal(corruptBlock.includes('seedState()'), false);
    assert.match(corruptBlock, /return;/);
    assert.match(appJs, /goldwing_gas_state_corrupted_backup/);
    assert.match(appJs, /storage-corrupt-banner/);
  });
});

describe('isSeed marking', () => {
  it('seed constants in app.js declare isSeed: true', () => {
    const fuelSeed = appJs.slice(appJs.indexOf('const SEED_FUEL_LOGS'), appJs.indexOf('const SEED_MAINT_LOGS'));
    const maintSeed = appJs.slice(appJs.indexOf('const SEED_MAINT_LOGS'), appJs.indexOf('let localStorageCorruption'));
    assert.equal((fuelSeed.match(/isSeed: true/g) || []).length, 4);
    assert.equal((maintSeed.match(/isSeed: true/g) || []).length, 4);
  });

  it('marks legacy seed ids and leaves real user logs unmarked', () => {
    const state = {
      fuelLogs: [
        { id: 'seed-fuel-1', liters: 15.2 },
        { id: 'user-fuel-9', liters: 12.1 }
      ],
      maintLogs: [
        { id: 'seed-maint-2', cost: 35000 },
        { id: 'user-maint-3', cost: 1000, isSeed: false }
      ]
    };
    honest.applyIsSeedFallback(state);
    assert.equal(state.fuelLogs[0].isSeed, true);
    assert.equal(state.fuelLogs[1].isSeed, undefined);
    assert.equal(state.maintLogs[0].isSeed, true);
    assert.equal(state.maintLogs[1].isSeed, false);
  });

  it('markSeedEntries copies logs with isSeed true', () => {
    const marked = honest.markSeedEntries([{ id: 'seed-fuel-1' }]);
    assert.equal(marked[0].isSeed, true);
    assert.equal(marked[0].id, 'seed-fuel-1');
  });
});
