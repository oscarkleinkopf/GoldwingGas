/* GoldwingGas — honest OCR drafts, seed flags, and corrupted-storage recovery (browser + Node). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GoldwingHonestData = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const STATE_KEY = 'goldwing_gas_state';
  const CORRUPTED_BACKUP_KEY = 'goldwing_gas_state_corrupted_backup';

  function isBlank(value) {
    return value === null || value === undefined || value === '';
  }

  function dateCsvApi() {
    if (typeof GoldwingDateCsv !== 'undefined' && GoldwingDateCsv) return GoldwingDateCsv;
    if (typeof require === 'function') {
      try {
        return require('./date-csv-utils.js');
      } catch (err) { /* optional in isolated loads */ }
    }
    return null;
  }

  function isRealCalendarIsoDate(value) {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
    const api = dateCsvApi();
    if (api && typeof api.isValidCalendarDate === 'function') {
      return api.isValidCalendarDate(trimmed);
    }
    const year = Number(trimmed.slice(0, 4));
    const month = Number(trimmed.slice(5, 7));
    const day = Number(trimmed.slice(8, 10));
    const dt = new Date(Date.UTC(year, month - 1, day));
    return dt.getUTCFullYear() === year && (dt.getUTCMonth() + 1) === month && dt.getUTCDate() === day;
  }

  function honestOcrDate(value) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    return isRealCalendarIsoDate(trimmed) ? trimmed : '';
  }

  function honestOcrOdometer(value) {
    if (isBlank(value)) return null;
    const n = typeof value === 'number' ? value : parseInt(String(value).replace(/[^\d-]/g, ''), 10);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
  }

  function honestOcrLiters(value) {
    if (isBlank(value)) return null;
    const n = typeof value === 'number' ? value : parseFloat(String(value).replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
  }

  function honestOcrCost(value) {
    if (isBlank(value)) return null;
    const n = typeof value === 'number' ? value : parseInt(String(value).replace(/[^\d-]/g, ''), 10);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
  }

  function honestOcrMaintCost(value) {
    if (isBlank(value)) return null;
    const n = typeof value === 'number' ? value : parseInt(String(value).replace(/[^\d-]/g, ''), 10);
    if (!Number.isFinite(n) || n < 0) return null;
    return n;
  }

  function honestOcrMaintType(value) {
    if (typeof value !== 'string') return '';
    return value.trim();
  }

  function honestOcrStation(value) {
    if (typeof value !== 'string') return '';
    return value.trim();
  }

  function buildHonestBatchFuelLog(parsed, extras) {
    const src = parsed && typeof parsed === 'object' ? parsed : {};
    const extra = extras && typeof extras === 'object' ? extras : {};
    return {
      id: extra.id || '',
      date: honestOcrDate(src.date),
      odometer: honestOcrOdometer(src.odometer),
      liters: honestOcrLiters(src.liters),
      cost: honestOcrCost(src.cost),
      type: extra.type || 'Turismo',
      station: honestOcrStation(src.station),
      notes: extra.notes || '',
      photoId: extra.photoId || '',
      image: extra.image || ''
    };
  }

  function hasConfirmedOdometer(value) {
    if (value === 0 || value === '0') return true;
    return honestOcrOdometer(value) !== null;
  }

  function batchFuelMissingFields(log) {
    const missing = [];
    if (!log || !honestOcrDate(log.date)) missing.push('date');
    if (!log || !hasConfirmedOdometer(log.odometer)) missing.push('odometer');
    if (!log || honestOcrLiters(log.liters) === null) missing.push('liters');
    if (!log || honestOcrCost(log.cost) === null) missing.push('cost');
    return missing;
  }

  function isBatchFuelLogReady(log) {
    return batchFuelMissingFields(log).length === 0;
  }

  function applyBatchFuelReviewEdits(log, edits) {
    const next = { ...(log || {}) };
    const src = edits && typeof edits === 'object' ? edits : {};
    if (Object.prototype.hasOwnProperty.call(src, 'date')) next.date = honestOcrDate(src.date);
    if (Object.prototype.hasOwnProperty.call(src, 'odometer')) {
      const raw = src.odometer;
      if (raw === 0 || raw === '0') next.odometer = 0;
      else next.odometer = honestOcrOdometer(raw);
    }
    if (Object.prototype.hasOwnProperty.call(src, 'liters')) next.liters = honestOcrLiters(src.liters);
    if (Object.prototype.hasOwnProperty.call(src, 'cost')) next.cost = honestOcrCost(src.cost);
    if (Object.prototype.hasOwnProperty.call(src, 'station')) next.station = honestOcrStation(src.station);
    return next;
  }

  function formatBatchFuelPreview(parsed) {
    const log = buildHonestBatchFuelLog(parsed);
    const dateLabel = log.date || 'Sin fecha';
    const litersLabel = log.liters === null ? 'Sin litros' : `${log.liters} L`;
    const odoLabel = log.odometer === null ? 'Sin km' : `${log.odometer} km`;
    const costLabel = log.cost === null ? 'Sin costo' : `$${log.cost}`;
    const stationLabel = log.station || 'Sin estación';
    const missing = batchFuelMissingFields(log);
    return {
      dateLabel,
      litersLabel,
      odoLabel,
      costLabel,
      stationLabel,
      missing,
      incomplete: missing.length > 0,
      text: `${dateLabel} - ${litersLabel} - ${odoLabel} - ${costLabel} - ${stationLabel}`
    };
  }

  function buildHonestBatchMaintLog(parsed, extras) {
    const src = parsed && typeof parsed === 'object' ? parsed : {};
    const extra = extras && typeof extras === 'object' ? extras : {};
    const rawCost = src.cost;
    return {
      id: extra.id || '',
      date: honestOcrDate(src.date),
      odometer: honestOcrOdometer(src.odometer),
      cost: (rawCost === 0 || rawCost === '0') ? null : honestOcrMaintCost(rawCost),
      type: honestOcrMaintType(src.type),
      notes: extra.notes || '',
      photoId: extra.photoId || '',
      image: extra.image || ''
    };
  }

  function hasConfirmedMaintCost(value) {
    if (value === 0 || value === '0') return true;
    return honestOcrMaintCost(value) !== null;
  }

  function batchMaintMissingFields(log) {
    const missing = [];
    if (!log || !honestOcrDate(log.date)) missing.push('date');
    if (!log || !hasConfirmedOdometer(log.odometer)) missing.push('odometer');
    if (!log || !honestOcrMaintType(log.type)) missing.push('type');
    if (!log || !hasConfirmedMaintCost(log.cost)) missing.push('cost');
    return missing;
  }

  function isBatchMaintLogReady(log) {
    return batchMaintMissingFields(log).length === 0;
  }

  function applyBatchMaintReviewEdits(log, edits) {
    const next = { ...(log || {}) };
    const src = edits && typeof edits === 'object' ? edits : {};
    if (Object.prototype.hasOwnProperty.call(src, 'date')) next.date = honestOcrDate(src.date);
    if (Object.prototype.hasOwnProperty.call(src, 'odometer')) {
      const raw = src.odometer;
      if (raw === 0 || raw === '0') next.odometer = 0;
      else next.odometer = honestOcrOdometer(raw);
    }
    if (Object.prototype.hasOwnProperty.call(src, 'cost')) {
      const raw = src.cost;
      if (raw === 0 || raw === '0') next.cost = 0;
      else next.cost = honestOcrMaintCost(raw);
    }
    if (Object.prototype.hasOwnProperty.call(src, 'type')) next.type = honestOcrMaintType(src.type);
    return next;
  }

  function formatBatchMaintPreview(parsed) {
    const log = buildHonestBatchMaintLog(parsed);
    const dateLabel = log.date || 'Sin fecha';
    const typeLabel = log.type || 'Sin servicio';
    const odoLabel = log.odometer === null ? 'Sin km' : `${log.odometer} km`;
    const costLabel = log.cost === null ? 'Sin costo' : `$${log.cost}`;
    const missing = batchMaintMissingFields(log);
    return {
      dateLabel,
      typeLabel,
      odoLabel,
      costLabel,
      missing,
      incomplete: missing.length > 0,
      text: `${typeLabel} - ${dateLabel} - ${odoLabel} - ${costLabel}`
    };
  }

  function isSeedEntry(entry) {
    return !!(entry && entry.isSeed === true);
  }

  function nonSeedLogs(logs) {
    return (Array.isArray(logs) ? logs : []).filter((log) => log && !isSeedEntry(log));
  }

  function isPersistedStateShape(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const hasFuel = Object.prototype.hasOwnProperty.call(value, 'fuelLogs');
    const hasMaint = Object.prototype.hasOwnProperty.call(value, 'maintLogs');
    const hasSettings = Object.prototype.hasOwnProperty.call(value, 'settings');
    if (!hasFuel && !hasMaint && !hasSettings) return false;
    if (hasFuel && !Array.isArray(value.fuelLogs)) return false;
    if (hasMaint && !Array.isArray(value.maintLogs)) return false;
    if (hasSettings && (typeof value.settings !== 'object' || value.settings === null || Array.isArray(value.settings))) {
      return false;
    }
    return true;
  }

  function inspectPersistedState(raw) {
    if (raw === null || raw === undefined || raw === '') {
      return { status: 'empty' };
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return { status: 'corrupt', reason: 'parse', error: err };
    }
    if (!isPersistedStateShape(parsed)) {
      return { status: 'corrupt', reason: 'shape', parsed };
    }
    return { status: 'ok', parsed };
  }

  function preserveCorruptedRaw(storage, raw, backupKey) {
    const key = backupKey || CORRUPTED_BACKUP_KEY;
    if (!storage || typeof storage.setItem !== 'function') {
      return { ok: false, key, error: new Error('storage unavailable') };
    }
    try {
      storage.setItem(key, raw);
      return { ok: true, key };
    } catch (err) {
      return { ok: false, key, error: err };
    }
  }

  function createEmptySafeState() {
    return {
      fuelLogs: [],
      maintLogs: [],
      rides: [],
      shelterChecks: { airFilter: '', fuses: '', radiator: '' },
      settings: {
        modelYear: '1978',
        initialOdo: 0,
        currency: '$',
        lastBackupAt: '',
        lang: 'es',
        bikeName: '',
        customMaintTypes: []
      }
    };
  }

  function recoverCorruptedStorage(storage, raw) {
    const original = raw !== undefined ? raw : (storage && typeof storage.getItem === 'function' ? storage.getItem(STATE_KEY) : null);
    const inspection = inspectPersistedState(original);
    if (inspection.status !== 'corrupt') {
      return {
        recovered: false,
        inspection,
        backup: null,
        state: inspection.status === 'ok' ? inspection.parsed : null,
        overwroteStateKey: false
      };
    }
    const backup = preserveCorruptedRaw(storage, original);
    return {
      recovered: true,
      inspection,
      backup,
      state: createEmptySafeState(),
      overwroteStateKey: false
    };
  }

  function isSeedLogId(id) {
    return typeof id === 'string' && (id.startsWith('seed-fuel-') || id.startsWith('seed-maint-'));
  }

  function applyIsSeedFallback(targetState) {
    if (!targetState || typeof targetState !== 'object') return targetState;
    const mark = (logs) => {
      if (!Array.isArray(logs)) return;
      logs.forEach((log) => {
        if (!log || typeof log !== 'object') return;
        if (log.isSeed === true) return;
        if (log.isSeed === undefined && isSeedLogId(log.id)) {
          log.isSeed = true;
        }
      });
    };
    mark(targetState.fuelLogs);
    mark(targetState.maintLogs);
    return targetState;
  }

  function markSeedEntries(logs) {
    return (Array.isArray(logs) ? logs : []).map((log) => ({ ...log, isSeed: true }));
  }

  function batchDraftPhotoId(item) {
    if (!item || !item.log) return '';
    return item.log.photoId || item.log.id || '';
  }

  function discardPendingBatchItem(pending, id) {
    const list = Array.isArray(pending) ? pending : [];
    let discarded = null;
    const next = [];
    list.forEach((item) => {
      if (!discarded && item && item.log && item.log.id === id) {
        discarded = item;
        return;
      }
      next.push(item);
    });
    return { pending: next, discarded, photoId: discarded ? batchDraftPhotoId(discarded) : '' };
  }

  function discardAllPendingBatchItems(pending) {
    const list = Array.isArray(pending) ? pending : [];
    return {
      pending: [],
      discarded: list.slice(),
      photoIds: list.map(batchDraftPhotoId).filter(Boolean)
    };
  }

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  const DANGEROUS_BACKUP_KEYS = {
    __proto__: true,
    constructor: true,
    prototype: true
  };

  function isDangerousBackupKey(key) {
    return Object.prototype.hasOwnProperty.call(DANGEROUS_BACKUP_KEYS, key);
  }

  /** Copy imported JSON without prototype-pollution keys. */
  function sanitizeBackupValue(value) {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeBackupValue(item));
    }
    if (!isPlainObject(value)) return value;
    const clean = {};
    Object.keys(value).forEach((key) => {
      if (isDangerousBackupKey(key)) return;
      clean[key] = sanitizeBackupValue(value[key]);
    });
    return clean;
  }

  function sanitizeBackupPayload(payload) {
    if (!isPlainObject(payload)) return payload;
    return sanitizeBackupValue(payload);
  }

  function finiteBackupNumber(value) {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function optionalBackupString(record, key) {
    if (!Object.prototype.hasOwnProperty.call(record, key) || record[key] == null) return true;
    return typeof record[key] === 'string';
  }

  function optionalBackupBoolean(record, key) {
    if (!Object.prototype.hasOwnProperty.call(record, key) || record[key] == null) return true;
    return typeof record[key] === 'boolean';
  }

  function isValidBackupFuelLog(log) {
    if (!isPlainObject(log)) return false;
    if (!isRealCalendarIsoDate(log.date)) return false;
    const odometer = finiteBackupNumber(log.odometer);
    const liters = finiteBackupNumber(log.liters);
    const cost = finiteBackupNumber(log.cost);
    if (odometer === null || odometer < 0) return false;
    if (liters === null || liters <= 0) return false;
    if (cost === null || cost < 0) return false;
    if (!optionalBackupString(log, 'id')) return false;
    if (!optionalBackupString(log, 'type')) return false;
    if (!optionalBackupString(log, 'station')) return false;
    if (!optionalBackupString(log, 'notes')) return false;
    if (!optionalBackupString(log, 'photoId')) return false;
    if (!optionalBackupString(log, 'image')) return false;
    if (!optionalBackupBoolean(log, 'isSeed')) return false;
    return true;
  }

  function isValidBackupMaintLog(log) {
    if (!isPlainObject(log)) return false;
    if (!isRealCalendarIsoDate(log.date)) return false;
    if (typeof log.type !== 'string' || !log.type.trim()) return false;
    const odometer = finiteBackupNumber(log.odometer);
    if (odometer === null || odometer < 0) return false;
    if (Object.prototype.hasOwnProperty.call(log, 'cost') && log.cost != null && log.cost !== '') {
      const cost = finiteBackupNumber(log.cost);
      if (cost === null || cost < 0) return false;
    }
    if (!optionalBackupString(log, 'id')) return false;
    if (!optionalBackupString(log, 'notes')) return false;
    if (!optionalBackupString(log, 'photoId')) return false;
    if (!optionalBackupString(log, 'image')) return false;
    if (!optionalBackupBoolean(log, 'isSeed')) return false;
    return true;
  }

  function isValidBackupRide(ride) {
    if (!isPlainObject(ride)) return false;
    if (!isRealCalendarIsoDate(ride.date)) return false;
    const distanceKm = finiteBackupNumber(ride.distanceKm);
    if (distanceKm === null || distanceKm < 0) return false;
    if (Object.prototype.hasOwnProperty.call(ride, 'durationMin') && ride.durationMin != null) {
      const durationMin = finiteBackupNumber(ride.durationMin);
      if (durationMin === null || durationMin < 0) return false;
    }
    if (Object.prototype.hasOwnProperty.call(ride, 'pointCount') && ride.pointCount != null) {
      const pointCount = finiteBackupNumber(ride.pointCount);
      if (pointCount === null || pointCount < 0) return false;
    }
    if (!optionalBackupString(ride, 'id')) return false;
    if (!optionalBackupString(ride, 'source')) return false;
    if (!optionalBackupString(ride, 'name')) return false;
    if (!optionalBackupString(ride, 'fuelLogId')) return false;
    if (!optionalBackupBoolean(ride, 'isSeed')) return false;
    return true;
  }

  function isValidBackupSettings(settings) {
    if (!isPlainObject(settings)) return false;
    if (Object.prototype.hasOwnProperty.call(settings, 'initialOdo') && settings.initialOdo != null && settings.initialOdo !== '') {
      const initialOdo = finiteBackupNumber(settings.initialOdo);
      if (initialOdo === null || initialOdo < 0) return false;
    }
    if (!optionalBackupString(settings, 'modelYear')) return false;
    if (!optionalBackupString(settings, 'currency')) return false;
    if (!optionalBackupString(settings, 'lastBackupAt')) return false;
    if (!optionalBackupString(settings, 'lang')) return false;
    if (!optionalBackupString(settings, 'bikeName')) return false;
    if (Object.prototype.hasOwnProperty.call(settings, 'customMaintTypes') && settings.customMaintTypes != null) {
      if (!Array.isArray(settings.customMaintTypes)) return false;
      for (let i = 0; i < settings.customMaintTypes.length; i += 1) {
        const item = settings.customMaintTypes[i];
        if (!isPlainObject(item)) return false;
        if (typeof item.name !== 'string' || !item.name.trim()) return false;
        const interval = finiteBackupNumber(item.interval);
        if (interval === null || interval < 0) return false;
      }
    }
    return true;
  }

  function isValidBackupShelterChecks(checks) {
    if (!isPlainObject(checks)) return false;
    const keys = Object.keys(checks);
    for (let i = 0; i < keys.length; i += 1) {
      const value = checks[keys[i]];
      if (value != null && typeof value !== 'string') return false;
    }
    return true;
  }

  function isValidBackupPhotos(photos) {
    if (photos == null) return true;
    if (!isPlainObject(photos)) return false;
    const keys = Object.keys(photos);
    for (let i = 0; i < keys.length; i += 1) {
      if (typeof photos[keys[i]] !== 'string') return false;
    }
    return true;
  }

  /**
   * Backup JSON must be a plain object with array logs and object settings
   * before any in-memory state is replaced. Every record is checked so a
   * corrupted row cannot overwrite the current history.
   */
  function isValidBackupPayload(payload) {
    if (!isPlainObject(payload)) return false;
    if (!Array.isArray(payload.fuelLogs) || !Array.isArray(payload.maintLogs)) return false;
    if (!isPlainObject(payload.settings)) return false;
    if (Object.prototype.hasOwnProperty.call(payload, 'rides') && !Array.isArray(payload.rides)) return false;
    if (Object.prototype.hasOwnProperty.call(payload, 'shelterChecks') && !isPlainObject(payload.shelterChecks)) {
      return false;
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'photos') && payload.photos != null && !isPlainObject(payload.photos)) {
      return false;
    }
    const clean = sanitizeBackupPayload(payload);
    if (!isValidBackupSettings(clean.settings)) return false;
    if (!clean.fuelLogs.every(isValidBackupFuelLog)) return false;
    if (!clean.maintLogs.every(isValidBackupMaintLog)) return false;
    if (Array.isArray(clean.rides) && !clean.rides.every(isValidBackupRide)) return false;
    if (Object.prototype.hasOwnProperty.call(clean, 'shelterChecks') && !isValidBackupShelterChecks(clean.shelterChecks)) {
      return false;
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'photos') && !isValidBackupPhotos(clean.photos)) {
      return false;
    }
    if (Object.prototype.hasOwnProperty.call(clean, 'exportedAt') && clean.exportedAt != null && typeof clean.exportedAt !== 'string') {
      return false;
    }
    return true;
  }

  /** User edits turn a sample row into a real log so stats include it after reload. */
  function applyUserLogEdit(previous, fields) {
    const merged = { ...(previous || {}), ...(fields || {}) };
    if (previous && previous.isSeed === true) {
      merged.isSeed = false;
    }
    return merged;
  }

  function isFuelLogDuplicate(existingLogs, log) {
    const odo = Number(log && log.odometer);
    if (!(odo > 0)) return false;
    return (Array.isArray(existingLogs) ? existingLogs : []).some((entry) => (
      entry && !isSeedEntry(entry) && Number(entry.odometer) === odo
    ));
  }

  function isMaintLogDuplicate(existingLogs, log) {
    if (!log) return false;
    const date = honestOcrDate(log.date);
    const type = honestOcrMaintType(log.type);
    const rawOdo = log.odometer;
    const odo = (rawOdo === 0 || rawOdo === '0') ? 0 : honestOcrOdometer(rawOdo);
    if (!date || !type || odo === null) return false;
    return (Array.isArray(existingLogs) ? existingLogs : []).some((entry) => {
      if (!entry || isSeedEntry(entry)) return false;
      return honestOcrDate(entry.date) === date
        && honestOcrMaintType(entry.type) === type
        && Number(entry.odometer) === Number(odo);
    });
  }

  return {
    STATE_KEY,
    CORRUPTED_BACKUP_KEY,
    honestOcrDate,
    honestOcrOdometer,
    hasConfirmedOdometer,
    honestOcrLiters,
    honestOcrCost,
    honestOcrMaintCost,
    honestOcrStation,
    buildHonestBatchFuelLog,
    batchFuelMissingFields,
    isBatchFuelLogReady,
    applyBatchFuelReviewEdits,
    formatBatchFuelPreview,
    buildHonestBatchMaintLog,
    batchMaintMissingFields,
    isBatchMaintLogReady,
    applyBatchMaintReviewEdits,
    formatBatchMaintPreview,
    isSeedEntry,
    nonSeedLogs,
    isPersistedStateShape,
    inspectPersistedState,
    preserveCorruptedRaw,
    createEmptySafeState,
    recoverCorruptedStorage,
    isSeedLogId,
    applyIsSeedFallback,
    markSeedEntries,
    isRealCalendarIsoDate,
    batchDraftPhotoId,
    discardPendingBatchItem,
    discardAllPendingBatchItems,
    isFuelLogDuplicate,
    isMaintLogDuplicate,
    isPlainObject,
    isValidBackupPayload,
    sanitizeBackupPayload,
    applyUserLogEdit
  };
});
