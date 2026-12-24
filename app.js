// State Management
let state = {
  fuelLogs: [],
  maintLogs: [],
  rides: [],
  shelterChecks: {
    airFilter: '',
    fuses: '',
    radiator: ''
  },
  settings: {
    modelYear: '1978',
    initialOdo: 45000,
    currency: '$',
    lastBackupAt: '',
    lang: 'es',
    bikeName: '',
    customMaintTypes: []
  }
};

const BACKUP_WARN_DAYS = 14;
const PHOTO_DB_NAME = 'goldwing_gas_photos';
const PHOTO_STORE = 'photos';

let photoDbPromise = null;
let photoDbAvailable = false;

// GL-1000 Maintenance intervals (in km)
const MAINTENANCE_SCHEDULES = {
  'Correas de Distribución': { interval: 24000, label: 'Correas', desc: 'Reemplazo de correas de distribución' },
  'Sincronización Carburadores': { interval: 5000, label: 'Carbs', desc: 'Sincronizar los 4 carburadores Keihin' },
  'Ajuste de Válvulas': { interval: 5000, label: 'Válvulas', desc: 'Revisión y ajuste de holgura' },
  'Cambio de Aceite y Filtro': { interval: 5000, label: 'Aceite', desc: 'Aceite de motor 20W-50 y filtro' },
  'Aceite Transmisión Final': { interval: 10000, label: 'Cardán', desc: 'Aceite de transmisión final (cardán)' },
  'Platinos y Bujías': { interval: 10000, label: 'Platinos', desc: 'Ajuste de platinos y cambio de bujías' }
};

// Seed Data for GL-1000 (if local storage is empty)
const SEED_FUEL_LOGS = [
  { id: 'seed-fuel-1', date: '2026-05-15', odometer: 45150, liters: 15.2, cost: 16500, type: 'Turismo', station: 'Shell Apoquindo', notes: 'Carga inicial', photoId: '', image: '', isSeed: true },
  { id: 'seed-fuel-2', date: '2026-05-28', odometer: 45360, liters: 14.8, cost: 16100, type: 'Ciudad', station: 'Copec Vitacura', notes: 'Ruta urbana', photoId: '', image: '', isSeed: true },
  { id: 'seed-fuel-3', date: '2026-06-10', odometer: 45610, liters: 16.5, cost: 18000, type: 'Autopista', station: 'Shell Ruta 68', notes: 'Viaje a Viña', photoId: '', image: '', isSeed: true },
  { id: 'seed-fuel-4', date: '2026-06-25', odometer: 45840, liters: 15.0, cost: 16300, type: 'Turismo', station: 'Petrobras', notes: 'Paseo de fin de semana', photoId: '', image: '', isSeed: true }
];

const SEED_MAINT_LOGS = [
  { id: 'seed-maint-1', date: '2026-05-10', type: 'Correas de Distribución', odometer: 45000, cost: 120000, notes: 'Se instalaron correas Gates nuevas y tensores. Crítico para motor GL-1000.', photoId: '', image: '', isSeed: true },
  { id: 'seed-maint-2', date: '2026-05-10', type: 'Cambio de Aceite y Filtro', odometer: 45000, cost: 35000, notes: 'Aceite Liqui Moly 20W-50 mineral y filtro de aceite original.', photoId: '', image: '', isSeed: true },
  { id: 'seed-maint-3', date: '2026-05-12', type: 'Sincronización Carburadores', odometer: 45050, cost: 50000, notes: 'Sincronización de los 4 carburadores Keihin con vacuómetro. Quedó ralentí muy parejo.', photoId: '', image: '', isSeed: true },
  { id: 'seed-maint-4', date: '2026-05-12', type: 'Ajuste de Válvulas', odometer: 45050, cost: 25000, notes: 'Ajuste de holgura de válvulas (Admisión: 0.10mm, Escape: 0.13mm).', photoId: '', image: '', isSeed: true }
];

let localStorageCorruption = null;
let pendingBatchFuelReviews = [];
let pendingBatchMaintReviews = [];
let selectedSummaryYear = null;
let yearSummaryUiBound = false;
let yearSummaryCardCache = { key: '', blob: null, file: null, filename: '', promise: null };

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  bootApp();
});

async function bootApp() {
  await openPhotoDb();
  await loadData();
  initTabs();
  initFormListeners();
  initOcrEngine();
  initBatchImporter();
  
  // Advanced GL-1000 specialist tools
  initShelterGuide();
  initFuelAdditiveCalc();
  initAltitudeCalc();
  initSparkPlugDiag();
  initServiceWorker();
  initPwaInstall();
  initBackupUi();
  initTableFilters();
  initCustomMaintTypes();
  initYearSummaryUi();
  
  if (typeof applyI18n === 'function') applyI18n();
  updateUI();
  initStorageCorruptionUi();
  showStorageCorruptionNotice();
  consumeSharedGpxInbox();
  initFileLaunchHandler();
}

function createLogId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function isDataUrl(value) {
  return typeof value === 'string' && value.startsWith('data:');
}

function logHasPhoto(log) {
  return !!(log && (log.photoId || isDataUrl(log.image)));
}

function openPhotoDb() {
  if (photoDbPromise) return photoDbPromise;
  photoDbPromise = new Promise((resolve) => {
    if (!window.indexedDB) {
      photoDbAvailable = false;
      resolve(null);
      return;
    }
    const req = indexedDB.open(PHOTO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE)) {
        db.createObjectStore(PHOTO_STORE);
      }
    };
    req.onsuccess = () => {
      photoDbAvailable = true;
      resolve(req.result);
    };
    req.onerror = () => {
      photoDbAvailable = false;
      console.warn('IndexedDB no disponible; las fotos se mantienen en el JSON si hace falta.');
      resolve(null);
    };
  });
  return photoDbPromise;
}

function idbRequest(txOp) {
  return new Promise((resolve, reject) => {
    txOp.oncomplete = () => resolve();
    txOp.onerror = () => reject(txOp.error);
    txOp.onabort = () => reject(txOp.error);
  });
}

async function putPhoto(id, dataUrl) {
  if (!id || !isDataUrl(dataUrl)) return false;
  const db = await openPhotoDb();
  if (!db) return false;
  try {
    const tx = db.transaction(PHOTO_STORE, 'readwrite');
    tx.objectStore(PHOTO_STORE).put(dataUrl, id);
    await idbRequest(tx);
    return true;
  } catch (err) {
    console.error('No se pudo guardar la foto en IndexedDB', err);
    return false;
  }
}

async function getPhoto(id) {
  if (!id) return '';
  const db = await openPhotoDb();
  if (!db) return '';
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTO_STORE, 'readonly');
      const req = tx.objectStore(PHOTO_STORE).get(id);
      req.onsuccess = () => resolve(req.result || '');
      req.onerror = () => resolve('');
    } catch (err) {
      resolve('');
    }
  });
}

async function deletePhoto(id) {
  if (!id) return;
  const db = await openPhotoDb();
  if (!db) return;
  try {
    const tx = db.transaction(PHOTO_STORE, 'readwrite');
    tx.objectStore(PHOTO_STORE).delete(id);
    await idbRequest(tx);
  } catch (err) {
    console.warn('No se pudo borrar la foto', err);
  }
}

async function clearAllPhotos() {
  const db = await openPhotoDb();
  if (!db) return;
  try {
    const tx = db.transaction(PHOTO_STORE, 'readwrite');
    tx.objectStore(PHOTO_STORE).clear();
    await idbRequest(tx);
  } catch (err) {
    console.warn('No se pudieron vaciar las fotos', err);
  }
}

async function getAllPhotos() {
  const db = await openPhotoDb();
  if (!db) return {};
  return new Promise((resolve) => {
    const out = {};
    try {
      const tx = db.transaction(PHOTO_STORE, 'readonly');
      const req = tx.objectStore(PHOTO_STORE).openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          out[cursor.key] = cursor.value;
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      req.onerror = () => resolve(out);
    } catch (err) {
      resolve(out);
    }
  });
}

async function resolveLogPhoto(log) {
  if (!log) return '';
  if (isDataUrl(log.image)) return log.image;
  if (log.photoId) return await getPhoto(log.photoId);
  return '';
}

async function attachPhotoToLog(log, imageData) {
  if (!log.id) log.id = createLogId();
  if (!isDataUrl(imageData)) return;
  const stored = await putPhoto(log.id, imageData);
  if (stored) {
    log.photoId = log.id;
    log.image = '';
  } else {
    log.photoId = log.id;
    log.image = imageData;
  }
}

function ensureSettingsDefaults() {
  if (!state.settings) {
    state.settings = { modelYear: '1978', initialOdo: 45000, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] };
  }
  if (state.settings.lastBackupAt === undefined) {
    state.settings.lastBackupAt = '';
  }
  if (!state.settings.lang) {
    state.settings.lang = 'es';
  }
  if (typeof state.settings.bikeName !== 'string') {
    state.settings.bikeName = '';
  }
  if (!Array.isArray(state.settings.customMaintTypes)) {
    state.settings.customMaintTypes = [];
  }
  if (!state.shelterChecks) {
    state.shelterChecks = { airFilter: '', fuses: '', radiator: '' };
  }
  if (!Array.isArray(state.rides)) {
    state.rides = [];
  }
}

const EXTRA_MAINT_TYPES = ['Frenos / Líquido', 'Neumáticos', 'Batería / Eléctrico', 'Otro'];

function getCustomMaintTypes() {
  return Array.isArray(state.settings && state.settings.customMaintTypes) ? state.settings.customMaintTypes : [];
}

function getAllMaintSchedules() {
  const all = { ...MAINTENANCE_SCHEDULES };
  getCustomMaintTypes().forEach((item) => {
    if (!item || !item.name) return;
    const interval = parseInt(item.interval, 10) || 0;
    if (interval > 0) {
      all[item.name] = { interval, label: item.name, desc: 'Servicio personalizado' };
    }
  });
  return all;
}

function getMaintTypeNames() {
  const names = [...Object.keys(MAINTENANCE_SCHEDULES), ...EXTRA_MAINT_TYPES];
  getCustomMaintTypes().forEach((item) => {
    if (item && item.name && !names.includes(item.name)) names.push(item.name);
  });
  return names;
}

function populateMaintTypeSelect(selected) {
  const sel = document.getElementById('maint-type');
  if (!sel) return;
  const current = selected || sel.value || 'Cambio de Aceite y Filtro';
  sel.innerHTML = getMaintTypeNames().map((name) => {
    const pick = name === current ? ' selected' : '';
    return `<option value="${escapeHtml(name)}"${pick}>${escapeHtml(name)}</option>`;
  }).join('');
}

function populateMaintFilterTypes() {
  const sel = document.getElementById('maint-filter-type');
  if (!sel) return;
  const keep = sel.value;
  const used = [...new Set((state.maintLogs || []).map((l) => l.type).filter(Boolean))];
  const names = [...new Set([...getMaintTypeNames(), ...used])];
  sel.innerHTML = `<option value="">Todos los servicios</option>` +
    names.map((n) => `<option value="${escapeHtml(n)}"${n === keep ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('');
}

function getFuelFilterState() {
  return {
    q: (document.getElementById('fuel-filter-q') || {}).value || '',
    from: (document.getElementById('fuel-filter-from') || {}).value || '',
    to: (document.getElementById('fuel-filter-to') || {}).value || '',
    type: (document.getElementById('fuel-filter-type') || {}).value || ''
  };
}

function getMaintFilterState() {
  return {
    q: (document.getElementById('maint-filter-q') || {}).value || '',
    from: (document.getElementById('maint-filter-from') || {}).value || '',
    to: (document.getElementById('maint-filter-to') || {}).value || '',
    type: (document.getElementById('maint-filter-type') || {}).value || ''
  };
}

function logMatchesFilter(log, f) {
  if (f.from && log.date < f.from) return false;
  if (f.to && log.date > f.to) return false;
  if (f.type && log.type !== f.type) return false;
  if (f.q) {
    const hay = `${log.station || ''} ${log.notes || ''} ${log.type || ''}`.toLowerCase();
    if (!hay.includes(f.q.trim().toLowerCase())) return false;
  }
  return true;
}

function initTableFilters() {
  ['fuel-filter-q', 'fuel-filter-from', 'fuel-filter-to', 'fuel-filter-type'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => renderFuelLogsTable());
    if (el && el.tagName === 'SELECT') el.addEventListener('change', () => renderFuelLogsTable());
  });
  const clearFuel = document.getElementById('btn-fuel-filter-clear');
  if (clearFuel) {
    clearFuel.addEventListener('click', () => {
      ['fuel-filter-q', 'fuel-filter-from', 'fuel-filter-to', 'fuel-filter-type'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      renderFuelLogsTable();
    });
  }
  ['maint-filter-q', 'maint-filter-from', 'maint-filter-to', 'maint-filter-type'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => renderMaintLogsTable());
    if (el && el.tagName === 'SELECT') el.addEventListener('change', () => renderMaintLogsTable());
  });
  const clearMaint = document.getElementById('btn-maint-filter-clear');
  if (clearMaint) {
    clearMaint.addEventListener('click', () => {
      ['maint-filter-q', 'maint-filter-from', 'maint-filter-to', 'maint-filter-type'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      renderMaintLogsTable();
    });
  }
}

function renderCustomMaintList() {
  const box = document.getElementById('custom-maint-list');
  if (!box) return;
  const items = getCustomMaintTypes();
  if (!items.length) {
    box.innerHTML = '<p class="text-muted" style="font-size: 0.8rem;">Todavía no hay tipos extra. El schedule GL-1000 sigue fijo.</p>';
    return;
  }
  box.innerHTML = items.map((item, i) => `
    <div class="custom-maint-row">
      <span><strong>${escapeHtml(item.name)}</strong> · cada ${(parseInt(item.interval, 10) || 0).toLocaleString()} km</span>
      <button type="button" class="btn-icon btn-icon-danger" onclick="deleteCustomMaintType(${i})" title="Quitar"><i class="fa-solid fa-trash-can"></i></button>
    </div>`).join('');
}

function initCustomMaintTypes() {
  const form = document.getElementById('form-custom-maint');
  if (!form) return;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (document.getElementById('custom-maint-name').value || '').trim();
    const interval = parseInt(document.getElementById('custom-maint-interval').value, 10);
    if (!name || !interval || interval < 100) {
      notifyUser('Indica un nombre y un intervalo de al menos 100 km.', 'error');
      return;
    }
    const list = getCustomMaintTypes();
    if (list.some((x) => x.name.toLowerCase() === name.toLowerCase()) || MAINTENANCE_SCHEDULES[name]) {
      notifyUser('Ese tipo ya existe.', 'error');
      return;
    }
    list.push({ name, interval });
    state.settings.customMaintTypes = list;
    saveData();
    form.reset();
    updateUI();
  });
}

window.deleteCustomMaintType = function (index) {
  const list = getCustomMaintTypes();
  list.splice(index, 1);
  state.settings.customMaintTypes = list;
  saveData();
  updateUI();
};

function ensureLogIds(logs) {
  logs.forEach((log) => {
    if (!log.id) log.id = createLogId();
    if (!log.photoId) log.photoId = '';
  });
}

async function migrateEmbeddedPhotosToIdb() {
  let moved = 0;
  const migrateList = async (logs) => {
    for (const log of logs) {
      if (!log.id) log.id = createLogId();
      if (isDataUrl(log.image)) {
        const stored = await putPhoto(log.id, log.image);
        log.photoId = log.id;
        if (stored) {
          log.image = '';
          moved++;
        }
      }
    }
  };
  await migrateList(state.fuelLogs || []);
  await migrateList(state.maintLogs || []);
  return moved;
}

function persistableState() {
  const clone = JSON.parse(JSON.stringify(state));
  const stripInlinePhotos = photoDbAvailable;
  (clone.fuelLogs || []).forEach((log) => {
    delete log.efficiency;
    delete log.gpsKm;
    delete log.gpsEfficiency;
    if (stripInlinePhotos && isDataUrl(log.image)) log.image = '';
  });
  (clone.maintLogs || []).forEach((log) => {
    if (stripInlinePhotos && isDataUrl(log.image)) log.image = '';
  });
  return clone;
}

function honestDataApi() {
  return typeof GoldwingHonestData !== 'undefined' ? GoldwingHonestData : null;
}

function dateCsvApi() {
  return typeof GoldwingDateCsv !== 'undefined' ? GoldwingDateCsv : null;
}

function yearSummaryApi() {
  return typeof GoldwingYearSummary !== 'undefined' ? GoldwingYearSummary : null;
}

function yearSummaryCardApi() {
  return typeof GoldwingYearSummaryCard !== 'undefined' ? GoldwingYearSummaryCard : null;
}

// Load state from localStorage or seed
async function loadData() {
  const api = honestDataApi();
  const savedState = localStorage.getItem('goldwing_gas_state');
  let inspection;
  if (api) {
    inspection = api.inspectPersistedState(savedState);
  } else if (!savedState) {
    inspection = { status: 'empty' };
  } else {
    try {
      inspection = { status: 'ok', parsed: JSON.parse(savedState) };
    } catch (e) {
      inspection = { status: 'corrupt', reason: 'parse' };
    }
  }

  if (inspection.status === 'ok') {
    state = inspection.parsed;
    localStorageCorruption = null;
    ensureSettingsDefaults();
    if (api) api.applyIsSeedFallback(state);
    ensureLogIds(state.fuelLogs || (state.fuelLogs = []));
    ensureLogIds(state.maintLogs || (state.maintLogs = []));
    const moved = await migrateEmbeddedPhotosToIdb();
    if (moved > 0) saveData();
    return;
  }

  if (inspection.status === 'corrupt') {
    console.error('Datos locales corruptos. Se conservó una copia de respaldo y no se sobrescribió goldwing_gas_state.');
    const recovery = api
      ? api.recoverCorruptedStorage(localStorage, savedState)
      : { state: { fuelLogs: [], maintLogs: [], rides: [], shelterChecks: { airFilter: '', fuses: '', radiator: '' }, settings: { modelYear: '1978', initialOdo: 0, currency: '$', lastBackupAt: '', lang: 'es', bikeName: '', customMaintTypes: [] } }, backup: { ok: false, key: 'goldwing_gas_state_corrupted_backup' } };
    if (!api) {
      try {
        localStorage.setItem('goldwing_gas_state_corrupted_backup', savedState);
        recovery.backup = { ok: true, key: 'goldwing_gas_state_corrupted_backup' };
      } catch (backupErr) {
        console.error('No se pudo guardar el respaldo de datos corruptos', backupErr);
      }
    }
    state = recovery.state;
    localStorageCorruption = {
      backupKey: (recovery.backup && recovery.backup.key) || 'goldwing_gas_state_corrupted_backup',
      backupOk: !!(recovery.backup && recovery.backup.ok)
    };
    ensureSettingsDefaults();
    return;
  }

  seedState();
}

function seedState() {
  state.fuelLogs = SEED_FUEL_LOGS.map((log) => ({ ...log, isSeed: true }));
  state.maintLogs = SEED_MAINT_LOGS.map((log) => ({ ...log, isSeed: true }));
  state.rides = [];
  state.shelterChecks = { airFilter: '', fuses: '', radiator: '' };
  state.settings = {
    modelYear: '1978',
    initialOdo: 45000,
    currency: '$',
    lastBackupAt: '',
    lang: 'es',
    bikeName: '',
    customMaintTypes: []
  };
  saveData();
}

function saveData() {
  if (localStorageCorruption && !localStorageCorruption.acknowledged) {
    return;
  }
  try {
    localStorage.setItem('goldwing_gas_state', JSON.stringify(persistableState()));
  } catch (e) {
    console.error('Error al guardar localStorage', e);
    if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
      notifyUser('El almacenamiento del navegador está lleno. Descarga un respaldo JSON desde Ajustes y libera espacio.', 'error');
    }
  }
}

function ensureAppToast() {
  let el = document.getElementById('app-toast');
  if (el) {
    if (!el.getAttribute('role')) el.setAttribute('role', 'status');
    if (!el.getAttribute('aria-live')) el.setAttribute('aria-live', 'polite');
    return el;
  }
  el = document.createElement('div');
  el.id = 'app-toast';
  el.className = 'app-toast';
  el.hidden = true;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-atomic', 'true');
  if (document.body) document.body.appendChild(el);
  return el;
}

function showToast(message, type) {
  const el = ensureAppToast();
  if (!el) return;
  el.hidden = false;
  el.textContent = String(message == null ? '' : message);
  el.classList.remove('is-error', 'is-success', 'is-info');
  el.classList.add(type === 'error' ? 'is-error' : (type === 'success' ? 'is-success' : 'is-info'));
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.hidden = true;
  }, 5000);
}

function notifyUser(message, type) {
  showToast(message, type || 'info');
}

function todayIsoDate() {
  const api = dateCsvApi();
  if (api) return api.formatLocalIsoDate();
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isSeedLog(log) {
  return !!(log && log.isSeed === true);
}

function realFuelLogs() {
  const api = honestDataApi();
  if (api && typeof api.nonSeedLogs === 'function') return api.nonSeedLogs(state.fuelLogs);
  return (state.fuelLogs || []).filter((log) => log && !isSeedLog(log));
}

function realMaintLogs() {
  const api = honestDataApi();
  if (api && typeof api.nonSeedLogs === 'function') return api.nonSeedLogs(state.maintLogs);
  return (state.maintLogs || []).filter((log) => log && !isSeedLog(log));
}

function hasSeedLogs() {
  return (state.fuelLogs || []).some(isSeedLog) || (state.maintLogs || []).some(isSeedLog);
}

function statsBaselineOdo() {
  if (hasSeedLogs()) return 0;
  return parseInt(state.settings.initialOdo, 10) || 0;
}

function getMaxLoggedOdometer(excludeLogId) {
  let maxOdo = statsBaselineOdo();
  const allLogs = [...realFuelLogs(), ...realMaintLogs()];
  allLogs.forEach((log) => {
    if (excludeLogId && log.id === excludeLogId) return;
    const odo = parseInt(log.odometer, 10);
    if (odo > 0 && odo > maxOdo) maxOdo = odo;
  });
  return maxOdo;
}

function validateFuelLogForm({ date, odometer, liters, cost, logId }) {
  const errors = [];
  const warnings = [];
  const initialOdo = statsBaselineOdo();

  if (!date) errors.push(typeof t === 'function' ? t('validation.dateRequired') : 'La fecha es obligatoria.');
  if (date && date > todayIsoDate()) {
    warnings.push(typeof t === 'function' ? t('validation.futureDate') : 'La fecha es posterior a hoy.');
  }
  if (isNaN(odometer)) {
    errors.push(typeof t === 'function' ? t('validation.odometerRequired') : 'El odómetro es obligatorio.');
  } else if ((dateCsvApi() ? dateCsvApi().odometerViolatesInitial(odometer, initialOdo) : (odometer !== 0 && odometer < initialOdo))) {
    const msg = typeof t === 'function' ? t('validation.odometerBelowInitial', { km: initialOdo.toLocaleString() }) : `El kilometraje no puede ser inferior al odómetro inicial (${initialOdo.toLocaleString()} km).`;
    errors.push(msg);
  } else if (odometer > 0) {
    const maxOdo = getMaxLoggedOdometer(logId);
    if (odometer < maxOdo) {
      const msg = typeof t === 'function' ? t('validation.odometerBelowPrevious', { km: maxOdo.toLocaleString() }) : `El odómetro (${maxOdo.toLocaleString()} km) es menor al último registro.`;
      warnings.push(msg);
    }
  }
  if (isNaN(liters) || liters <= 0) {
    errors.push(typeof t === 'function' ? t('validation.litersPositive') : 'Los litros deben ser mayores que 0.');
  }
  if (isNaN(cost) || cost <= 0) {
    errors.push(typeof t === 'function' ? t('validation.costPositive') : 'El costo debe ser mayor que 0.');
  }
  return { errors, warnings };
}

function validateMaintLogForm({ date, odometer, cost, logId }) {
  const errors = [];
  const warnings = [];
  const initialOdo = statsBaselineOdo();

  if (!date) errors.push(typeof t === 'function' ? t('validation.dateRequired') : 'La fecha es obligatoria.');
  if (date && date > todayIsoDate()) {
    warnings.push(typeof t === 'function' ? t('validation.futureDate') : 'La fecha es posterior a hoy.');
  }
  if (isNaN(odometer)) {
    errors.push(typeof t === 'function' ? t('validation.odometerRequired') : 'El odómetro es obligatorio.');
  } else if ((dateCsvApi() ? dateCsvApi().odometerViolatesInitial(odometer, initialOdo) : (odometer !== 0 && odometer < initialOdo))) {
    const msg = typeof t === 'function' ? t('validation.odometerBelowInitial', { km: initialOdo.toLocaleString() }) : `El kilometraje no puede ser inferior al odómetro inicial (${initialOdo.toLocaleString()} km).`;
    errors.push(msg);
  } else if (odometer > 0) {
    const maxOdo = getMaxLoggedOdometer(logId);
    if (odometer < maxOdo) {
      const msg = typeof t === 'function' ? t('validation.odometerBelowPrevious', { km: maxOdo.toLocaleString() }) : `El odómetro (${maxOdo.toLocaleString()} km) es menor al último registro.`;
      warnings.push(msg);
    }
  }
  if (cost !== null && cost !== '' && (isNaN(cost) || cost < 0)) {
    errors.push(typeof t === 'function' ? t('validation.costInvalid') : 'El costo no puede ser negativo.');
  }
  return { errors, warnings };
}

function confirmIfWarnings(warnings) {
  if (!warnings.length) return true;
  const title = typeof t === 'function' ? t('validation.warningsTitle') : 'Revisa estos avisos:';
  const footer = typeof t === 'function' ? t('validation.continueAnyway') : '¿Deseas guardar de todos modos?';
  const body = warnings.map((w, i) => `${i + 1}. ${w}`).join('\n');
  return confirm(`${title}\n\n${body}\n\n${footer}`);
}

function showValidationErrors(errors) {
  alert(errors.join('\n'));
}

function haversineKm(a, b) {
  const R = 6371;
  const toRad = (deg) => deg * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function gpxElements(doc, tag) {
  const namespaces = [
    'http://www.topografix.com/GPX/1/1',
    'http://www.topografix.com/GPX/1/0'
  ];
  let nodes = [];
  namespaces.forEach((ns) => {
    nodes = nodes.concat(Array.from(doc.getElementsByTagNameNS(ns, tag)));
  });
  if (!nodes.length) nodes = Array.from(doc.getElementsByTagName(tag));
  return nodes;
}

function isoDateFromGpxTime(raw) {
  if (!raw) return '';
  const d = new Date(raw.trim());
  if (Number.isNaN(d.getTime())) return '';
  const api = dateCsvApi();
  return api ? api.formatLocalIsoDate(d) : todayIsoDateFrom(d);
}

function todayIsoDateFrom(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addIsoDays(iso, days) {
  const api = dateCsvApi();
  if (api) return api.addIsoDays(iso, days);
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function parseGpxText(xmlText, fileName) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('El archivo GPX no es XML válido.');
  }

  const trk = gpxElements(doc, 'trk')[0];
  const rte = gpxElements(doc, 'rte')[0];
  const meta = gpxElements(doc, 'metadata')[0];
  const nameFrom = (el) => {
    if (!el) return '';
    const n = gpxElements(el, 'name')[0];
    return n ? n.textContent.trim() : '';
  };
  const metaName = nameFrom(trk) || nameFrom(rte) || nameFrom(meta);
  const fallbackName = (fileName || 'Viaje Beeline').replace(/\.gpx$/i, '');

  let pts = gpxElements(doc, 'trkpt');
  if (!pts.length) pts = gpxElements(doc, 'rtept');

  const points = pts.map((el) => {
    const timeEl = gpxElements(el, 'time')[0];
    return {
      lat: parseFloat(el.getAttribute('lat')),
      lon: parseFloat(el.getAttribute('lon')),
      time: timeEl ? timeEl.textContent.trim() : ''
    };
  }).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));

  if (points.length < 2) {
    throw new Error('El GPX no trae una traza suficiente (mínimo 2 puntos). Exporta la ruta recorrida desde Beeline.');
  }

  let distanceKm = 0;
  for (let i = 1; i < points.length; i++) {
    distanceKm += haversineKm(points[i - 1], points[i]);
  }

  const timed = points.filter((p) => p.time);
  const startTime = timed.length ? timed[0].time : '';
  const endTime = timed.length ? timed[timed.length - 1].time : '';
  let durationMin = null;
  if (startTime && endTime) {
    const ms = new Date(endTime).getTime() - new Date(startTime).getTime();
    if (Number.isFinite(ms) && ms > 0) durationMin = Math.round(ms / 60000);
  }

  return {
    name: metaName || fallbackName,
    date: isoDateFromGpxTime(startTime) || isoDateFromGpxTime(endTime),
    distanceKm: Math.round(distanceKm * 10) / 10,
    durationMin,
    pointCount: points.length,
    startedAt: startTime,
    endedAt: endTime
  };
}

function rideForFuelLog(log) {
  if (!log || !log.id || !Array.isArray(state.rides)) return null;
  return state.rides.find((r) => r.fuelLogId === log.id) || null;
}

function usedRideFuelIds() {
  return new Set((state.rides || []).map((r) => r.fuelLogId).filter(Boolean));
}

function fuelSegmentKm(log) {
  const initialOdo = statsBaselineOdo();
  const api = dateCsvApi();
  const source = realFuelLogs();
  const sorted = api && typeof api.sortFuelLogsChronologically === 'function'
    ? api.sortFuelLogsChronologically(source)
    : [...source].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || ((Number(a.odometer) || 0) - (Number(b.odometer) || 0)));
  const idx = sorted.findIndex((l) => l === log || l.id === log.id);
  if (idx < 0) return 0;
  const current = parseInt(sorted[idx].odometer, 10) || 0;
  if (!current) return 0;
  let prev = initialOdo;
  for (let j = idx - 1; j >= 0; j--) {
    if (sorted[j].odometer > 0) {
      prev = sorted[j].odometer;
      break;
    }
  }
  return current > prev ? current - prev : 0;
}

function matchFuelLogForRide(ride) {
  const used = usedRideFuelIds();
  const dates = [ride.date, addIsoDays(ride.date, 1)].filter(Boolean);
  const candidates = realFuelLogs().filter((l) => !used.has(l.id) && dates.includes(l.date));
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  let best = candidates[0];
  let bestDelta = Infinity;
  candidates.forEach((log) => {
    const seg = fuelSegmentKm(log);
    const delta = Math.abs(seg - ride.distanceKm);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = log;
    }
  });
  return best;
}

function isDuplicateRide(ride) {
  return (state.rides || []).some((existing) => {
    if (existing.date !== ride.date) return false;
    return Math.abs((existing.distanceKm || 0) - ride.distanceKm) < 1;
  });
}

function importParsedRide(parsed, source) {
  if (isDuplicateRide(parsed)) {
    return { status: 'duplicate', ride: null };
  }
  const ride = {
    id: createLogId(),
    source: source || 'beeline',
    name: parsed.name,
    date: parsed.date || '',
    distanceKm: parsed.distanceKm,
    durationMin: parsed.durationMin,
    pointCount: parsed.pointCount,
    fuelLogId: ''
  };
  const match = ride.date ? matchFuelLogForRide(ride) : null;
  if (match) ride.fuelLogId = match.id;
  state.rides.push(ride);
  return { status: 'ok', ride, linked: !!match };
}

function unlinkRidesFromFuel(fuelLogId) {
  (state.rides || []).forEach((ride) => {
    if (ride.fuelLogId === fuelLogId) ride.fuelLogId = '';
  });
}

function populateFuelRideSelect(currentFuelId, selectedRideId) {
  const select = document.getElementById('fuel-ride-id');
  if (!select) return;
  const current = selectedRideId || '';
  const options = ['<option value="">Sin viaje GPS</option>'];
  (state.rides || []).forEach((ride) => {
    const taken = ride.fuelLogId && ride.fuelLogId !== currentFuelId;
    if (taken) return;
    const dur = ride.durationMin ? ` · ${ride.durationMin} min` : '';
    const label = `${ride.date || 's/fecha'} — ${ride.distanceKm.toFixed(1)} km${dur} — ${ride.name}`;
    const sel = ride.id === current ? ' selected' : '';
    options.push(`<option value="${escapeHtml(ride.id)}"${sel}>${escapeHtml(label)}</option>`);
  });
  select.innerHTML = options.join('');
}

function renderRidesList() {
  const lists = document.querySelectorAll('.rides-list');
  if (!lists.length) return;
  const rides = [...(state.rides || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const html = !rides.length
    ? '<p class="text-muted" style="font-size: 0.8rem; margin: 8px 0 0;">Todavía no hay viajes GPS. Exporta un GPX <em>ridden</em> desde Beeline.</p>'
    : rides.map((ride) => {
      const fuel = state.fuelLogs.find((l) => l.id === ride.fuelLogId);
      const link = fuel
        ? `ligado a carga del ${new Date(fuel.date).toLocaleDateString('es-ES', { timeZone: 'UTC' })} (${fuel.odometer.toLocaleString()} km)`
        : 'sin carga asociada';
      const dur = ride.durationMin ? ` · ${ride.durationMin} min` : '';
      return `<div class="ride-row">
      <div>
        <strong>${escapeHtml(ride.name)}</strong>
        <span class="text-muted">${ride.date || 's/fecha'} · ${ride.distanceKm.toFixed(1)} km${dur}<br>${escapeHtml(link)}</span>
      </div>
      <button type="button" class="btn-icon btn-icon-danger" onclick="deleteRide(${jsStringAttr(ride.id)})" title="Quitar viaje"><i class="fa-solid fa-trash-can"></i></button>
    </div>`;
    }).join('');
  lists.forEach((list) => { list.innerHTML = html; });
}

window.deleteRide = function(rideId) {
  if (!confirm('¿Quitar este viaje GPS de la bitácora? No borra la carga de bencina.')) return;
  state.rides = (state.rides || []).filter((r) => r.id !== rideId);
  saveData();
  updateUI();
};

async function fileLooksLikeGpx(file) {
  if (!file) return false;
  if (/\.gpx$/i.test(file.name || '') || /gpx/i.test(file.type || '')) return true;
  try {
    const head = await file.slice(0, 900).text();
    return /<gpx[\s>]/i.test(head) || /topografix\.com\/GPX/i.test(head);
  } catch (err) {
    return false;
  }
}

async function importGpxTexts(items) {
  let imported = 0;
  let linked = 0;
  let duplicates = 0;
  let errors = 0;
  for (const item of items) {
    try {
      const parsed = parseGpxText(item.text, item.name || 'viaje.gpx');
      const result = importParsedRide(parsed, 'beeline');
      if (result.status === 'duplicate') duplicates++;
      else {
        imported++;
        if (result.linked) linked++;
      }
    } catch (err) {
      console.error(err);
      errors++;
    }
  }
  if (imported) saveData();
  updateUI();
  notifyUser(
    `GPX: ${imported} viaje(s) importado(s)` +
      (linked ? `, ${linked} ligado(s) a una carga` : '') +
      (duplicates ? `, ${duplicates} duplicado(s)` : '') +
      (errors ? `, ${errors} con error` : '') + '.',
    imported ? 'success' : 'error'
  );
}

async function importGpxFiles(fileList) {
  const raw = Array.from(fileList || []);
  const files = [];
  for (const f of raw) {
    if (await fileLooksLikeGpx(f)) files.push(f);
  }
  if (!files.length) {
    notifyUser('Selecciona un archivo .gpx exportado desde Beeline (ruta recorrida / ridden).', 'error');
    return;
  }
  const items = [];
  for (const file of files) {
    items.push({ name: file.name, text: await readFileAsText(file) });
  }
  await importGpxTexts(items);
}

function stripShareQueryParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const share = params.get('share');
    if (share !== 'beeline' && share !== 'gpx') return;
    params.delete('share');
    const next = params.toString();
    const clean = window.location.pathname + (next ? `?${next}` : '') + window.location.hash;
    window.history.replaceState({}, '', clean);
  } catch (err) {
    console.warn('No se pudo limpiar el parámetro share', err);
  }
}

async function consumeSharedGpxInbox() {
  if (!('caches' in window)) {
    stripShareQueryParam();
    return;
  }
  try {
    const inbox = await caches.open('goldwinggas-share-inbox');
    const keys = await inbox.keys();
    if (!keys.length) {
      stripShareQueryParam();
      return;
    }
    const items = [];
    for (const req of keys) {
      const res = await inbox.match(req);
      if (!res) continue;
      const text = await res.text();
      const rawName = res.headers.get('X-Filename') || 'shared.gpx';
      const name = decodeURIComponent(rawName);
      items.push({ name, text });
      await inbox.delete(req);
    }
    if (items.length) {
      await importGpxTexts(items);
    }
  } catch (err) {
    console.warn('No se pudieron leer GPX compartidos', err);
  } finally {
    stripShareQueryParam();
  }
}

function initFileLaunchHandler() {
  if (!('launchQueue' in window)) return;
  window.launchQueue.setConsumer(async (params) => {
    if (!params.files || !params.files.length) return;
    const files = [];
    for (const handle of params.files) {
      try {
        files.push(await handle.getFile());
      } catch (err) {
        console.warn(err);
      }
    }
    if (files.length) importGpxFiles(files);
  });
}

// Navigation Tabs
function initTabs() {
  const tabs = document.querySelectorAll('.nav-tab');
  const panes = document.querySelectorAll('.tab-pane');
  
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      panes.forEach(p => p.classList.remove('active'));
      
      tab.classList.add('active');
      const targetPane = document.getElementById(tab.dataset.tab);
      if (targetPane) {
        targetPane.classList.add('active');
      }
      
      // If fuel tab, redraw Chart.js graph
      if (tab.dataset.tab === 'tab-fuel') {
        renderFuelChart();
        updateEfficiencyStyleChart();
      }
    });
  });
}

// Global UI Updater
function updateUI() {
  // Update Header Odometer
  updateHeaderOdometer();
  
  // Model year badges
  document.getElementById('model-year-display').textContent = state.settings.modelYear;
  
  // Settings Form values
  document.getElementById('settings-model-year').value = state.settings.modelYear;
  const bikeNameEl = document.getElementById('settings-bike-name');
  if (bikeNameEl) bikeNameEl.value = state.settings.bikeName || '';
  document.getElementById('settings-initial-odo').value = state.settings.initialOdo;
  document.getElementById('settings-currency').value = normalizeCurrencySymbol(state.settings.currency);
  const langEl = document.getElementById('settings-language');
  if (langEl) langEl.value = state.settings.lang || 'es';
  if (typeof applyI18n === 'function') applyI18n();
  
  // Calculate Stats
  const stats = calculateStats();
  
  // Update Digital Stats
  document.getElementById('stat-total-dist').textContent = stats.totalDist.toLocaleString();
  document.getElementById('stat-total-fuel').textContent = stats.totalFuel.toFixed(1);
  document.getElementById('stat-total-cost').textContent = `${state.settings.currency}${stats.totalCost.toLocaleString()}`;
  document.getElementById('stat-avg-consumption').textContent = stats.avgConsumption > 0 ? stats.avgConsumption.toFixed(2) : '--.-';
  document.getElementById('val-eff-digital').textContent = stats.avgEfficiency > 0 ? stats.avgEfficiency.toFixed(1) : '--.-';
  
  const estimatedRange = stats.avgEfficiency > 0 ? Math.round(stats.avgEfficiency * 15) : 0; // 15 liters usable before reserve
  document.getElementById('val-fuel-range').textContent = estimatedRange > 0 ? estimatedRange : '---';

  // Update Gauges needles
  updateGauges(stats.avgEfficiency, estimatedRange);
  
  populateMaintTypeSelect();
  populateMaintFilterTypes();
  renderCustomMaintList();
  
  // Render logs lists tables
  renderFuelLogsTable();
  renderMaintLogsTable();
  
  // Update maintenance lamps & schedules list
  updateMaintenanceStatus(stats.currentOdo);
  renderExtraCharts();
  
  // Update Shelter UI if initialized
  if (typeof selectedShelterComponent !== 'undefined' && document.getElementById('shelter-status-badge')) {
    showShelterComponentDetails(selectedShelterComponent);
  }
  
  // Update driving style chart if active tab is fuel
  const activeTab = document.querySelector('.nav-tab.active');
  if (activeTab && activeTab.dataset.tab === 'tab-fuel') {
    updateEfficiencyStyleChart();
  }

  updateBackupStatus();
  renderRidesList();
  renderYearSummaryCard();
}

function summaryLocale() {
  return typeof getDateLocale === 'function' ? getDateLocale() : 'es-ES';
}

function currentSummaryYear() {
  const api = yearSummaryApi();
  if (api && typeof api.localCalendarYear === 'function') return api.localCalendarYear();
  return new Date().getFullYear();
}

function formatSummaryNumber(value, fractionDigits) {
  const digits = Number.isInteger(fractionDigits) ? fractionDigits : 0;
  return Number(value).toLocaleString(summaryLocale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: true
  });
}

function formatSummaryLiters(liters) {
  if (!Number.isFinite(liters) || liters <= 0) return '—';
  return `${formatSummaryNumber(liters, 1)} L`;
}

function formatSummaryCost(cost, currency) {
  if (!Number.isFinite(cost) || cost < 0) return '—';
  const symbol = currency || '$';
  return `${symbol}${formatSummaryNumber(Math.round(cost), 0)}`;
}

function formatSummaryKm(km) {
  if (!Number.isFinite(km) || km < 0) return '—';
  return `${formatSummaryNumber(Math.round(km), 0)} km`;
}

function summaryCountLabel(count, singularKey, pluralKey, singularFallback, pluralFallback) {
  const n = Number(count) || 0;
  if (typeof t === 'function') {
    return t(n === 1 ? singularKey : pluralKey, { count: n });
  }
  return n === 1 ? singularFallback : pluralFallback.replace('{count}', String(n));
}

function initYearSummaryUi() {
  const select = document.getElementById('year-summary-year');
  if (!select || yearSummaryUiBound) return;
  yearSummaryUiBound = true;
  select.addEventListener('change', () => {
    const year = parseInt(select.value, 10);
    selectedSummaryYear = Number.isInteger(year) ? year : currentSummaryYear();
    renderYearSummaryCard();
  });
}

function yearSummaryExportCanShareFiles() {
  return typeof navigator !== 'undefined'
    && typeof navigator.share === 'function'
    && typeof navigator.canShare === 'function';
}

function yearSummaryExportLabel() {
  if (typeof t === 'function') {
    return t(yearSummaryExportCanShareFiles() ? 'yearSummary.exportShare' : 'yearSummary.exportDownload');
  }
  return yearSummaryExportCanShareFiles()
    ? 'Compartir / Descargar tarjeta'
    : 'Descargar tarjeta PNG';
}

function yearSummaryExportPreparingLabel() {
  if (typeof t === 'function') return t('yearSummary.exportPreparing');
  return 'Preparando tarjeta...';
}

function yearSummaryCanExportPng(summary) {
  const api = yearSummaryApi();
  if (api && typeof api.canExportYearSummaryCard === 'function') {
    return api.canExportYearSummaryCard(summary);
  }
  const fillups = Number(summary && summary.fillups);
  return !!(summary && summary.hasData === true && Number.isFinite(fillups) && fillups > 0);
}

function yearSummaryCardCacheReady(summary) {
  const api = yearSummaryCardApi();
  if (!api || !summary || summary.hasData !== true || !yearSummaryCanExportPng(summary)) return false;
  const key = api.yearSummaryCardSignature(summary, yearSummaryCardRenderOptions(summary));
  return yearSummaryCardCache.key === key && !!yearSummaryCardCache.file && !!yearSummaryCardCache.blob;
}

function yearSummaryCardCachePreparing(summary) {
  const api = yearSummaryCardApi();
  if (!api || !summary || summary.hasData !== true || !yearSummaryCanExportPng(summary)) return false;
  const key = api.yearSummaryCardSignature(summary, yearSummaryCardRenderOptions(summary));
  return yearSummaryCardCache.key === key && !!yearSummaryCardCache.promise && !yearSummaryCardCacheReady(summary);
}

function yearSummaryExportFailedLabel() {
  if (typeof t === 'function') return t('yearSummary.exportFailed');
  return 'No se pudo generar la tarjeta PNG. Inténtalo de nuevo.';
}

function syncYearSummaryExportButton(summary) {
  const btn = document.getElementById('btn-year-summary-export');
  if (!btn) return;
  const preparing = yearSummaryCardCachePreparing(summary);
  btn.disabled = preparing;
  btn.textContent = preparing ? yearSummaryExportPreparingLabel() : yearSummaryExportLabel();
}

function clearYearSummaryCardCache() {
  yearSummaryCardCache = { key: '', blob: null, file: null, filename: '', promise: null };
}

function yearSummaryCardRenderOptions(summary) {
  const settings = (state && state.settings) || {};
  return {
    lang: typeof getLang === 'function' ? getLang() : (settings.lang || 'es'),
    locale: summaryLocale(),
    currency: settings.currency || '$',
    settings: settings,
    generatedDate: todayIsoDate()
  };
}

function prepareYearSummaryCardExport(summary) {
  const api = yearSummaryCardApi();
  if (!api || !summary || summary.hasData !== true || !yearSummaryCanExportPng(summary)) {
    clearYearSummaryCardCache();
    return Promise.resolve(null);
  }

  const options = yearSummaryCardRenderOptions(summary);
  const key = api.yearSummaryCardSignature(summary, options);
  if (yearSummaryCardCache.key === key && yearSummaryCardCache.file && yearSummaryCardCache.blob) {
    return Promise.resolve(yearSummaryCardCache.file);
  }
  if (yearSummaryCardCache.key === key && yearSummaryCardCache.promise) {
    return yearSummaryCardCache.promise;
  }

  const filename = api.yearSummaryCardFilename(summary.year);
  yearSummaryCardCache = { key: key, blob: null, file: null, filename: filename, promise: null };
  const pending = api.renderYearSummaryCard(summary, options).then((blob) => {
    if (yearSummaryCardCache.key !== key) return null;
    const file = typeof File === 'function'
      ? new File([blob], filename, { type: 'image/png' })
      : blob;
    yearSummaryCardCache.blob = blob;
    yearSummaryCardCache.file = file;
    yearSummaryCardCache.filename = filename;
    return file;
  }).catch(() => {
    if (yearSummaryCardCache.key === key) {
      clearYearSummaryCardCache();
      syncYearSummaryExportButton(summary);
    }
    return null;
  });
  yearSummaryCardCache.promise = pending;
  return pending;
}

function downloadYearSummaryCard(blob, filename) {
  if (!blob) return;
  downloadBlob(blob, filename || 'goldwinggas-resumen.png');
}

function onYearSummaryExportClick() {
  const api = yearSummaryApi();
  const year = selectedSummaryYear == null ? currentSummaryYear() : selectedSummaryYear;
  const summary = api ? api.computeYearSummary(state, year) : null;
  if (!summary || summary.hasData !== true || !yearSummaryCanExportPng(summary)) return;

  const cached = yearSummaryCardCache;
  const filename = cached.filename
    || (yearSummaryCardApi() ? yearSummaryCardApi().yearSummaryCardFilename(year) : `goldwinggas-resumen-${year}.png`);

  if (cached.file && yearSummaryExportCanShareFiles()) {
    try {
      if (navigator.canShare({ files: [cached.file] })) {
        const title = typeof t === 'function'
          ? t('yearSummary.shareTitle', { year })
          : `Resumen ${year}`;
        const text = typeof t === 'function'
          ? t('yearSummary.shareText', { year })
          : `Resumen ${year} · GoldwingGas`;
        navigator.share({ files: [cached.file], title: title, text: text }).catch((err) => {
          if (err && err.name === 'AbortError') return;
          downloadYearSummaryCard(cached.blob, filename);
        });
        return;
      }
    } catch (err) {
      // Share sheet unavailable; fall through to download.
    }
  }

  if (cached.blob) {
    downloadYearSummaryCard(cached.blob, filename);
    return;
  }

  const btn = document.getElementById('btn-year-summary-export');
  if (btn) {
    btn.disabled = true;
    btn.textContent = yearSummaryExportPreparingLabel();
  }
  prepareYearSummaryCardExport(summary).then((file) => {
    syncYearSummaryExportButton(summary);
    if (file && yearSummaryCardCache.blob) {
      downloadYearSummaryCard(yearSummaryCardCache.blob, yearSummaryCardCache.filename || filename);
      return;
    }
    notifyUser(yearSummaryExportFailedLabel(), 'error');
  });
}

function renderYearSummaryExportSlot(summary) {
  const slot = document.getElementById('year-summary-export-slot');
  if (!slot) return;

  if (!summary || summary.hasData !== true || !yearSummaryCanExportPng(summary)) {
    while (slot.firstChild) slot.removeChild(slot.firstChild);
    clearYearSummaryCardCache();
    return;
  }

  let btn = document.getElementById('btn-year-summary-export');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'btn-year-summary-export';
    btn.className = 'btn btn-primary btn-sm year-summary-export-btn';
    btn.addEventListener('click', onYearSummaryExportClick);
    slot.appendChild(btn);
  }
  btn.hidden = false;
  syncYearSummaryExportButton(summary);
  prepareYearSummaryCardExport(summary).then(() => {
    const api = yearSummaryApi();
    const year = selectedSummaryYear == null ? currentSummaryYear() : selectedSummaryYear;
    const current = api ? api.computeYearSummary(state, year) : summary;
    syncYearSummaryExportButton(current);
  });
}

function renderYearSummaryCard() {
  const card = document.getElementById('year-summary-card');
  if (!card) return;

  const api = yearSummaryApi();
  const yearNow = currentSummaryYear();
  if (selectedSummaryYear == null) selectedSummaryYear = yearNow;

  const years = api
    ? api.getAvailableSummaryYears(state, yearNow)
    : [yearNow];
  if (!years.includes(selectedSummaryYear)) selectedSummaryYear = yearNow;

  const titleEl = document.getElementById('year-summary-title');
  const select = document.getElementById('year-summary-year');
  const emptyEl = document.getElementById('year-summary-empty');
  const bodyEl = document.getElementById('year-summary-body');
  const litersEl = document.getElementById('year-summary-liters');
  const costEl = document.getElementById('year-summary-cost');
  const kmEl = document.getElementById('year-summary-km');
  const kmHintEl = document.getElementById('year-summary-km-hint');
  const fillupsEl = document.getElementById('year-summary-fillups');
  const avgEl = document.getElementById('year-summary-avg-price');
  const gpxEl = document.getElementById('year-summary-gpx');
  const maintEl = document.getElementById('year-summary-maint');

  const year = selectedSummaryYear;
  if (titleEl) {
    titleEl.textContent = typeof t === 'function'
      ? t('yearSummary.title', { year })
      : `Resumen ${year}`;
  }

  if (select) {
    const previous = String(year);
    while (select.firstChild) select.removeChild(select.firstChild);
    years.forEach((y) => {
      const option = document.createElement('option');
      option.value = String(y);
      option.textContent = String(y);
      select.appendChild(option);
    });
    select.value = previous;
  }

  const summary = api
    ? api.computeYearSummary(state, year)
    : { hasData: false, fillups: 0, totalLiters: 0, totalCost: 0, avgPricePerLiter: null, odometerKm: null, gpxKm: 0, gpxRides: 0, maintenanceCost: 0, maintenanceCount: 0 };

  if (!summary.hasData) {
    if (emptyEl) {
      emptyEl.hidden = false;
      emptyEl.textContent = typeof t === 'function'
        ? t('yearSummary.empty', { year })
        : `Aún no hay registros reales en ${year}`;
    }
    if (bodyEl) bodyEl.hidden = true;
    renderYearSummaryExportSlot(summary);
    return;
  }

  if (emptyEl) {
    emptyEl.hidden = true;
    emptyEl.textContent = '';
  }
  if (bodyEl) bodyEl.hidden = false;

  const currency = (state.settings && state.settings.currency) || '$';
  if (litersEl) litersEl.textContent = formatSummaryLiters(summary.totalLiters);
  if (costEl) {
    costEl.textContent = summary.fillups > 0
      ? formatSummaryCost(summary.totalCost, currency)
      : '—';
  }
  if (kmEl) kmEl.textContent = formatSummaryKm(summary.odometerKm);

  const showKmHint = summary.fillups > 0 && summary.odometerKm == null;
  if (kmHintEl) {
    kmHintEl.hidden = !showKmHint;
    kmHintEl.textContent = showKmHint
      ? (typeof t === 'function' ? t('yearSummary.kmHint') : 'Hacen falta al menos dos lecturas de odómetro, o una del año anterior, para calcular km.')
      : '';
  }

  if (fillupsEl) {
    fillupsEl.textContent = summaryCountLabel(
      summary.fillups,
      'yearSummary.fillupsOne',
      'yearSummary.fillups',
      '1 carga',
      '{count} cargas'
    );
  }

  if (avgEl) {
    if (summary.avgPricePerLiter != null) {
      avgEl.hidden = false;
      const price = formatSummaryCost(summary.avgPricePerLiter, currency);
      avgEl.textContent = typeof t === 'function'
        ? t('yearSummary.avgPrice', { price })
        : `${price}/L promedio`;
    } else {
      avgEl.hidden = true;
      avgEl.textContent = '';
    }
  }

  if (gpxEl) {
    if (summary.gpxRides > 0) {
      gpxEl.hidden = false;
      const kmLabel = formatSummaryNumber(summary.gpxKm, 1);
      if (typeof t === 'function') {
        gpxEl.textContent = t(
          summary.gpxRides === 1 ? 'yearSummary.gpxOne' : 'yearSummary.gpx',
          { km: kmLabel, count: summary.gpxRides }
        );
      } else {
        gpxEl.textContent = summary.gpxRides === 1
          ? `GPX ${kmLabel} km · 1 viaje`
          : `GPX ${kmLabel} km · ${summary.gpxRides} viajes`;
      }
    } else {
      gpxEl.hidden = true;
      gpxEl.textContent = '';
    }
  }

  if (maintEl) {
    if (summary.maintenanceCount > 0) {
      maintEl.hidden = false;
      const maintCost = formatSummaryCost(summary.maintenanceCost, currency);
      maintEl.textContent = typeof t === 'function'
        ? t('yearSummary.maint', { cost: maintCost, count: summary.maintenanceCount })
        : `Mantención ${maintCost} · ${summary.maintenanceCount}`;
    } else {
      maintEl.hidden = true;
      maintEl.textContent = '';
    }
  }

  renderYearSummaryExportSlot(summary);
}

// Update Odometer display in the header (mechanical drum look)
function updateHeaderOdometer() {
  const stats = calculateStats();
  const currentOdo = stats.currentOdo;
  const odoStr = String(currentOdo).padStart(6, '0');
  const digits = document.querySelectorAll('#header-odo .odo-digit');
  
  for (let i = 0; i < digits.length; i++) {
    if (odoStr[i]) {
      digits[i].textContent = odoStr[i];
    }
  }
}

function finiteNonNegativeOdometers(logs) {
  return (Array.isArray(logs) ? logs : [])
    .map((log) => Number(log && log.odometer))
    .filter((value) => Number.isFinite(value) && value >= 0);
}

function maxFiniteOdometer(logs, ...floors) {
  const readings = finiteNonNegativeOdometers(logs);
  (floors || []).forEach((floor) => {
    const value = Number(floor);
    if (Number.isFinite(value) && value >= 0) readings.push(value);
  });
  return readings.length > 0 ? Math.max(...readings) : 0;
}

// Calculation Utilities
function calculateStats() {
  // Sort logs chronologically to ensure correct math
  const dateCsv = dateCsvApi();
  if (dateCsv && typeof dateCsv.compareFuelLogsByDateThenOdo === 'function') {
    state.fuelLogs.sort(dateCsv.compareFuelLogsByDateThenOdo);
  } else {
    state.fuelLogs.sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))
      || ((Number(a.odometer) || 0) - (Number(b.odometer) || 0)));
  }
  state.maintLogs.sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))
    || ((Number(a.odometer) || 0) - (Number(b.odometer) || 0)));

  const fuelLogs = realFuelLogs();
  const maintLogs = realMaintLogs();
  const settingsInitialOdo = parseInt(state.settings.initialOdo) || 0;
  const initialOdo = statsBaselineOdo();
  const displayFloorOdo = hasSeedLogs() ? initialOdo : settingsInitialOdo;
  
  let currentOdo = displayFloorOdo;
  let totalDist = 0;
  let totalFuel = 0;
  let totalCost = 0;
  
  if (fuelLogs.length > 0) {
    // Current Odometer is the maximum of real (non-seed) logs
    const maxFuelOdo = maxFiniteOdometer(fuelLogs, initialOdo, displayFloorOdo);
    const maxMaintOdo = maxFiniteOdometer(maintLogs, initialOdo, displayFloorOdo);
    currentOdo = Math.max(maxFuelOdo, maxMaintOdo);
    
    // Total fuel volume and cost
    totalFuel = fuelLogs.reduce((sum, log) => sum + parseFloat(log.liters || 0), 0);
    totalCost = fuelLogs.reduce((sum, log) => sum + parseFloat(log.cost || 0), 0);
    
    const api = dateCsvApi();
    totalDist = api
      ? api.computeTotalDistance(fuelLogs, maintLogs, initialOdo)
      : Math.max(0, (() => {
        const finiteOdos = finiteNonNegativeOdometers(fuelLogs);
        const nonZeroOdos = finiteOdos.filter((o) => o > 0);
        const minFuelOdo = nonZeroOdos.length > 0 ? Math.min(...nonZeroOdos) : initialOdo;
        const maxFuelOdoVal = finiteOdos.length > 0 ? Math.max(...finiteOdos) : initialOdo;
        if (minFuelOdo > initialOdo && initialOdo > 0) return maxFuelOdoVal - initialOdo;
        return maxFuelOdoVal - minFuelOdo;
      })());
  } else if (maintLogs.length > 0) {
    const nonZeroMaintOdos = finiteNonNegativeOdometers(maintLogs).filter((o) => o > 0);
    currentOdo = nonZeroMaintOdos.length > 0 ? Math.max(...nonZeroMaintOdos, initialOdo, displayFloorOdo) : displayFloorOdo;
    const api = dateCsvApi();
    totalDist = api
      ? api.computeTotalDistance(fuelLogs, maintLogs, initialOdo)
      : Math.max(0, currentOdo - initialOdo);
  }
  
  // Calculate individual fuel efficiencies
  let totalEfficiencySum = 0;
  let efficiencyCounts = 0;
  
  for (let i = 0; i < state.fuelLogs.length; i++) {
    const ride = rideForFuelLog(state.fuelLogs[i]);
    const api = dateCsvApi();
    if (api) {
      api.applyGpsEfficiency(state.fuelLogs[i], ride);
    } else if (ride && ride.distanceKm > 0 && state.fuelLogs[i].liters > 0) {
      state.fuelLogs[i].gpsKm = ride.distanceKm;
      state.fuelLogs[i].gpsEfficiency = ride.distanceKm / state.fuelLogs[i].liters;
    } else {
      state.fuelLogs[i].gpsKm = null;
      state.fuelLogs[i].gpsEfficiency = null;
    }
  }

  if (dateCsv && typeof dateCsv.applyFuelLogEfficiencies === 'function') {
    const applied = dateCsv.applyFuelLogEfficiencies(state.fuelLogs, initialOdo);
    totalEfficiencySum = applied.totalEfficiencySum;
    efficiencyCounts = applied.efficiencyCounts;
  } else {
    for (let i = 0; i < state.fuelLogs.length; i++) {
      const currentOdoVal = state.fuelLogs[i].odometer;
      if (isSeedLog(state.fuelLogs[i])) {
        state.fuelLogs[i].efficiency = null;
        continue;
      }
      if (currentOdoVal === 0) {
        state.fuelLogs[i].efficiency = null;
        continue;
      }
      let prevOdo = initialOdo;
      let intermediateLiters = 0;
      for (let j = i - 1; j >= 0; j--) {
        if (isSeedLog(state.fuelLogs[j])) continue;
        if (state.fuelLogs[j].odometer > 0) {
          prevOdo = state.fuelLogs[j].odometer;
          break;
        }
        const extra = parseFloat(state.fuelLogs[j].liters);
        if (Number.isFinite(extra) && extra > 0) intermediateLiters += extra;
      }
      if (prevOdo === 0) {
        state.fuelLogs[i].efficiency = null;
        continue;
      }
      const dist = currentOdoVal - prevOdo;
      const litersUsed = parseFloat(state.fuelLogs[i].liters) + intermediateLiters;
      if (dist > 0 && litersUsed > 0) {
        const eff = dist / litersUsed;
        state.fuelLogs[i].efficiency = eff;
        totalEfficiencySum += eff;
        efficiencyCounts++;
      } else {
        state.fuelLogs[i].efficiency = null;
      }
    }
  }
  
  const avgEfficiency = efficiencyCounts > 0 ? (totalEfficiencySum / efficiencyCounts) : 0;
  const avgConsumption = avgEfficiency > 0 ? (100 / avgEfficiency) : 0; // L/100km
  
  return {
    currentOdo,
    totalDist,
    totalFuel,
    totalCost,
    avgEfficiency, // km/L
    avgConsumption // L/100km
  };
}

// Update Gauge Needle Positions
function updateGauges(avgEff, estimatedRange) {
  // Efficiency Gauge (0 to 25 km/L)
  // Physical gauge angle ranges from -120deg to +120deg (240 degrees span)
  const effNeedle = document.getElementById('needle-eff');
  const cappedEff = Math.min(Math.max(avgEff, 0), 25);
  const effAngle = -120 + (cappedEff / 25) * 240;
  effNeedle.style.transform = `rotate(${effAngle}deg)`;
  
  // Autonomy Range Gauge (0 to 400 km range)
  const fuelNeedle = document.getElementById('needle-fuel');
  const cappedRange = Math.min(Math.max(estimatedRange, 0), 400);
  const rangeAngle = -120 + (cappedRange / 400) * 240;
  fuelNeedle.style.transform = `rotate(${rangeAngle}deg)`;
}

// Maintenance Dashboard Status & Cards List
function updateMaintenanceStatus(currentOdo) {
  const listContainer = document.getElementById('schedules-list');
  listContainer.innerHTML = '';
  
  // For each type in schedules, find the last completed log
  const allSchedules = getAllMaintSchedules();
  Object.keys(allSchedules).forEach(type => {
    const sched = allSchedules[type];
    
    // Find last maint log of this type
    const matches = realMaintLogs().filter(l => l.type === type);
    let lastMaintOdo = statsBaselineOdo();
    let lastMaintDate = 'Nunca registrado';
    
    if (matches.length > 0) {
      // Sort to get newest
      matches.sort((a, b) => b.odometer - a.odometer);
      lastMaintOdo = matches[0].odometer;
      lastMaintDate = dateCsvApi()
        ? dateCsvApi().formatIsoDateUtc(matches[0].date, 'es-ES')
        : new Date(matches[0].date).toLocaleDateString('es-ES', { timeZone: 'UTC' });
    }
    
    const kmSince = Math.max(0, currentOdo - lastMaintOdo);
    const remaining = Math.max(0, sched.interval - kmSince);
    const progressPercent = Math.min(100, (kmSince / sched.interval) * 100);
    
    // Determine status (green, yellow, red) and matching CSS severity classes
    let statusClass = 'green';
    let labelText = 'OK';
    if (progressPercent >= 100) {
      statusClass = 'red';
      labelText = 'VENCIDO';
    } else if (progressPercent >= 80) {
      statusClass = 'yellow';
      labelText = 'PRÓXIMO';
    }
    const barClass = statusClass === 'red' ? 'danger' : (statusClass === 'yellow' ? 'warning' : '');
    
    // Update Dashboard Indicator Lamps
    const lamp = document.getElementById(getLampId(type));
    if (lamp) {
      const lens = lamp.querySelector('.lamp-lens');
      lens.className = `lamp-lens ${statusClass} active`;
    }
    
    // Render Maintenance Card
    const card = document.createElement('div');
    card.className = `maint-schedule-card border-${statusClass}`;
    card.innerHTML = `
      <div class="maint-sched-header">
        <span class="maint-title">${escapeHtml(type)}</span>
        <span class="tag-badge ${statusClass}">${labelText}</span>
      </div>
      <div class="maint-interval">Intervalo: cada ${sched.interval.toLocaleString()} km</div>
      <div class="maint-bar-container">
        <div class="maint-bar${barClass ? ' ' + barClass : ''}" style="width: ${progressPercent}%"></div>
      </div>
      <div class="maint-sched-footer">
        <span>Último: ${lastMaintOdo.toLocaleString()} km (${lastMaintDate})</span>
        <span>Hace: ${kmSince.toLocaleString()} km</span>
      </div>
      <div class="text-muted" style="font-size: 0.75rem; margin-top: 5px;">
        Restante: <strong>${remaining.toLocaleString()} km</strong>
      </div>
    `;
    listContainer.appendChild(card);
  });
}

function getLampId(maintType) {
  switch (maintType) {
    case 'Correas de Distribución': return 'lamp-belts';
    case 'Sincronización Carburadores': return 'lamp-carbs';
    case 'Ajuste de Válvulas': return 'lamp-valves';
    case 'Cambio de Aceite y Filtro': return 'lamp-oil';
    case 'Aceite Transmisión Final': return 'lamp-shaft';
    case 'Platinos y Bujías': return 'lamp-points';
    default: return '';
  }
}

// Render Fuel logs list
function renderFuelLogsTable() {
  const tbody = document.getElementById('tbody-fuel-logs');
  tbody.innerHTML = '';
  
  if (state.fuelLogs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center">${typeof t === 'function' ? t('table.fuel.empty') : 'No hay registros de bencina cargados.'}</td></tr>`;
    const countEl = document.getElementById('fuel-filter-count');
    if (countEl) countEl.textContent = '';
    return;
  }
  
  const dateLocale = typeof getDateLocale === 'function' ? getDateLocale() : 'es-ES';
  const filters = getFuelFilterState();
  
  // Sort reverse chronological
  const displayLogs = [...state.fuelLogs]
    .filter((log) => logMatchesFilter(log, filters))
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  const countEl = document.getElementById('fuel-filter-count');
  if (countEl) {
    countEl.textContent = displayLogs.length === state.fuelLogs.length
      ? `${displayLogs.length} carga(s)`
      : `${displayLogs.length} de ${state.fuelLogs.length} carga(s)`;
  }
  if (!displayLogs.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center">Ninguna carga coincide con el filtro.</td></tr>`;
    return;
  }
  
  displayLogs.forEach(log => {
    const originalIndex = state.fuelLogs.indexOf(log);
    const dateFormatted = log.date
      ? new Date(log.date).toLocaleDateString(dateLocale, { timeZone: 'UTC' })
      : '—';
    const odoNum = Number(log.odometer);
    const litersNum = Number(log.liters);
    const costNum = Number(log.cost);
    const efficiencyDisplay = log.efficiency 
      ? `<strong>${log.efficiency.toFixed(2)}</strong> km/L<br><span class="text-muted">${(100/log.efficiency).toFixed(2)} L/100km</span>`
      : `<span class="text-muted">${typeof t === 'function' ? t('table.fuel.initialLoad') : 'N/A (Carga inicial)'}</span>`;
    const gpsNote = (log.gpsKm && log.gpsEfficiency)
      ? `<br><span class="gps-fuel-note" title="Kilómetros del GPX Beeline"><i class="fa-solid fa-route"></i> GPS ${log.gpsKm.toFixed(1)} km · ${log.gpsEfficiency.toFixed(2)} km/L</span>`
      : '';
      
    const hasPhoto = logHasPhoto(log)
      ? `<button class="ticket-attachment-btn" onclick="viewPhoto(${originalIndex})"><i class="fa-solid fa-receipt"></i> ${typeof t === 'function' ? t('table.fuel.viewReceipt') : 'Ver boleta'}</button>`
      : '<span class="text-muted">-</span>';
    
    const tr = document.createElement('tr');
    const currency = escapeHtml(state.settings.currency);
    const typeClass = cssToken(log.type);
    tr.innerHTML = `
      <td>${dateFormatted}</td>
      <td><strong>${Number.isFinite(odoNum) ? odoNum.toLocaleString() : '—'} km</strong></td>
      <td>${Number.isFinite(litersNum) ? litersNum.toFixed(2) : '—'} L</td>
      <td>${currency}${Number.isFinite(costNum) ? costNum.toLocaleString() : '—'}</td>
      <td>${efficiencyDisplay}${gpsNote}</td>
      <td>${hasPhoto}</td>
      <td><span class="tag-badge ${typeClass}">${escapeHtml(log.type)}</span>${log.station ? '<br><small class="text-muted">' + escapeHtml(log.station) + '</small>' : ''}${log.notes ? '<p class="text-muted" style="font-size: 0.75rem; margin-top:2px;">' + escapeHtml(log.notes) + '</p>' : ''}</td>
      <td>
        <button class="btn-icon" onclick="editFuelLog(${originalIndex})" title="${typeof t === 'function' ? t('common.edit') : 'Editar'}"><i class="fa-solid fa-pen-to-square"></i></button>
        <button class="btn-icon btn-icon-danger" onclick="deleteFuelLog(${originalIndex})" title="${typeof t === 'function' ? t('common.delete') : 'Eliminar'}"><i class="fa-solid fa-trash-can"></i></button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// Render Maintenance Logs Table
function renderMaintLogsTable() {
  const tbody = document.getElementById('tbody-maint-logs');
  tbody.innerHTML = '';
  
  if (state.maintLogs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center">${typeof t === 'function' ? t('table.maint.empty') : 'No hay mantenimientos registrados.'}</td></tr>`;
    const countEl = document.getElementById('maint-filter-count');
    if (countEl) countEl.textContent = '';
    return;
  }
  
  const dateLocale = typeof getDateLocale === 'function' ? getDateLocale() : 'es-ES';
  const filters = getMaintFilterState();
  
  // Sort reverse chronological
  const displayMaint = [...state.maintLogs]
    .filter((log) => logMatchesFilter(log, filters))
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  const countEl = document.getElementById('maint-filter-count');
  if (countEl) {
    countEl.textContent = displayMaint.length === state.maintLogs.length
      ? `${displayMaint.length} servicio(s)`
      : `${displayMaint.length} de ${state.maintLogs.length} servicio(s)`;
  }
  if (!displayMaint.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center">Ningún servicio coincide con el filtro.</td></tr>`;
    return;
  }
  
  displayMaint.forEach(log => {
    const originalIndex = state.maintLogs.indexOf(log);
    const dateFormatted = new Date(log.date).toLocaleDateString(dateLocale, { timeZone: 'UTC' });
    const costDisplay = log.cost ? `${escapeHtml(state.settings.currency)}${parseInt(log.cost).toLocaleString()}` : '<span class="text-muted">-</span>';
    const hasPhoto = logHasPhoto(log)
      ? `<button class="ticket-attachment-btn" onclick="viewMaintPhoto(${originalIndex})"><i class="fa-solid fa-receipt"></i> ${typeof t === 'function' ? t('table.maint.viewNote') : 'Ver nota'}</button>`
      : '<span class="text-muted">-</span>';
    
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${dateFormatted}</td>
      <td><strong>${escapeHtml(log.type)}</strong></td>
      <td><strong>${log.odometer.toLocaleString()} km</strong></td>
      <td>${costDisplay}</td>
      <td><p style="margin: 0; max-width: 250px; font-size: 0.85rem;">${escapeHtml(log.notes || '-')}</p></td>
      <td>${hasPhoto}</td>
      <td>
        <button class="btn-icon" onclick="editMaintLog(${originalIndex})" title="${typeof t === 'function' ? t('common.edit') : 'Editar'}"><i class="fa-solid fa-pen-to-square"></i></button>
        <button class="btn-icon btn-icon-danger" onclick="deleteMaintLog(${originalIndex})" title="${typeof t === 'function' ? t('common.delete') : 'Eliminar'}"><i class="fa-solid fa-trash-can"></i></button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

const CHART_OFFLINE_MESSAGE = 'Gráfico no disponible sin conexión. El resto del tablero sigue funcionando.';
const OCR_OFFLINE_MESSAGE = 'OCR no disponible sin conexión; puedes ingresar los datos manualmente';

function isChartAvailable() {
  return typeof Chart !== 'undefined' && Chart !== null;
}

function isTesseractAvailable() {
  return typeof Tesseract !== 'undefined' && Tesseract !== null && typeof Tesseract.recognize === 'function';
}

function notifyOcrUnavailable() {
  notifyUser(OCR_OFFLINE_MESSAGE, 'error');
}

function showChartOfflinePlaceholder(canvasOrId) {
  const canvas = typeof canvasOrId === 'string'
    ? document.getElementById(canvasOrId)
    : canvasOrId;
  if (!canvas) return;
  const wrap = (canvas.closest && canvas.closest('.chart-wrapper')) || canvas.parentElement;
  if (!wrap) return;
  canvas.hidden = true;
  let note = wrap.querySelector('.chart-offline-placeholder');
  if (!note) {
    note = document.createElement('p');
    note.className = 'chart-offline-placeholder text-muted';
    wrap.appendChild(note);
  }
  note.hidden = false;
  note.textContent = CHART_OFFLINE_MESSAGE;
}

function clearChartOfflinePlaceholder(canvasOrId) {
  const canvas = typeof canvasOrId === 'string'
    ? document.getElementById(canvasOrId)
    : canvasOrId;
  if (!canvas) return;
  canvas.hidden = false;
  const wrap = (canvas.closest && canvas.closest('.chart-wrapper')) || canvas.parentElement;
  if (!wrap) return;
  const note = wrap.querySelector('.chart-offline-placeholder');
  if (note) note.hidden = true;
}

// Chart.js Graph Rendering
let fuelChart = null;
function renderFuelChart() {
  const canvas = document.getElementById('fuelChart');
  if (!canvas) return;
  if (!isChartAvailable()) {
    showChartOfflinePlaceholder(canvas);
    return;
  }
  clearChartOfflinePlaceholder(canvas);
  const ctx = canvas.getContext('2d');
  
  // Clean logs with valid efficiency numbers, sorted chronologically
  const chartData = realFuelLogs()
    .filter(l => l.efficiency !== null && l.efficiency !== undefined)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
    
  if (fuelChart) {
    fuelChart.destroy();
    fuelChart = null;
  }
  
  if (chartData.length === 0) {
    return;
  }
  
  const labels = chartData.map(log => new Date(log.date).toLocaleDateString('es-ES', { timeZone: 'UTC', month: 'short', day: 'numeric' }));
  const efficiencies = chartData.map(log => parseFloat(log.efficiency.toFixed(2)));
  
  fuelChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Consumo (km/L)',
        data: efficiencies,
        borderColor: '#ffb300',
        backgroundColor: 'rgba(255, 179, 0, 0.1)',
        borderWidth: 3,
        pointBackgroundColor: '#fff',
        pointBorderColor: '#ffb300',
        pointRadius: 5,
        pointHoverRadius: 7,
        tension: 0.3,
        fill: true
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          grid: { color: '#23272a' },
          ticks: { color: '#8899a6', font: { family: 'Montserrat' } },
          title: { display: true, text: 'Kilómetros por Litro (km/L)', color: '#8899a6' }
        },
        x: {
          grid: { color: 'transparent' },
          ticks: { color: '#8899a6', font: { family: 'Montserrat' } }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#14171a',
          titleColor: '#fff',
          bodyColor: '#ffb300',
          borderColor: '#23272a',
          borderWidth: 1,
          displayColors: false,
          callbacks: {
            label: function(context) {
              const kmL = context.parsed.y;
              const l100 = (100 / kmL).toFixed(2);
              return [`Rendimiento: ${kmL} km/L`, `Consumo: ${l100} L/100km`];
            }
          }
        }
      }
    }
  });
}

let costChart = null;
let histChart = null;
let serviceGapChart = null;

function chartDarkOptions(yTitle) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      y: {
        grid: { color: '#23272a' },
        ticks: { color: '#8899a6', font: { family: 'Montserrat' } },
        title: yTitle ? { display: true, text: yTitle, color: '#8899a6' } : undefined
      },
      x: {
        grid: { color: 'transparent' },
        ticks: { color: '#8899a6', font: { family: 'Montserrat', size: 10 } }
      }
    },
    plugins: { legend: { display: false } }
  };
}

function renderExtraCharts() {
  const extraIds = ['costChart', 'histChart', 'serviceGapChart'];
  if (!isChartAvailable()) {
    extraIds.forEach((id) => showChartOfflinePlaceholder(id));
    return;
  }
  extraIds.forEach((id) => clearChartOfflinePlaceholder(id));
  const sortedFuel = [...realFuelLogs()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const loc = typeof getDateLocale === 'function' ? getDateLocale() : 'es-ES';
  const labels = sortedFuel.map((l) => new Date(l.date).toLocaleDateString(loc, { timeZone: 'UTC', month: 'short', day: 'numeric' }));
  let running = 0;
  const cumulative = sortedFuel.map((l) => {
    running += parseInt(l.cost, 10) || 0;
    return running;
  });
  const costCtx = document.getElementById('costChart');
  if (costCtx) {
    if (costChart) costChart.destroy();
    if (sortedFuel.length) {
      costChart = new Chart(costCtx, {
        type: 'line',
        data: {
          labels,
          datasets: [{
            data: cumulative,
            borderColor: '#17bf63',
            backgroundColor: 'rgba(23, 191, 99, 0.12)',
            fill: true,
            tension: 0.3,
            pointRadius: 3
          }]
        },
        options: chartDarkOptions((state.settings.currency || '$') + ' acumulado')
      });
    }
  }

  const l100 = realFuelLogs()
    .filter((l) => l.efficiency && l.efficiency > 0)
    .map((l) => 100 / l.efficiency);
  const bins = [
    { label: '≤6', min: 0, max: 6 },
    { label: '6–8', min: 6, max: 8 },
    { label: '8–10', min: 8, max: 10 },
    { label: '10–12', min: 10, max: 12 },
    { label: '>12', min: 12, max: 999 }
  ];
  const histCounts = bins.map((b) => l100.filter((v) => v > b.min && v <= b.max).length);
  const histCtx = document.getElementById('histChart');
  if (histCtx) {
    if (histChart) histChart.destroy();
    histChart = new Chart(histCtx, {
      type: 'bar',
      data: {
        labels: bins.map((b) => b.label),
        datasets: [{
          data: histCounts,
          backgroundColor: 'rgba(255, 179, 0, 0.55)',
          borderColor: '#ffb300',
          borderWidth: 1
        }]
      },
      options: chartDarkOptions('Cargas')
    });
  }

  const gaps = [];
  const byType = {};
  [...realMaintLogs()].sort((a, b) => a.odometer - b.odometer).forEach((log) => {
    if (!log.odometer) return;
    const prev = byType[log.type];
    if (prev && log.odometer > prev) {
      gaps.push({
        label: `${log.type.split(' ')[0]} ${new Date(log.date).toLocaleDateString(loc, { timeZone: 'UTC', month: 'short' })}`,
        km: log.odometer - prev
      });
    }
    byType[log.type] = log.odometer;
  });
  const recent = gaps.slice(-10);
  const gapCtx = document.getElementById('serviceGapChart');
  if (gapCtx) {
    if (serviceGapChart) serviceGapChart.destroy();
    serviceGapChart = new Chart(gapCtx, {
      type: 'bar',
      data: {
        labels: recent.length ? recent.map((g) => g.label) : ['—'],
        datasets: [{
          data: recent.length ? recent.map((g) => g.km) : [0],
          backgroundColor: 'rgba(29, 161, 242, 0.5)',
          borderColor: '#1da1f2',
          borderWidth: 1
        }]
      },
      options: chartDarkOptions('km entre servicios')
    });
  }
}

function resetFuelLogForm() {
  const form = document.getElementById('form-fuel-log');
  if (form) form.reset();
  const indexEl = document.getElementById('fuel-log-index');
  if (indexEl) indexEl.value = '-1';
  const imageEl = document.getElementById('fuel-image-data');
  if (imageEl) imageEl.value = '';
  const photoEl = document.getElementById('fuel-photo-id');
  if (photoEl) photoEl.value = '';
  const notesEl = document.getElementById('fuel-notes');
  if (notesEl) notesEl.value = '';
  const preview = document.getElementById('ocr-preview-container');
  if (preview) preview.style.display = 'none';
  const previewImg = document.getElementById('ocr-preview-img');
  if (previewImg) previewImg.src = '';
  const ocrAlert = document.getElementById('ocr-results-alert');
  if (ocrAlert) ocrAlert.style.display = 'none';
  const ocrInput = document.getElementById('ocr-file-input');
  if (ocrInput) ocrInput.value = '';
}

function closeFuelModal() {
  const fuelModal = document.getElementById('modal-fuel');
  if (fuelModal) fuelModal.classList.remove('open');
  resetFuelLogForm();
}

function resetMaintLogForm() {
  const form = document.getElementById('form-maint-log');
  if (form) form.reset();
  const indexEl = document.getElementById('maint-log-index');
  if (indexEl) indexEl.value = '-1';
  const imageEl = document.getElementById('maint-image-data');
  if (imageEl) imageEl.value = '';
  const photoEl = document.getElementById('maint-photo-id');
  if (photoEl) photoEl.value = '';
  const preview = document.getElementById('ocr-maint-preview-container');
  if (preview) preview.style.display = 'none';
  const previewImg = document.getElementById('ocr-maint-preview-img');
  if (previewImg) previewImg.src = '';
  const ocrAlert = document.getElementById('ocr-maint-results-alert');
  if (ocrAlert) ocrAlert.style.display = 'none';
  const ocrInput = document.getElementById('ocr-maint-file-input');
  if (ocrInput) ocrInput.value = '';
}

function closeMaintModal() {
  const maintModal = document.getElementById('modal-maint');
  if (maintModal) maintModal.classList.remove('open');
  resetMaintLogForm();
}

function normalizeCurrencySymbol(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '$';
  return raw.slice(0, 3);
}

// Modal handling & forms submission listeners
function initFormListeners() {
  // Fuel Modal open buttons
  const openFuelBtns = [document.getElementById('btn-open-fuel-modal'), document.getElementById('btn-open-fuel-modal-2')];
  const fuelModal = document.getElementById('modal-fuel');
  
  openFuelBtns.forEach(btn => {
    if (btn) {
      btn.addEventListener('click', () => {
        resetFuelLogForm();
        document.getElementById('fuel-date').value = todayIsoDate();
        populateFuelRideSelect('', '');
        fuelModal.classList.add('open');
      });
    }
  });
  
  // Close Fuel Modal
  document.getElementById('close-fuel-modal').addEventListener('click', () => {
    closeFuelModal();
  });
  document.getElementById('btn-cancel-fuel').addEventListener('click', () => {
    closeFuelModal();
  });
  
  // Save Fuel Log Form
  document.getElementById('form-fuel-log').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const index = parseInt(document.getElementById('fuel-log-index').value);
    const date = document.getElementById('fuel-date').value;
    const odometer = parseInt(document.getElementById('fuel-odo').value);
    const liters = parseFloat(document.getElementById('fuel-liters').value);
    const cost = parseInt(document.getElementById('fuel-cost').value);
    const type = document.getElementById('fuel-type').value;
    const station = document.getElementById('fuel-station').value;
    const notesEl = document.getElementById('fuel-notes');
    const notes = notesEl ? String(notesEl.value || '').trim() : '';
    const imageData = document.getElementById('fuel-image-data').value;
    const existingPhotoId = document.getElementById('fuel-photo-id').value;
    const rideId = document.getElementById('fuel-ride-id') ? document.getElementById('fuel-ride-id').value : '';
    
    const previous = index === -1 ? null : state.fuelLogs[index];
    const validation = validateFuelLogForm({
      date,
      odometer,
      liters,
      cost,
      logId: previous ? previous.id : null
    });
    if (validation.errors.length) {
      showValidationErrors(validation.errors);
      return;
    }
    if (!confirmIfWarnings(validation.warnings)) return;
    
    const logData = {
      id: (previous && previous.id) || createLogId(),
      date,
      odometer,
      liters,
      cost,
      type,
      station,
      notes,
      photoId: existingPhotoId || (previous && previous.photoId) || '',
      image: ''
    };
    
    if (isDataUrl(imageData)) {
      await attachPhotoToLog(logData, imageData);
    }
    
    if (index === -1) {
      state.fuelLogs.push(logData);
    } else {
      const honest = honestDataApi();
      state.fuelLogs[index] = honest && typeof honest.applyUserLogEdit === 'function'
        ? honest.applyUserLogEdit(previous, logData)
        : { ...previous, ...logData, ...(previous && previous.isSeed === true ? { isSeed: false } : {}) };
    }

    unlinkRidesFromFuel(logData.id);
    if (rideId) {
      const ride = (state.rides || []).find((r) => r.id === rideId);
      if (ride) ride.fuelLogId = logData.id;
    }
    
    saveData();
    updateUI();
    closeFuelModal();
  });
  
  // Maintenance Modal open buttons
  const openMaintBtns = [document.getElementById('btn-open-maint-modal'), document.getElementById('btn-open-maint-modal-2')];
  const maintModal = document.getElementById('modal-maint');
  
  openMaintBtns.forEach(btn => {
    if (btn) {
      btn.addEventListener('click', () => {
        resetMaintLogForm();
        document.getElementById('maint-date').value = todayIsoDate();
        populateMaintTypeSelect('Cambio de Aceite y Filtro');
        maintModal.classList.add('open');
      });
    }
  });
  
  // Close Maintenance Modal
  document.getElementById('close-maint-modal').addEventListener('click', () => {
    closeMaintModal();
  });
  document.getElementById('btn-cancel-maint').addEventListener('click', () => {
    closeMaintModal();
  });
  
  // Save Maintenance Log Form
  document.getElementById('form-maint-log').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const index = parseInt(document.getElementById('maint-log-index').value);
    const type = document.getElementById('maint-type').value;
    const date = document.getElementById('maint-date').value;
    const odometer = parseInt(document.getElementById('maint-odo').value);
    const cost = document.getElementById('maint-cost').value ? parseInt(document.getElementById('maint-cost').value) : null;
    const notes = document.getElementById('maint-notes').value;
    const imageData = document.getElementById('maint-image-data').value;
    const existingPhotoId = document.getElementById('maint-photo-id').value;
    
    const previous = index === -1 ? null : state.maintLogs[index];
    const validation = validateMaintLogForm({
      date,
      odometer,
      cost,
      logId: previous ? previous.id : null
    });
    if (validation.errors.length) {
      showValidationErrors(validation.errors);
      return;
    }
    if (!confirmIfWarnings(validation.warnings)) return;
    
    const maintData = {
      id: (previous && previous.id) || createLogId(),
      type,
      date,
      odometer,
      cost,
      notes,
      photoId: existingPhotoId || (previous && previous.photoId) || '',
      image: ''
    };
    
    if (isDataUrl(imageData)) {
      await attachPhotoToLog(maintData, imageData);
    }
    
    if (index === -1) {
      state.maintLogs.push(maintData);
    } else {
      const honest = honestDataApi();
      state.maintLogs[index] = honest && typeof honest.applyUserLogEdit === 'function'
        ? honest.applyUserLogEdit(previous, maintData)
        : { ...previous, ...maintData, ...(previous && previous.isSeed === true ? { isSeed: false } : {}) };
    }
    
    saveData();
    updateUI();
    closeMaintModal();
  });
  
  // Image Viewer Close
  const viewerModal = document.getElementById('modal-viewer');
  document.getElementById('close-viewer-modal').addEventListener('click', () => {
    viewerModal.classList.remove('open');
  });
  
  // Settings Form submit
  document.getElementById('form-bike-settings').addEventListener('submit', (e) => {
    e.preventDefault();
    
    state.settings.modelYear = document.getElementById('settings-model-year').value;
    const bikeNameInput = document.getElementById('settings-bike-name');
    state.settings.bikeName = bikeNameInput ? String(bikeNameInput.value || '').trim() : (state.settings.bikeName || '');
    state.settings.initialOdo = parseInt(document.getElementById('settings-initial-odo').value) || 0;
    state.settings.currency = normalizeCurrencySymbol(document.getElementById('settings-currency').value);
    const langEl = document.getElementById('settings-language');
    if (langEl) state.settings.lang = langEl.value === 'en' ? 'en' : 'es';
    
    saveData();
    if (typeof applyI18n === 'function') applyI18n();
    updateUI();
    notifyUser(typeof t === 'function' ? t('settings.saved') : 'Configuración de la moto guardada con éxito.', 'success');
  });
  
  // Export/Import JSON data
  document.getElementById('btn-export-data').addEventListener('click', () => {
    downloadBackupFile();
  });
  const reportBtn = document.getElementById('btn-export-report');
  if (reportBtn) {
    reportBtn.addEventListener('click', () => {
      if (typeof exportHtmlReport === 'function') exportHtmlReport();
    });
  }
  
  document.getElementById('input-import-data').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const fileReader = new FileReader();
    fileReader.onload = async function(event) {
      try {
        const importedState = JSON.parse(event.target.result);
        const ok = await importBackupPayload(importedState);
        if (ok) {
          localStorageCorruption = null;
          hideStorageCorruptionNotice();
          updateUI();
          alert('¡Datos respaldados cargados correctamente!');
        } else {
          notifyUser(
            typeof t === 'function' ? t('backup.invalidPayload') : 'El formato del archivo JSON no coincide con el esquema requerido. El historial actual no se modificó.',
            'error'
          );
        }
      } catch (err) {
        alert('Error al leer el archivo JSON: ' + err.message);
      }
      e.target.value = '';
    };
    fileReader.readAsText(file);
  });

  // Download CSV template
  document.getElementById('btn-download-csv-template').addEventListener('click', () => {
    const csvContent = (dateCsvApi() && dateCsvApi().BUILTIN_CSV_TEMPLATE) ||
                       ("Fecha;Kilometraje;Litros;Costo;Tipo;Notas\n" +
                       "2026-05-15;45150;15.2;16500;Turismo;Carga inicial\n" +
                       "2026-05-28;45360;14.8;16100;Ciudad;Ruta urbana\n" +
                       "2026-06-10;45610;16.5;18000;Autopista;Viaje a Vina");
    const dataUri = 'data:text/csv;charset=utf-8,\uFEFF' + encodeURIComponent(csvContent); // BOM for Excel compatibility
    
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', 'goldwing_gas_plantilla.csv');
    linkElement.click();
  });

  // Import CSV data
  document.getElementById('input-import-csv').addEventListener('change', (e) => {
    const fileReader = new FileReader();
    fileReader.onload = function(event) {
      const text = event.target.result;
      parseAndImportCSV(text);
    };
    if (e.target.files[0]) {
      fileReader.readAsText(e.target.files[0], 'UTF-8');
    }
  });

  const bindGpxInput = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length) {
        importGpxFiles(e.target.files);
        e.target.value = '';
      }
    });
  };
  bindGpxInput('input-import-gpx');
  bindGpxInput('input-import-gpx-fuel');
  
  // Clear/Reset Data
  document.getElementById('btn-reset-data').addEventListener('click', async () => {
    if (confirm('¿Estás seguro de que deseas borrar por completo todo el historial? Esta acción vaciará la base de datos para que puedas importar tus propios datos.')) {
      state.fuelLogs = [];
      state.maintLogs = [];
      state.rides = [];
      state.shelterChecks = { airFilter: '', fuses: '', radiator: '' };
      state.settings.initialOdo = 0;
      state.settings.lastBackupAt = '';
      
      await clearAllPhotos();
      saveData();
      updateUI();
      alert('Se han borrado todos los registros. La base de datos está vacía y lista para importar tu planilla.');
    }
  });
}

// Global actions triggers (via window for inline HTML onclick attributes)
window.editFuelLog = async function(index) {
  const log = state.fuelLogs[index];
  
  document.getElementById('fuel-log-index').value = index;
  document.getElementById('fuel-date').value = log.date;
  document.getElementById('fuel-odo').value = log.odometer;
  document.getElementById('fuel-liters').value = log.liters;
  document.getElementById('fuel-cost').value = log.cost;
  document.getElementById('fuel-type').value = log.type;
  document.getElementById('fuel-station').value = log.station || '';
  const fuelNotesEl = document.getElementById('fuel-notes');
  if (fuelNotesEl) fuelNotesEl.value = log.notes || '';
  document.getElementById('fuel-image-data').value = '';
  document.getElementById('fuel-photo-id').value = log.photoId || '';
  const linkedRide = rideForFuelLog(log);
  populateFuelRideSelect(log.id, linkedRide ? linkedRide.id : '');
  
  // Pre-fill image view if edit contains ticket image
  const previewContainer = document.getElementById('ocr-preview-container');
  const previewImg = document.getElementById('ocr-preview-img');
  const photoSrc = await resolveLogPhoto(log);
  
  if (photoSrc) {
    previewContainer.style.display = 'block';
    previewImg.src = photoSrc;
    document.getElementById('scan-status').style.display = 'none';
    document.getElementById('scanner-laser').style.display = 'none';
  } else {
    previewContainer.style.display = 'none';
    previewImg.src = '';
  }
  
  document.getElementById('ocr-results-alert').style.display = 'none';
  document.getElementById('modal-fuel').classList.add('open');
};

window.deleteFuelLog = async function(index) {
  if (confirm('¿Eliminar este registro de bencina?')) {
    const log = state.fuelLogs[index];
    if (log && log.photoId) await deletePhoto(log.photoId);
    if (log && log.id) unlinkRidesFromFuel(log.id);
    state.fuelLogs.splice(index, 1);
    saveData();
    updateUI();
  }
};

window.editMaintLog = async function(index) {
  const log = state.maintLogs[index];
  
  document.getElementById('maint-log-index').value = index;
  populateMaintTypeSelect(log.type);
  document.getElementById('maint-date').value = log.date;
  document.getElementById('maint-odo').value = log.odometer;
  document.getElementById('maint-cost').value = log.cost || '';
  document.getElementById('maint-notes').value = log.notes || '';
  document.getElementById('maint-image-data').value = '';
  document.getElementById('maint-photo-id').value = log.photoId || '';
  
  const previewContainer = document.getElementById('ocr-maint-preview-container');
  const previewImg = document.getElementById('ocr-maint-preview-img');
  const photoSrc = await resolveLogPhoto(log);
  
  if (photoSrc) {
    previewContainer.style.display = 'block';
    previewImg.src = photoSrc;
    document.getElementById('scanner-maint-status').style.display = 'none';
    document.getElementById('scanner-maint-laser').style.display = 'none';
  } else {
    previewContainer.style.display = 'none';
    previewImg.src = '';
  }
  
  document.getElementById('ocr-maint-results-alert').style.display = 'none';
  document.getElementById('modal-maint').classList.add('open');
};

window.deleteMaintLog = async function(index) {
  if (confirm('¿Eliminar este registro de mantenimiento?')) {
    const log = state.maintLogs[index];
    if (log && log.photoId) await deletePhoto(log.photoId);
    state.maintLogs.splice(index, 1);
    saveData();
    updateUI();
  }
};

window.viewPhoto = async function(index) {
  const log = state.fuelLogs[index];
  const src = await resolveLogPhoto(log);
  if (src) {
    const viewerModal = document.getElementById('modal-viewer');
    const viewerImg = document.getElementById('viewer-img');
    viewerImg.src = src;
    viewerModal.classList.add('open');
  }
};

window.viewMaintPhoto = async function(index) {
  const log = state.maintLogs[index];
  const src = await resolveLogPhoto(log);
  if (src) {
    const viewerModal = document.getElementById('modal-viewer');
    const viewerImg = document.getElementById('viewer-img');
    viewerImg.src = src;
    viewerModal.classList.add('open');
  }
};

// ==========================================
// TESSERACT OCR SCANNING INTEGRATION
// ==========================================
function initOcrEngine() {
  // Fuel OCR
  const dropzone = document.getElementById('ocr-dropzone');
  const fileInput = document.getElementById('ocr-file-input');
  
  if (fileInput) {
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleOcrImage(e.target.files[0]);
      }
    });
  }
  
  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.style.borderColor = 'var(--accent-gold)';
    });
    
    dropzone.addEventListener('dragleave', () => {
      dropzone.style.borderColor = '#3a3f44';
    });
    
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.style.borderColor = '#3a3f44';
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleOcrImage(e.dataTransfer.files[0]);
      }
    });
  }

  // Maintenance OCR
  const maintDropzone = document.getElementById('ocr-maint-dropzone');
  const maintFileInput = document.getElementById('ocr-maint-file-input');
  
  if (maintFileInput) {
    maintFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleMaintOcrImage(e.target.files[0]);
      }
    });
  }
  
  if (maintDropzone) {
    maintDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      maintDropzone.style.borderColor = 'var(--accent-gold)';
    });
    
    maintDropzone.addEventListener('dragleave', () => {
      maintDropzone.style.borderColor = '#3a3f44';
    });
    
    maintDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      maintDropzone.style.borderColor = '#3a3f44';
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleMaintOcrImage(e.dataTransfer.files[0]);
      }
    });
  }
}

// Pin Tesseract worker/core/lang to the same 5.1.1 artifacts as index.html (not @5 floating tags).
const TESSERACT_CDN_OPTIONS = {
  workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
  corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
  langPath: 'https://tessdata.projectnaptha.com/4.0.0'
};

function tesseractRecognizeOptions(logger) {
  return Object.assign({}, TESSERACT_CDN_OPTIONS, logger ? { logger } : {});
}

async function ocrReadyImage(dataUrl) {
  if (typeof preprocessReceiptImage !== 'function') return dataUrl;
  try {
    const processed = await preprocessReceiptImage(dataUrl);
    return processed || dataUrl;
  } catch (err) {
    console.warn('OCR preprocess fallback', err);
    return dataUrl;
  }
}

function highestKnownOdometer() {
  const fuels = realFuelLogs();
  const maints = realMaintLogs();
  const readings = [...fuels, ...maints]
    .map((l) => Number(l.odometer) || 0)
    .filter((n) => n > 0);
  if (readings.length > 0) return Math.max(...readings);
  return statsBaselineOdo();
}

function parseHonestOcrDate(normalizedText) {
  if (typeof extractOcrDate === 'function') return extractOcrDate(normalizedText) || '';
  const api = dateCsvApi();
  const dateMatch = String(normalizedText || '').match(/\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})\b/);
  if (!dateMatch || !api || typeof api.toIsoCalendarDate !== 'function') return '';
  let year = dateMatch[3];
  if (year.length === 2) year = '20' + year;
  return api.toIsoCalendarDate(year, dateMatch[2], dateMatch[1]) || '';
}

function parseHonestOcrOdometer(normalizedText, nearbyWindow) {
  if (typeof extractOcrOdometer === 'function') {
    return extractOcrOdometer(normalizedText, highestKnownOdometer(), nearbyWindow);
  }
  return null;
}

function resetOcrScanUi(kind) {
  const isMaint = kind === 'maint';
  const laser = document.getElementById(isMaint ? 'scanner-maint-laser' : 'scanner-laser');
  const statusOverlay = document.getElementById(isMaint ? 'scanner-maint-status' : 'scan-status');
  if (laser) laser.style.display = 'none';
  if (statusOverlay) statusOverlay.style.display = 'none';
}

// Convert uploaded file to base64 & run Tesseract.js OCR engine
function handleOcrImage(file) {
  const reader = new FileReader();
  reader.onload = async function(e) {
    const originalData = e.target.result;
    const previewContainer = document.getElementById('ocr-preview-container');
    const previewImg = document.getElementById('ocr-preview-img');
    const laser = document.getElementById('scanner-laser');
    const statusOverlay = document.getElementById('scan-status');
    const alertResult = document.getElementById('ocr-results-alert');

    document.getElementById('fuel-image-data').value = originalData;
    if (previewContainer) previewContainer.style.display = 'block';
    if (previewImg) previewImg.src = originalData;

    if (!isTesseractAvailable()) {
      resetOcrScanUi('fuel');
      if (alertResult) {
        alertResult.style.display = 'flex';
        const alertText = document.getElementById('ocr-alert-text');
        if (alertText) alertText.textContent = OCR_OFFLINE_MESSAGE;
      }
      notifyOcrUnavailable();
      return;
    }

    const base64Data = typeof preprocessReceiptImage === 'function'
      ? await preprocessReceiptImage(originalData)
      : originalData;
    
    // Render UI loading/scanning animations
    if (laser) laser.style.display = 'block';
    if (statusOverlay) {
      statusOverlay.style.display = 'flex';
      statusOverlay.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Cargando Tesseract OCR...`;
    }
    if (alertResult) alertResult.style.display = 'none';
    
    // Call Tesseract.js
    Tesseract.recognize(
      base64Data,
      'spa', // Spanish model
      tesseractRecognizeOptions((m) => {
        if (m.status === 'recognizing') {
          statusOverlay.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Leyendo boleta: ${Math.round(m.progress * 100)}%`;
        }
      })
    ).then(({ data: { text } }) => {
      // Hide scanner overlays
      laser.style.display = 'none';
      statusOverlay.style.display = 'none';
      
      // Parse text details
      parseOcrResults(text);
      
    }).catch(err => {
      console.error("Tesseract Engine OCR error: ", err);
      resetOcrScanUi('fuel');
      notifyUser("Hubo un error procesando la imagen con OCR: " + err.message + ". Puedes rellenar los datos manualmente.", 'error');
    });
  };
  
  reader.readAsDataURL(file);
}

// Extract Date, Liters, and Odometer using Regex from raw OCR text
function parseOcrResults(text) {
  console.log("--- OCR TEXT DETECTED ---");
  console.log(text);
  console.log("-------------------------");
  
  const alertResult = document.getElementById('ocr-results-alert');
  const alertText = document.getElementById('ocr-alert-text');
  
  // Clean text: normalize spacing, dots, commas, convert uppercase
  const normalizedText = text.toUpperCase().replace(/\s+/g, ' ');
  
  let detectedDate = '';
  let detectedLiters = 0;
  let detectedOdo = 0;
  let detectedPrice = 0;
  
  // 1. EXTRACT DATE — only real calendar days
  detectedDate = parseHonestOcrDate(normalizedText);
  
  // 2. EXTRACT LITERS
  if (typeof extractOcrLiters === 'function') {
    detectedLiters = extractOcrLiters(normalizedText);
  } else {
    const litersRegex = /(\d+[\.,]\d{1,3})\s*(?:L|LTS|LIT|LITROS|LTR|VOLUMEN)\b/g;
    let literMatches = [...normalizedText.matchAll(litersRegex)];
    if (literMatches.length > 0) {
      const possibleLiters = parseFloat(literMatches[0][1].replace(',', '.'));
      if (possibleLiters >= 1 && possibleLiters <= 25) detectedLiters = possibleLiters;
    }
  }
  
  // 3. EXTRACT ODOMETER — labeled km/odo or a reading near the last known value
  detectedOdo = parseHonestOcrOdometer(normalizedText, 2000);
  
  // 4. EXTRACT PRICE
  if (typeof extractOcrPrice === 'function') {
    detectedPrice = extractOcrPrice(normalizedText);
  }
  if (!detectedPrice) {
    const priceRegex = /(?:TOTAL|PAGO|NETO|\$|PESOS|MONTO|CLP)\s*[:\.]?\s*(\d{3,6})\b/;
    const priceMatch = normalizedText.match(priceRegex);
    if (priceMatch) detectedPrice = parseInt(priceMatch[1], 10);
  }
  
  // Populate Form Fields if values detected
  let alertContent = [];
  
  if (detectedDate) {
    document.getElementById('fuel-date').value = detectedDate;
    alertContent.push(`<strong>Fecha:</strong> ${new Date(detectedDate).toLocaleDateString('es-ES', { timeZone: 'UTC' })}`);
  }
  if (detectedOdo) {
    document.getElementById('fuel-odo').value = detectedOdo;
    alertContent.push(`<strong>Odómetro:</strong> ${detectedOdo.toLocaleString()} km`);
  }
  if (detectedLiters) {
    document.getElementById('fuel-liters').value = detectedLiters;
    alertContent.push(`<strong>Litros:</strong> ${detectedLiters} L`);
  }
  if (detectedPrice) {
    document.getElementById('fuel-cost').value = detectedPrice;
    alertContent.push(`<strong>Costo Total:</strong> ${state.settings.currency}${detectedPrice.toLocaleString()}`);
  }
  const stationGuess = typeof detectFuelStation === 'function' ? detectFuelStation(normalizedText) : '';
  if (stationGuess && document.getElementById('fuel-station')) {
    document.getElementById('fuel-station').value = stationGuess;
    alertContent.push(`<strong>Estación:</strong> ${escapeHtml(stationGuess)}`);
  }
  
  alertResult.style.display = 'flex';
  if (alertContent.length > 0) {
    alertText.innerHTML = `<strong>Datos detectados con éxito:</strong><br>` + alertContent.join('<br>') + `<br><small class="text-muted" style="display:block; margin-top:5px;">Por favor, revisa y completa el resto de campos antes de guardar.</small>`;
  } else {
    alertText.innerHTML = `No pudimos identificar la fecha, litros o kilometraje claramente en esta foto. Por favor, ingresa los datos a mano.`;
    alertResult.style.backgroundColor = 'rgba(224, 36, 94, 0.1)';
    alertResult.style.borderColor = 'var(--accent-red)';
  }
}

// Convert uploaded file to base64 & run Tesseract.js OCR for maintenance notes
function handleMaintOcrImage(file) {
  const reader = new FileReader();
  reader.onload = async function(e) {
    const originalData = e.target.result;
    const previewContainer = document.getElementById('ocr-maint-preview-container');
    const previewImg = document.getElementById('ocr-maint-preview-img');
    const laser = document.getElementById('scanner-maint-laser');
    const statusOverlay = document.getElementById('scanner-maint-status');
    const alertResult = document.getElementById('ocr-maint-results-alert');

    document.getElementById('maint-image-data').value = originalData;
    if (previewContainer) previewContainer.style.display = 'block';
    if (previewImg) previewImg.src = originalData;

    if (!isTesseractAvailable()) {
      resetOcrScanUi('maint');
      if (alertResult) {
        alertResult.style.display = 'flex';
        const alertText = document.getElementById('ocr-maint-alert-text');
        if (alertText) alertText.textContent = OCR_OFFLINE_MESSAGE;
      }
      notifyOcrUnavailable();
      return;
    }

    const base64Data = await ocrReadyImage(originalData);
    
    // Render UI loading/scanning animations
    if (laser) laser.style.display = 'block';
    if (statusOverlay) {
      statusOverlay.style.display = 'flex';
      statusOverlay.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Cargando Tesseract OCR...`;
    }
    if (alertResult) alertResult.style.display = 'none';
    
    // Call Tesseract.js
    Tesseract.recognize(
      base64Data,
      'spa', // Spanish model
      tesseractRecognizeOptions((m) => {
        if (m.status === 'recognizing') {
          statusOverlay.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Leyendo nota: ${Math.round(m.progress * 100)}%`;
        }
      })
    ).then(({ data: { text } }) => {
      // Hide scanner overlays
      laser.style.display = 'none';
      statusOverlay.style.display = 'none';
      
      // Parse text details
      parseMaintOcrResults(text);
      
    }).catch(err => {
      console.error("Tesseract Engine OCR error (Maint): ", err);
      resetOcrScanUi('maint');
      notifyUser("Hubo un error procesando la imagen con OCR: " + err.message + ". Puedes rellenar los datos manualmente.", 'error');
    });
  };
  
  reader.readAsDataURL(file);
}

// Extract details from maintenance ticket
function parseMaintOcrResults(text) {
  console.log("--- MAINTENANCE OCR TEXT DETECTED ---");
  console.log(text);
  console.log("--------------------------------------");
  
  const alertResult = document.getElementById('ocr-maint-results-alert');
  const alertText = document.getElementById('ocr-maint-alert-text');
  
  const normalizedText = text.toUpperCase().replace(/\s+/g, ' ');
  
  let detectedDate = '';
  let detectedOdo = 0;
  let detectedPrice = 0;
  
  // 1. EXTRACT DATE — only real calendar days
  detectedDate = parseHonestOcrDate(normalizedText);
  
  // 2. EXTRACT ODOMETER — labeled km/odo or a reading near the last known value
  detectedOdo = parseHonestOcrOdometer(normalizedText, 5000);
  
  // 3. EXTRACT PRICE — only when a currency symbol or price/total label is present
  detectedPrice = typeof extractOcrMaintCost === 'function'
    ? extractOcrMaintCost(normalizedText)
    : (typeof extractOcrPrice === 'function' ? extractOcrPrice(normalizedText) : 0);
  
  // Populate form fields
  let alertContent = [];
  
  if (detectedDate) {
    document.getElementById('maint-date').value = detectedDate;
    alertContent.push(`<strong>Fecha:</strong> ${new Date(detectedDate).toLocaleDateString('es-ES', { timeZone: 'UTC' })}`);
  }
  if (detectedOdo) {
    document.getElementById('maint-odo').value = detectedOdo;
    alertContent.push(`<strong>Odómetro:</strong> ${detectedOdo.toLocaleString()} km`);
  }
  if (detectedPrice) {
    document.getElementById('maint-cost').value = detectedPrice;
    alertContent.push(`<strong>Costo:</strong> ${state.settings.currency}${detectedPrice.toLocaleString()}`);
  }
  
  // Append raw text to notes textarea
  const cleanNotesText = text.trim();
  document.getElementById('maint-notes').value = cleanNotesText;
  alertContent.push(`<strong>Detalles:</strong> Copiados directamente al campo de notas.`);
  
  // Show alert
  alertResult.style.display = 'flex';
  alertText.innerHTML = `<strong>Lectura de Nota Finalizada:</strong><br>` + alertContent.join('<br>') + `<br><small class="text-muted" style="display:block; margin-top:5px;">Por favor, revisa y edita el texto copiado abajo si el mecánico tiene letra difícil.</small>`;
}

// Parse date strings from spreadsheet files (handles verbal month names)
function parseExcelDate(rawDate) {
  const api = dateCsvApi();
  if (api) return api.parseExcelDate(rawDate);
  if (!rawDate) return '';
  return String(rawDate).trim();
}

function appendParsedFuelCsvRows(rows) {
  rows.forEach((row) => {
    state.fuelLogs.push({
      id: createLogId(),
      date: row.date,
      odometer: row.odometer,
      liters: row.liters,
      cost: row.cost,
      type: row.type,
      station: '',
      notes: row.notes,
      photoId: '',
      image: ''
    });
  });
}

// Parse and import CSV spreadsheet files from Excel
function parseAndImportCSV(text) {
  try {
    const api = dateCsvApi();
    if (!api) {
      alert("Error al procesar el archivo CSV: parser no disponible.");
      return;
    }

    const parsed = api.parseFuelCsv(text);
    if (!parsed.ok && parsed.reason === 'empty') {
      alert("El archivo está vacío o no contiene registros.");
      return;
    }
    if (!parsed.ok && parsed.reason === 'headers') {
      alert("No pudimos encontrar todas las columnas requeridas (Fecha, Kilometraje, Litros, Costo). Verifica las cabeceras de la planilla.");
      return;
    }

    const deduped = api.dedupeFuelCsvRows(realFuelLogs(), parsed.rows);
    const importedCount = deduped.accepted.length;
    const duplicateCount = deduped.duplicateCount;
    const errorCount = parsed.errorCount;

    if (importedCount > 0) {
      appendParsedFuelCsvRows(deduped.accepted);
      const currentInitialOdo = parseInt(state.settings.initialOdo) || 0;
      const realLogs = realFuelLogs();
      if (currentInitialOdo === 0 && realLogs.length > 0) {
        const nonZeroOdos = realLogs.map((l) => l.odometer).filter((o) => o > 0);
        if (nonZeroOdos.length > 0) {
          state.settings.initialOdo = Math.min(...nonZeroOdos);
        }
      }
      saveData();
      updateUI();
    }

    let summaryMsg = `¡Importación finalizada!\n` +
                     `- Se agregaron con éxito: ${importedCount} registros.\n`;
    if (duplicateCount > 0) {
      summaryMsg += `- Se omitieron (duplicados de odómetro): ${duplicateCount} registros.\n`;
    }
    if (errorCount > 0) {
      summaryMsg += `- Filas con errores/vacías omitidas: ${errorCount}.\n`;
    }
    alert(summaryMsg);
  } catch (err) {
    alert("Error al procesar el archivo CSV: " + err.message);
  }
}

// ==========================================
// BATCH PROCESSING ENGINE (IMPORTACIÓN MASIVA)
// ==========================================
function initBatchImporter() {
  const batchDropzone = document.getElementById('batch-dropzone');
  const batchFileInput = document.getElementById('batch-file-input');
  const finishBtn = document.getElementById('btn-finish-batch');
  const closeBtn = document.getElementById('close-batch-modal');
  
  if (batchDropzone && batchFileInput) {
    // Click on dropzone opens file dialog
    batchDropzone.addEventListener('click', () => {
      batchFileInput.click();
    });
    
    // File change
    batchFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length > 0) {
        processBatchFiles(Array.from(e.target.files));
      }
    });
    
    // Drag/Drop
    batchDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      batchDropzone.style.borderColor = 'var(--accent-gold)';
    });
    
    batchDropzone.addEventListener('dragleave', () => {
      batchDropzone.style.borderColor = '#3a3f44';
    });
    
    batchDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      batchDropzone.style.borderColor = '#3a3f44';
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        processBatchFiles(Array.from(e.dataTransfer.files));
      }
    });
  }
  
  if (finishBtn) {
    finishBtn.addEventListener('click', () => {
      if (!commitPendingBatchFuelReviews()) return;
      if (!commitPendingBatchMaintReviews()) return;
      const currentInitialOdo = parseInt(state.settings.initialOdo) || 0;
      const realLogs = realFuelLogs();
      if (currentInitialOdo === 0 && realLogs.length > 0) {
        const odos = realLogs.map((l) => parseInt(l.odometer, 10)).filter((n) => Number.isFinite(n) && n > 0);
        if (odos.length) state.settings.initialOdo = Math.min(...odos);
      }
      saveData();
      updateUI();
      document.getElementById('modal-batch-process').classList.remove('open');
      alert("¡Importación masiva completada y guardada con éxito!");
    });
  }

  const discardAllBtn = document.getElementById('btn-discard-batch-pending');
  if (discardAllBtn) {
    discardAllBtn.addEventListener('click', async () => {
      await discardAllPendingBatchReviews();
    });
  }
  
  if (closeBtn) {
    closeBtn.addEventListener('click', async () => {
      if (pendingBatchFuelReviews.length > 0 || pendingBatchMaintReviews.length > 0) {
        await discardAllPendingBatchReviews();
      }
      document.getElementById('modal-batch-process').classList.remove('open');
    });
  }
}

// Sequential file process queue
async function processBatchFiles(files) {
  const modal = document.getElementById('modal-batch-process');
  const progressBar = document.getElementById('batch-progress');
  const countLabel = document.getElementById('batch-count-label');
  const percentageLabel = document.getElementById('batch-percentage-label');
  const resultsList = document.getElementById('batch-results-list');
  const finishFooter = document.getElementById('batch-modal-footer');
  const closeBtn = document.getElementById('close-batch-modal');
  
  modal.classList.add('open');
  resultsList.innerHTML = '';
  pendingBatchFuelReviews = [];
  pendingBatchMaintReviews = [];
  finishFooter.style.display = 'none';
  closeBtn.style.display = 'none';
  progressBar.style.width = '0%';
  countLabel.textContent = `Preparando ${files.length} archivos...`;
  percentageLabel.textContent = '0%';
  
  const total = files.length;
  let successCount = 0;
  
  // Sort files: process CSVs first so that we have odometer baseline established before processing images!
  files.sort((a, b) => {
    const isCsvA = a.name.toLowerCase().endsWith('.csv');
    const isCsvB = b.name.toLowerCase().endsWith('.csv');
    if (isCsvA && !isCsvB) return -1;
    if (!isCsvA && isCsvB) return 1;
    return 0;
  });
  
  for (let i = 0; i < total; i++) {
    const file = files[i];
    const itemIdx = i + 1;
    
    countLabel.textContent = `Procesando (${itemIdx}/${total}): ${file.name}...`;
    
    // Create status element in modal results
    const statusDiv = document.createElement('div');
    statusDiv.style.padding = '8px';
    statusDiv.style.borderRadius = '4px';
    statusDiv.style.backgroundColor = 'rgba(255,255,255,0.03)';
    statusDiv.style.borderLeft = '3px solid var(--text-muted)';
    statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span class="text-muted"><i class="fa-solid fa-spinner fa-spin"></i> Cargando...</span>`;
    resultsList.appendChild(statusDiv);
    resultsList.scrollTop = resultsList.scrollHeight; // Scroll to bottom
    
    try {
      if (file.name.toLowerCase().endsWith('.csv')) {
        // Handle CSV import
        const csvText = await readFileAsText(file);
        const report = parseAndMergeCSVData(csvText);
        statusDiv.style.borderLeftColor = 'var(--accent-green)';
        statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span style="color: var(--accent-green);">Éxito.</span> Se agregaron ${report.imported} registros (omitidos: ${report.duplicates} duplicados, ${report.errors} errores).`;
        successCount++;
      } else if (file.name.toLowerCase().endsWith('.gpx')) {
        const gpxText = await readFileAsText(file);
        const parsed = parseGpxText(gpxText, file.name);
        const result = importParsedRide(parsed, 'beeline');
        if (result.status === 'duplicate') {
          statusDiv.style.borderLeftColor = 'var(--accent-gold)';
          statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span style="color: var(--accent-gold);">Omitido.</span> Viaje duplicado (${parsed.distanceKm} km).`;
        } else {
          statusDiv.style.borderLeftColor = 'var(--accent-green)';
          const linked = result.linked ? ' ligado a una carga' : ' sin carga ese día';
          statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span style="color: var(--accent-green);">[Beeline]</span> ${parsed.distanceKm} km${linked}.`;
          successCount++;
        }
      } else if (file.type.startsWith('image/')) {
        // Handle Image OCR
        if (!isTesseractAvailable()) {
          notifyOcrUnavailable();
          statusDiv.style.borderLeftColor = 'var(--accent-gold)';
          statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span style="color: var(--accent-gold);">Omitido.</span> ${escapeHtml(OCR_OFFLINE_MESSAGE)}`;
          continue;
        }
        const originalImage = await readFileAsDataURL(file);
        const base64 = await ocrReadyImage(originalImage);
        
        statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span class="text-muted"><i class="fa-solid fa-circle-notch fa-spin"></i> Ejecutando OCR local...</span>`;
        
        const ocrText = await runTesseractOCR(base64, (progress) => {
          statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span class="text-muted"><i class="fa-solid fa-circle-notch fa-spin"></i> Leyendo: ${Math.round(progress * 100)}%</span>`;
        });
        
        // Classify image based on text keywords
        const normalized = ocrText.toUpperCase();
        const isMaint = /CORREA|DISTRIBUC|VALVUL|BUJIA|ACEITE|FILTRO|CARDAN|FRENO|PLATIN|MECANIC|REPARAC|TALLER|SERVICIO|AFINAMIENTO|REPUESTO/i.test(normalized);
        
        if (isMaint) {
          const parsed = extractMaintOcrProperties(ocrText);
          const api = honestDataApi();
          const maintLog = api
            ? api.buildHonestBatchMaintLog(parsed, {
              id: createLogId(),
              notes: ocrText.trim()
            })
            : {
              id: createLogId(),
              type: parsed.type || '',
              date: parsed.date || '',
              odometer: parsed.odometer > 0 ? parsed.odometer : null,
              cost: parsed.cost > 0 ? parsed.cost : null,
              notes: ocrText.trim(),
              photoId: '',
              image: ''
            };
          await attachPhotoToLog(maintLog, originalImage);
          const preview = api ? api.formatBatchMaintPreview(maintLog) : { text: '', incomplete: true };
          const previewType = maintLog.type ? escapeHtml(maintLog.type) : 'Sin servicio';
          const previewDate = maintLog.date ? formatDateString(maintLog.date) : 'Sin fecha';
          const previewOdo = maintLog.odometer ? `${Number(maintLog.odometer).toLocaleString()} km` : 'Sin km';
          const previewCost = maintLog.cost == null ? 'Sin costo' : `$${Number(maintLog.cost).toLocaleString()}`;

          if (api ? api.isBatchMaintLogReady(maintLog) : false) {
            state.maintLogs.push(maintLog);
            statusDiv.style.borderLeftColor = 'var(--accent-blue)';
            statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span style="color: var(--accent-blue);">[Mantenimiento]</span> ${previewType} - ${previewDate} - ${previewOdo} - ${previewCost}`;
          } else {
            pendingBatchMaintReviews.push({ log: maintLog, fileName: file.name });
            renderBatchMaintReviewCard(statusDiv, maintLog, file.name, {
              previewType,
              previewDate,
              previewOdo,
              previewCost,
              previewText: preview.text
            });
          }
        } else {
          // Parse as Fuel receipt
          const parsed = extractFuelOcrProperties(ocrText);
          
          // Check if odometer duplicate exists
          const existingOdos = new Set(realFuelLogs().map((l) => parseInt(l.odometer, 10)));
          if (parsed.odometer > 0 && existingOdos.has(parsed.odometer)) {
            statusDiv.style.borderLeftColor = 'var(--accent-gold)';
            statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span style="color: var(--accent-gold);">Omitido.</span> Boleta de bencina duplicada en odómetro (${parsed.odometer.toLocaleString()} km).`;
          } else {
            const api = honestDataApi();
            const fuelLog = api
              ? api.buildHonestBatchFuelLog(parsed, {
                id: createLogId(),
                notes: 'Importado de foto antigua'
              })
              : {
                id: createLogId(),
                date: parsed.date || '',
                odometer: parsed.odometer || null,
                liters: parsed.liters || null,
                cost: parsed.cost || null,
                type: 'Turismo',
                station: parsed.station || '',
                notes: 'Importado de foto antigua',
                photoId: '',
                image: ''
              };
            await attachPhotoToLog(fuelLog, originalImage);
            const preview = api ? api.formatBatchFuelPreview(fuelLog) : { text: '', incomplete: true };
            const previewDate = fuelLog.date ? formatDateString(fuelLog.date) : 'Sin fecha';
            const previewLiters = fuelLog.liters ? `${fuelLog.liters} L` : 'Sin litros';
            const previewOdo = fuelLog.odometer ? `${Number(fuelLog.odometer).toLocaleString()} km` : 'Sin km';
            const previewCost = fuelLog.cost ? `$${Number(fuelLog.cost).toLocaleString()}` : 'Sin costo';
            const previewStation = fuelLog.station ? escapeHtml(fuelLog.station) : 'Sin estación';

            if (api ? api.isBatchFuelLogReady(fuelLog) : false) {
              state.fuelLogs.push(fuelLog);
              statusDiv.style.borderLeftColor = 'var(--accent-green)';
              statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span style="color: var(--accent-green);">[Bencina]</span> ${previewDate} - ${previewLiters} - ${previewOdo} - ${previewCost} - ${previewStation}`;
            } else {
              pendingBatchFuelReviews.push({ log: fuelLog, fileName: file.name });
              renderBatchFuelReviewCard(statusDiv, fuelLog, file.name, {
                previewDate,
                previewLiters,
                previewOdo,
                previewCost,
                previewStation,
                previewText: preview.text
              });
            }
          }
        }
        successCount++;
      } else {
        statusDiv.style.borderLeftColor = 'var(--accent-red)';
        statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span style="color: var(--accent-red);">Omitido.</span> Formato no soportado.`;
      }
    } catch (err) {
      console.error(err);
      statusDiv.style.borderLeftColor = 'var(--accent-red)';
      statusDiv.innerHTML = `<strong>${escapeHtml(file.name)}</strong>: <span style="color: var(--accent-red);">Error:</span> ${escapeHtml(err.message)}`;
    }
    
    // Update progress
    const pct = Math.round((itemIdx / total) * 100);
    progressBar.style.width = `${pct}%`;
    percentageLabel.textContent = `${pct}%`;
  }
  
  countLabel.textContent = `Proceso finalizado. ${successCount} exitosos de ${total} archivos.`;
  finishFooter.style.display = 'flex';
  closeBtn.style.display = 'block';
  refreshBatchPendingFooter();
}

function renderBatchFuelReviewCard(statusDiv, log, fileName, preview) {
  const missing = honestDataApi() ? honestDataApi().batchFuelMissingFields(log) : ['date', 'odometer', 'liters', 'cost'];
  statusDiv.style.borderLeftColor = 'var(--accent-red)';
  statusDiv.classList.add('batch-review-card', 'is-incomplete');
  statusDiv.dataset.batchReviewId = log.id;
  statusDiv.innerHTML = '';

  const title = document.createElement('strong');
  title.textContent = fileName;
  const summary = document.createElement('div');
  summary.innerHTML = `<span style="color: var(--accent-red);">[Bencina · faltan datos]</span> ${escapeHtml(preview.previewDate)} - ${escapeHtml(preview.previewLiters)} - ${escapeHtml(preview.previewOdo)} - ${escapeHtml(preview.previewCost)} - ${preview.previewStation}`;
  const hint = document.createElement('p');
  hint.className = 'text-muted';
  hint.style.margin = '6px 0';
  hint.textContent = typeof t === 'function' ? t('batch.reviewHint') : 'El OCR no leyó todos los campos. Completa los valores reales antes de guardar.';

  const grid = document.createElement('div');
  grid.className = 'batch-review-grid';

  const fields = [
    { key: 'date', label: 'Fecha', type: 'date', value: log.date || '' },
    { key: 'odometer', label: 'Odómetro (km)', type: 'number', value: log.odometer == null ? '' : String(log.odometer) },
    { key: 'liters', label: 'Litros', type: 'number', value: log.liters == null ? '' : String(log.liters), step: '0.01' },
    { key: 'cost', label: 'Costo', type: 'number', value: log.cost == null ? '' : String(log.cost) },
    { key: 'station', label: 'Estación', type: 'text', value: log.station || '' }
  ];

  fields.forEach((field) => {
    const wrap = document.createElement('label');
    wrap.className = 'batch-review-field';
    wrap.textContent = field.label;
    const input = document.createElement('input');
    input.className = 'form-control';
    input.type = field.type;
    input.dataset.field = field.key;
    input.value = field.value;
    if (field.step) input.step = field.step;
    if (missing.includes(field.key)) input.classList.add('is-missing');
    wrap.appendChild(input);
    grid.appendChild(wrap);
  });

  const discardBtn = document.createElement('button');
  discardBtn.type = 'button';
  discardBtn.className = 'btn btn-danger batch-review-discard';
  discardBtn.dataset.discardFuelId = log.id;
  discardBtn.textContent = typeof t === 'function' ? t('batch.discard') : 'Descartar';
  discardBtn.addEventListener('click', () => {
    discardPendingBatchFuelReview(log.id);
  });

  statusDiv.appendChild(title);
  statusDiv.appendChild(summary);
  statusDiv.appendChild(hint);
  statusDiv.appendChild(grid);
  statusDiv.appendChild(discardBtn);
}

function syncPendingBatchFuelReviewsFromDom() {
  const api = honestDataApi();
  pendingBatchFuelReviews = pendingBatchFuelReviews.map((item) => {
    const card = document.querySelector(`[data-batch-review-id="${item.log.id}"]`);
    if (!card || !api) return item;
    const edits = {};
    card.querySelectorAll('[data-field]').forEach((input) => {
      edits[input.dataset.field] = input.value;
    });
    const nextLog = api.applyBatchFuelReviewEdits(item.log, edits);
    nextLog.id = item.log.id;
    nextLog.photoId = item.log.photoId;
    nextLog.image = item.log.image;
    nextLog.notes = item.log.notes;
    nextLog.type = item.log.type;
    return { ...item, log: nextLog };
  });
}

function highlightPendingBatchFuelReviews() {
  const api = honestDataApi();
  pendingBatchFuelReviews.forEach((item) => {
    const card = document.querySelector(`[data-batch-review-id="${item.log.id}"]`);
    if (!card) return;
    const missing = api ? api.batchFuelMissingFields(item.log) : [];
    card.classList.toggle('is-incomplete', missing.length > 0);
    card.querySelectorAll('[data-field]').forEach((input) => {
      input.classList.toggle('is-missing', missing.includes(input.dataset.field));
    });
  });
}

function commitPendingBatchFuelReviews() {
  if (!pendingBatchFuelReviews.length) return true;
  syncPendingBatchFuelReviewsFromDom();
  const api = honestDataApi();
  const incomplete = pendingBatchFuelReviews.filter((item) => !(api && api.isBatchFuelLogReady(item.log)));
  if (incomplete.length) {
    highlightPendingBatchFuelReviews();
    notifyUser(typeof t === 'function' ? t('batch.missingFields') : 'Completa fecha, odómetro, litros y costo de cada boleta antes de guardar. No se inventan valores.', 'error');
    return false;
  }
  const remaining = [];
  const accepted = [];
  let duplicateCount = 0;
  pendingBatchFuelReviews.forEach((item) => {
    const duplicate = (api && api.isFuelLogDuplicate(realFuelLogs().concat(accepted), item.log));
    if (duplicate) {
      remaining.push(item);
      duplicateCount += 1;
      return;
    }
    accepted.push(item.log);
  });
  if (duplicateCount) {
    pendingBatchFuelReviews = remaining;
    accepted.forEach((log) => state.fuelLogs.push(log));
    notifyUser(typeof t === 'function' ? t('batch.duplicateFuel') : 'Esa carga ya existe con el mismo odómetro. Corrige el borrador o descártalo.', 'error');
    return false;
  }
  accepted.forEach((log) => state.fuelLogs.push(log));
  pendingBatchFuelReviews = [];
  return true;
}

function renderBatchMaintReviewCard(statusDiv, log, fileName, preview) {
  const missing = honestDataApi() ? honestDataApi().batchMaintMissingFields(log) : ['date', 'odometer', 'type', 'cost'];
  statusDiv.style.borderLeftColor = 'var(--accent-red)';
  statusDiv.classList.add('batch-review-card', 'is-incomplete');
  statusDiv.dataset.batchMaintReviewId = log.id;
  statusDiv.innerHTML = '';

  const title = document.createElement('strong');
  title.textContent = fileName;
  const summary = document.createElement('div');
  summary.innerHTML = `<span style="color: var(--accent-red);">[Mantenimiento · faltan datos]</span> ${preview.previewType} - ${escapeHtml(preview.previewDate)} - ${escapeHtml(preview.previewOdo)} - ${escapeHtml(preview.previewCost)}`;
  const hint = document.createElement('p');
  hint.className = 'text-muted';
  hint.style.margin = '6px 0';
  hint.textContent = typeof t === 'function' ? t('batch.maintReviewHint') : 'El OCR no leyó todos los campos del servicio. Completa los valores reales antes de guardar.';

  const grid = document.createElement('div');
  grid.className = 'batch-review-grid';

  const fields = [
    { key: 'date', label: 'Fecha', type: 'date', value: log.date || '' },
    { key: 'type', label: 'Servicio', type: 'text', value: log.type || '' },
    { key: 'odometer', label: 'Odómetro (km)', type: 'number', value: log.odometer == null ? '' : String(log.odometer) },
    { key: 'cost', label: 'Costo', type: 'number', value: log.cost == null ? '' : String(log.cost) }
  ];

  fields.forEach((field) => {
    const wrap = document.createElement('label');
    wrap.className = 'batch-review-field';
    wrap.textContent = field.label;
    const input = document.createElement('input');
    input.className = 'form-control';
    input.type = field.type;
    input.dataset.field = field.key;
    input.value = field.value;
    if (missing.includes(field.key)) input.classList.add('is-missing');
    wrap.appendChild(input);
    grid.appendChild(wrap);
  });

  const discardBtn = document.createElement('button');
  discardBtn.type = 'button';
  discardBtn.className = 'btn btn-danger batch-review-discard';
  discardBtn.dataset.discardMaintId = log.id;
  discardBtn.textContent = typeof t === 'function' ? t('batch.discard') : 'Descartar';
  discardBtn.addEventListener('click', () => {
    discardPendingBatchMaintReview(log.id);
  });

  statusDiv.appendChild(title);
  statusDiv.appendChild(summary);
  statusDiv.appendChild(hint);
  statusDiv.appendChild(grid);
  statusDiv.appendChild(discardBtn);
}

function syncPendingBatchMaintReviewsFromDom() {
  const api = honestDataApi();
  pendingBatchMaintReviews = pendingBatchMaintReviews.map((item) => {
    const card = document.querySelector(`[data-batch-maint-review-id="${item.log.id}"]`);
    if (!card || !api) return item;
    const edits = {};
    card.querySelectorAll('[data-field]').forEach((input) => {
      edits[input.dataset.field] = input.value;
    });
    const nextLog = api.applyBatchMaintReviewEdits(item.log, edits);
    nextLog.id = item.log.id;
    nextLog.photoId = item.log.photoId;
    nextLog.image = item.log.image;
    nextLog.notes = item.log.notes;
    return { ...item, log: nextLog };
  });
}

function highlightPendingBatchMaintReviews() {
  const api = honestDataApi();
  pendingBatchMaintReviews.forEach((item) => {
    const card = document.querySelector(`[data-batch-maint-review-id="${item.log.id}"]`);
    if (!card) return;
    const missing = api ? api.batchMaintMissingFields(item.log) : [];
    card.classList.toggle('is-incomplete', missing.length > 0);
    card.querySelectorAll('[data-field]').forEach((input) => {
      input.classList.toggle('is-missing', missing.includes(input.dataset.field));
    });
  });
}

function commitPendingBatchMaintReviews() {
  if (!pendingBatchMaintReviews.length) return true;
  syncPendingBatchMaintReviewsFromDom();
  const api = honestDataApi();
  const incomplete = pendingBatchMaintReviews.filter((item) => !(api && api.isBatchMaintLogReady(item.log)));
  if (incomplete.length) {
    highlightPendingBatchMaintReviews();
    notifyUser(typeof t === 'function' ? t('batch.maintMissingFields') : 'Completa fecha, servicio, odómetro y costo de cada nota de mantención antes de guardar. No se inventan valores.', 'error');
    return false;
  }
  const remaining = [];
  const accepted = [];
  let duplicateCount = 0;
  pendingBatchMaintReviews.forEach((item) => {
    const duplicate = (api && api.isMaintLogDuplicate(realMaintLogs().concat(accepted), item.log));
    if (duplicate) {
      remaining.push(item);
      duplicateCount += 1;
      return;
    }
    accepted.push(item.log);
  });
  if (duplicateCount) {
    pendingBatchMaintReviews = remaining;
    accepted.forEach((log) => state.maintLogs.push(log));
    notifyUser(typeof t === 'function' ? t('batch.duplicateMaint') : 'Ese servicio ya existe con la misma fecha, tipo y odómetro. Corrige el borrador o descártalo.', 'error');
    return false;
  }
  accepted.forEach((log) => state.maintLogs.push(log));
  pendingBatchMaintReviews = [];
  return true;
}

function markBatchReviewDiscarded(card, fileName) {
  if (!card) return;
  card.classList.remove('is-incomplete', 'batch-review-card');
  card.style.borderLeftColor = 'var(--text-muted)';
  card.innerHTML = '';
  const title = document.createElement('strong');
  title.textContent = fileName || '';
  const note = document.createElement('span');
  note.className = 'text-muted';
  note.textContent = typeof t === 'function' ? t('batch.discarded') : 'Descartado. La foto no se guardó en el historial.';
  card.appendChild(title);
  card.appendChild(document.createTextNode(': '));
  card.appendChild(note);
}

function refreshBatchPendingFooter() {
  const discardAllBtn = document.getElementById('btn-discard-batch-pending');
  if (!discardAllBtn) return;
  const hasPending = pendingBatchFuelReviews.length > 0 || pendingBatchMaintReviews.length > 0;
  discardAllBtn.hidden = !hasPending;
}

async function discardPendingBatchFuelReview(id) {
  const api = honestDataApi();
  const result = api
    ? api.discardPendingBatchItem(pendingBatchFuelReviews, id)
    : { pending: pendingBatchFuelReviews.filter((item) => !(item.log && item.log.id === id)), discarded: pendingBatchFuelReviews.find((item) => item.log && item.log.id === id) || null, photoId: id };
  pendingBatchFuelReviews = result.pending;
  const discarded = result.discarded;
  const photoId = result.photoId || (discarded && discarded.log && (discarded.log.photoId || discarded.log.id)) || '';
  if (photoId) await deletePhoto(photoId);
  const card = document.querySelector(`[data-batch-review-id="${id}"]`);
  markBatchReviewDiscarded(card, discarded && discarded.fileName);
  refreshBatchPendingFooter();
}

async function discardPendingBatchMaintReview(id) {
  const api = honestDataApi();
  const result = api
    ? api.discardPendingBatchItem(pendingBatchMaintReviews, id)
    : { pending: pendingBatchMaintReviews.filter((item) => !(item.log && item.log.id === id)), discarded: pendingBatchMaintReviews.find((item) => item.log && item.log.id === id) || null, photoId: id };
  pendingBatchMaintReviews = result.pending;
  const discarded = result.discarded;
  const photoId = result.photoId || (discarded && discarded.log && (discarded.log.photoId || discarded.log.id)) || '';
  if (photoId) await deletePhoto(photoId);
  const card = document.querySelector(`[data-batch-maint-review-id="${id}"]`);
  markBatchReviewDiscarded(card, discarded && discarded.fileName);
  refreshBatchPendingFooter();
}

async function discardAllPendingBatchReviews() {
  const fuelIds = pendingBatchFuelReviews.map((item) => item.log && item.log.id).filter(Boolean);
  const maintIds = pendingBatchMaintReviews.map((item) => item.log && item.log.id).filter(Boolean);
  for (const id of fuelIds) {
    await discardPendingBatchFuelReview(id);
  }
  for (const id of maintIds) {
    await discardPendingBatchMaintReview(id);
  }
  refreshBatchPendingFooter();
}

function hideStorageCorruptionNotice() {
  const banner = document.getElementById('storage-corrupt-banner');
  if (banner) banner.hidden = true;
}

function showStorageCorruptionNotice() {
  const banner = document.getElementById('storage-corrupt-banner');
  if (!banner) return;
  if (!localStorageCorruption) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  const text = document.getElementById('storage-corrupt-banner-text');
  if (text) {
    const backupOk = localStorageCorruption.backupOk;
    if (typeof t === 'function') {
      text.textContent = backupOk ? t('storage.corruptText') : t('storage.corruptTextNoBackup');
    } else {
      text.textContent = backupOk
        ? 'Los datos locales estaban dañados. Se guardó una copia de respaldo y no se reemplazó el historial. Descarga el respaldo crudo o restaura un JSON.'
        : 'Los datos locales estaban dañados. No se pudieron copiar por falta de espacio, y el historial original no se sobrescribió. Restaura un JSON o descarga lo que quede.';
    }
  }
}

function downloadCorruptedBackup() {
  const api = honestDataApi();
  const backupKey = (localStorageCorruption && localStorageCorruption.backupKey)
    || (api && api.CORRUPTED_BACKUP_KEY)
    || 'goldwing_gas_state_corrupted_backup';
  const raw = localStorage.getItem(backupKey) || localStorage.getItem('goldwing_gas_state') || '';
  if (!raw) {
    notifyUser(typeof t === 'function' ? t('storage.noRawBackup') : 'No hay un respaldo crudo para descargar.', 'error');
    return;
  }
  const blob = new Blob([raw], { type: 'text/plain;charset=utf-8' });
  downloadBlob(blob, 'goldwing_gas_state_corrupted_backup.txt');
}

function initStorageCorruptionUi() {
  const downloadBtn = document.getElementById('btn-storage-corrupt-download');
  const restoreBtn = document.getElementById('btn-storage-corrupt-restore');
  const continueBtn = document.getElementById('btn-storage-corrupt-continue');
  if (downloadBtn) {
    downloadBtn.addEventListener('click', () => downloadCorruptedBackup());
  }
  if (restoreBtn) {
    restoreBtn.addEventListener('click', () => {
      const input = document.getElementById('input-import-data');
      if (input) input.click();
    });
  }
  if (continueBtn) {
    continueBtn.addEventListener('click', () => {
      if (localStorageCorruption) localStorageCorruption.acknowledged = true;
      hideStorageCorruptionNotice();
      saveData();
      updateUI();
    });
  }
}

// Promise wrapper for reading files
function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = (err) => reject(err);
    reader.readAsText(file);
  });
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

// Promise wrapper for Tesseract recognize
function runTesseractOCR(base64, progressCallback) {
  if (!isTesseractAvailable()) {
    return Promise.reject(new Error(OCR_OFFLINE_MESSAGE));
  }
  return new Promise((resolve, reject) => {
    Tesseract.recognize(
      base64,
      'spa',
      tesseractRecognizeOptions((m) => {
        if (m.status === 'recognizing') {
          progressCallback(m.progress);
        }
      })
    ).then(({ data: { text } }) => {
      resolve(text);
    }).catch(err => {
      reject(err);
    });
  });
}

// Helper: format YYYY-MM-DD to DD/MM/YYYY
function formatDateString(str) {
  const pts = str.split('-');
  if (pts.length === 3) {
    return `${pts[2]}/${pts[1]}/${pts[0]}`;
  }
  return str;
}

// Helper parser to merge CSV and return counts
function parseAndMergeCSVData(text) {
  const api = dateCsvApi();
  if (!api) return { imported: 0, duplicates: 0, errors: 1 };

  const parsed = api.parseFuelCsv(text);
  if (!parsed.ok) {
    return { imported: 0, duplicates: 0, errors: parsed.reason === 'empty' ? 1 : (parsed.errorCount || 1) };
  }

  const deduped = api.dedupeFuelCsvRows(realFuelLogs(), parsed.rows);
  if (deduped.accepted.length) appendParsedFuelCsvRows(deduped.accepted);
  return {
    imported: deduped.accepted.length,
    duplicates: deduped.duplicateCount,
    errors: parsed.errorCount
  };
}

// Extraction helpers for OCR
function extractMaintOcrProperties(text) {
  const normalized = text.toUpperCase().replace(/\s+/g, ' ');
  
  const date = parseHonestOcrDate(normalized);
  const odometer = parseHonestOcrOdometer(normalized, 5000);
  const cost = typeof extractOcrMaintCost === 'function'
    ? extractOcrMaintCost(normalized)
    : (typeof extractOcrPrice === 'function' ? extractOcrPrice(normalized) : 0);
  
  // Classify maintenance type only when OCR actually matched a service keyword
  let type = '';
  if (/CORREA/i.test(normalized)) type = 'Correas de Distribución';
  else if (/SINCRONIZ|CARBURAD/i.test(normalized)) type = 'Sincronización Carburadores';
  else if (/VALVUL/i.test(normalized)) type = 'Ajuste de Válvulas';
  else if (/ACEITE|FILTRO/i.test(normalized)) type = 'Cambio de Aceite y Filtro';
  else if (/CARDAN|DIFERENC/i.test(normalized)) type = 'Aceite Transmisión Final';
  else if (/PLATIN|BUJIA/i.test(normalized)) type = 'Platinos y Bujías';
  else if (/FRENO/i.test(normalized)) type = 'Frenos / Líquido';
  else if (/NEUMAT/i.test(normalized)) type = 'Neumáticos';
  else if (/BATER|ELECTR/i.test(normalized)) type = 'Batería / Eléctrico';
  
  return { date, odometer, cost, type };
}

function extractFuelOcrProperties(text) {
  const normalized = text.toUpperCase().replace(/\s+/g, ' ');
  
  const date = parseHonestOcrDate(normalized);
  const odometer = parseHonestOcrOdometer(normalized, 5000);
  
  let liters = typeof extractOcrLiters === 'function' ? extractOcrLiters(normalized) : 0;
  if (!liters) {
    const litersMatch = normalized.match(/(\d{1,2}[\.,]\d{1,2})\s*(?:L|LTS|LITROS|LTR|G|GLS)/);
    if (litersMatch) liters = parseFloat(litersMatch[1].replace(',', '.'));
  }
  
  let cost = typeof extractOcrPrice === 'function' ? extractOcrPrice(normalized) : 0;
  if (!cost) {
    const priceMatch = normalized.match(/(?:TOTAL|PAGO|NETO|\$|PESOS|VALOR|COSTO)\s*[:\.]?\s*(\d{3,6})\b/);
    if (priceMatch) cost = parseInt(priceMatch[1], 10);
  }
  
  let station = typeof detectFuelStation === 'function' ? detectFuelStation(normalized) : '';
  if (!station) station = '';
  
  return { date, odometer, liters, cost, station };
}

// ==========================================
// ADVANCED GL-1000 SPECIALIST TOOLS
// ==========================================

// 1. Shelter Guide (Estanque Falso) Lógica
let selectedShelterComponent = 'radiator';

const SHELTER_DETAILS = {
  radiator: {
    title: 'Depósito de Expansión del Radiador',
    desc: '<strong>Ubicación:</strong> Frente del shelter, lado derecho.<br><strong>Función:</strong> Recupera y contiene el líquido refrigerante caliente.<br><strong>Falla Clásica:</strong> El depósito original de plástico se seca con los años y se agrieta, perdiendo refrigerante y provocando calentamientos.<br><strong>Revisión:</strong> El nivel debe estar entre las marcas min y max con el motor frío. Rellena solo con refrigerante verde de etilenglicol compatible con radiadores de aluminio (no uses agua de la llave).',
    badgeClass: 'radiator'
  },
  airFilter: {
    title: 'Filtro de Aire OEM (Caja de Aire)',
    desc: '<strong>Ubicación:</strong> Centro del shelter (bajo la bandeja de herramientas).<br><strong>Función:</strong> Filtra el aire para las 4 gargantas de carburador Keihin.<br><strong>Falla Clásica:</strong> Las esponjas originales se desarman y son succionadas por el motor. Los filtros de papel tapados enriquecen demasiado la mezcla, manchando bujías y ahogando la moto.<br><strong>Revisión:</strong> Abre los ganchos rápidos, levanta la tapa y saca el elemento. Limpia con aire comprimido o reemplaza. Imprescindible para que los carburadores sincronicen correctamente.',
    badgeClass: 'airFilter'
  },
  fuses: {
    title: 'Caja de Fusibles y Regulador',
    desc: '<strong>Ubicación:</strong> Lado posterior del shelter (bajo el compartimento de herramientas).<br><strong>Función:</strong> Fusibles de instrumentos clásicos de vidrio de 5A/10A/15A y relé de partida.<br><strong>Falla Clásica:</strong> Los terminales de bronce originales acumulan óxido verde, provocando caídas de tensión y cortes eléctricos falsos. Los fusibles de vidrio se fatigan solos internamente.<br><strong>Revisión:</strong> Limpia los contactos periódicamente con spray limpia-contactos eléctrico. Muchos dueños reemplazan esta caja por una moderna de fusibles ATC.',
    badgeClass: 'fuses'
  }
};

function initShelterGuide() {
  const hotzones = document.querySelectorAll('.shelter-hotzone');
  const checkBtn = document.getElementById('btn-check-shelter-component');
  
  hotzones.forEach(hz => {
    hz.addEventListener('click', () => {
      hotzones.forEach(h => h.classList.remove('active'));
      hz.classList.add('active');
      
      selectedShelterComponent = hz.dataset.component;
      showShelterComponentDetails(selectedShelterComponent);
    });
  });
  
  if (checkBtn) {
    checkBtn.addEventListener('click', () => {
      state.shelterChecks[selectedShelterComponent] = todayIsoDate();
      saveData();
      showShelterComponentDetails(selectedShelterComponent);
      alert(`Se ha registrado la inspección de "${SHELTER_DETAILS[selectedShelterComponent].title}" con éxito.`);
    });
  }
  
  // Show default component
  showShelterComponentDetails('radiator');
}

function showShelterComponentDetails(compKey) {
  const details = SHELTER_DETAILS[compKey];
  if (!details) return;
  
  const titleEl = document.getElementById('shelter-component-title');
  const descEl = document.getElementById('shelter-component-desc');
  
  if (titleEl) titleEl.textContent = details.title;
  if (descEl) descEl.innerHTML = details.desc;
  
  const badge = document.getElementById('shelter-status-badge');
  const checkBtn = document.getElementById('btn-check-shelter-component');
  
  if (badge) {
    badge.style.display = 'inline-flex';
    
    // Calculate status
    const lastCheck = state.shelterChecks ? state.shelterChecks[compKey] : '';
    if (!lastCheck) {
      badge.className = 'shelter-status-badge plug-rich';
      badge.innerHTML = `<i class="fa-solid fa-circle-xmark"></i> Requiere Inspección (Sin registro)`;
    } else {
      const diffTime = Math.abs(new Date() - new Date(lastCheck));
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays > 60) {
        badge.className = 'shelter-status-badge plug-lean';
        badge.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Vencido (${diffDays} días)`;
      } else {
        badge.className = 'shelter-status-badge plug-optimal';
        badge.innerHTML = `<i class="fa-solid fa-circle-check"></i> Inspeccionado (hace ${diffDays} días)`;
      }
    }
  }
  
  if (checkBtn) checkBtn.style.display = 'block';
}

// 2. Calculadora de aditivos
function initFuelAdditiveCalc() {
  const litInput = document.getElementById('additive-liters');
  const typeSelect = document.getElementById('additive-type');
  
  const calculate = () => {
    const liters = parseFloat(litInput.value) || 0;
    const type = typeSelect.value;
    let ratio = 5; // ml per liter
    
    if (type === 'stabilizer') ratio = 4;
    else if (type === 'cleaner') ratio = 5;
    else if (type === 'lead') ratio = 2;
    
    const dose = Math.round(liters * ratio);
    
    const doseValEl = document.getElementById('additive-dose-val');
    const fuelValEl = document.getElementById('additive-fuel-val');
    
    if (doseValEl) doseValEl.textContent = dose;
    if (fuelValEl) fuelValEl.textContent = liters.toFixed(1);
  };
  
  if (litInput) litInput.addEventListener('input', calculate);
  if (typeSelect) typeSelect.addEventListener('change', calculate);
  
  // Initial calculate
  if (litInput) calculate();
}

// 3. Calculadora de altitud
function initAltitudeCalc() {
  const slider = document.getElementById('slider-altitude');
  
  const calculate = () => {
    const alt = parseInt(slider.value) || 0;
    
    const altValEl = document.getElementById('slider-alt-val');
    const screwValEl = document.getElementById('alt-screw-val');
    const powerValEl = document.getElementById('alt-power-val');
    const powerDescEl = document.getElementById('alt-power-desc');
    const recTextEl = document.getElementById('alt-rec-text');
    
    if (altValEl) altValEl.textContent = `${alt.toLocaleString()} metros`;
    
    // Keihin standard mixture screw turns (Pilot screw turns)
    let turns = 1.25 - (alt / 1000) * 0.15;
    if (turns < 0.5) turns = 0.5; // safety limit
    if (screwValEl) screwValEl.textContent = `${turns.toFixed(2)} vueltas`;
    
    // Performance HP calculations
    const originalHP = 80.0;
    const lossPct = (alt / 300) * 0.03;
    const hp = originalHP * (1 - lossPct);
    const hpPct = Math.round((1 - lossPct) * 100);
    
    if (powerValEl) {
      powerValEl.textContent = `${hp.toFixed(1)} HP`;
      if (hpPct > 85) {
        powerValEl.style.color = 'var(--accent-green)';
        if (powerDescEl) powerDescEl.textContent = `${hpPct}% de fábrica (Buena)`;
      } else if (hpPct > 70) {
        powerValEl.style.color = 'var(--accent-gold)';
        if (powerDescEl) powerDescEl.textContent = `${hpPct}% de fábrica (Aceptable)`;
      } else {
        powerValEl.style.color = 'var(--accent-red)';
        if (powerDescEl) powerDescEl.textContent = `${hpPct}% de fábrica (Baja)`;
      }
    }
    
    // Recommendations text
    if (recTextEl) {
      if (alt < 800) {
        recTextEl.innerHTML = `<strong>Recomendación:</strong> Mezcla ideal a nivel del mar. Chicleres de alta estándar (#120) funcionan óptimo. Tornillo de aire a 1.25 vueltas.`;
      } else if (alt < 2000) {
        recTextEl.innerHTML = `<strong>Recomendación:</strong> Altitud media. Cierra un poco el tornillo de aire del carburador (${turns.toFixed(2)} vueltas) para empobrecer la mezcla y evitar bujías carbonizadas.`;
      } else {
        recTextEl.innerHTML = `<strong>Recomendación:</strong> Cordillera/Gran Altura. La moto andará muy rica de mezcla. Cierra el tornillo de aire al mínimo (${turns.toFixed(2)} vueltas). Para estancias largas, reduce los chicleres de alta de #120 a #115.`;
      }
    }
  };
  
  if (slider) {
    slider.addEventListener('input', calculate);
    calculate();
  }
}

// 4. Diagnóstico de bujías
function initSparkPlugDiag() {
  const selects = document.querySelectorAll('.plug-select');
  
  selects.forEach(select => {
    select.addEventListener('change', (e) => {
      const cyl = e.target.dataset.cylinder;
      const status = e.target.value;
      
      const icon = document.getElementById(`plug-icon-${cyl}`);
      if (icon) {
        icon.className = `plug-visual-icon plug-${status}`;
      }
      
      recalculatePlugDiagnostic();
    });
  });
}

function recalculatePlugDiagnostic() {
  const select1 = document.getElementById('select-plug-1');
  const select2 = document.getElementById('select-plug-2');
  const select3 = document.getElementById('select-plug-3');
  const select4 = document.getElementById('select-plug-4');
  
  if (!select1 || !select2 || !select3 || !select4) return;
  
  const statuses = [
    select1.value,
    select2.value,
    select3.value,
    select4.value
  ];
  
  const reportBox = document.getElementById('plug-diagnostic-report');
  if (!reportBox) return;
  
  let richCount = 0;
  let leanCount = 0;
  let oilCount = 0;
  let optimalCount = 0;
  
  statuses.forEach(s => {
    if (s === 'optimal') optimalCount++;
    else if (s === 'rich') richCount++;
    else if (s === 'lean') leanCount++;
    else if (s === 'oil') oilCount++;
  });
  
  if (optimalCount === 4) {
    reportBox.style.backgroundColor = 'rgba(23, 191, 99, 0.05)';
    reportBox.style.borderColor = 'var(--accent-green)';
    reportBox.innerHTML = `<strong>Estado General:</strong> Motor bien balanceado. Todos los cilindros muestran una combustión ideal de color café canela. Los Keihin están bien calibrados.`;
  } else if (oilCount > 0) {
    reportBox.style.backgroundColor = 'rgba(224, 36, 94, 0.05)';
    reportBox.style.borderColor = 'var(--accent-red)';
    reportBox.innerHTML = `<strong>¡Atención: Presencia de Aceite!</strong> Tienes bujías negras aceitosas. Esto indica que está entrando aceite a las cámaras de combustión. Revisa los retenes de guías de válvulas o anillos de pistón gastados.`;
  } else if (richCount > 0 && leanCount > 0) {
    reportBox.style.backgroundColor = 'rgba(255, 179, 0, 0.05)';
    reportBox.style.borderColor = 'var(--accent-gold)';
    reportBox.innerHTML = `<strong>Carburadores desbalanceados:</strong> Tienes cilindros con mezcla rica (negros secos) y otros con mezcla pobre (blancos). Requiere urgente sincronización de carburadores con vacuómetro y balanceo de tornillos de mezcla.`;
  } else if (richCount > 0) {
    reportBox.style.backgroundColor = 'rgba(255, 179, 0, 0.05)';
    reportBox.style.borderColor = 'var(--accent-gold)';
    reportBox.innerHTML = `<strong>Mezcla demasiado rica:</strong> Varios cilindros tienen exceso de bencina. Verifica que el filtro de aire no esté tapado o reduce las vueltas de los tornillos piloto.`;
  } else if (leanCount > 0) {
    reportBox.style.backgroundColor = 'rgba(224, 36, 94, 0.05)';
    reportBox.style.borderColor = 'var(--accent-red)';
    reportBox.innerHTML = `<strong>Mezcla peligrosa pobre:</strong> Tienes cilindros con bujías blancas. Esto aumenta la temperatura y puede derretir un pistón. Revisa posibles fugas de vacío en los O-rings de los colectores de admisión o chicleres tapados.`;
  }
}

// 5. Gráfico de consumo por estilo de conducción
let efficiencyStyleChart = null;

function updateEfficiencyStyleChart() {
  const canvas = document.getElementById('efficiencyStyleChart');
  if (!canvas) return;
  if (!isChartAvailable()) {
    showChartOfflinePlaceholder(canvas);
    return;
  }
  clearChartOfflinePlaceholder(canvas);
  
  const ctx = canvas.getContext('2d');
  
  // Calculate average L/100km by style
  const styles = ['Turismo', 'Ciudad', 'Autopista', 'Deportivo'];
  calculateStats();
  const initialOdo = statsBaselineOdo();
  const api = dateCsvApi();
  const averages = api
    ? api.efficiencyByStyleAverages(realFuelLogs(), initialOdo, styles)
    : styles.map(() => 0);
  
  // Check if chart exists and destroy to avoid overlay bugs
  if (efficiencyStyleChart) {
    efficiencyStyleChart.destroy();
    efficiencyStyleChart = null;
  }
  
  efficiencyStyleChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: styles,
      datasets: [{
        label: 'Promedio (L/100km)',
        data: averages,
        backgroundColor: [
          'rgba(23, 191, 99, 0.4)',  // Green (Turismo)
          'rgba(29, 161, 242, 0.4)', // Blue (Ciudad)
          'rgba(255, 179, 0, 0.4)',  // Gold (Autopista)
          'rgba(224, 36, 94, 0.4)'   // Red (Deportivo)
        ],
        borderColor: [
          '#17bf63',
          '#1da1f2',
          '#ffb300',
          '#e0245e'
        ],
        borderWidth: 1.5,
        borderRadius: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: function(context) {
              return `Consumo: ${context.raw} L/100km`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: '#8899a6', font: { size: 9 } }
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.05)' },
          ticks: { color: '#8899a6', font: { size: 8 } },
          beginAtZero: true
        }
      }
    }
  });
}

// ==========================================
// SERVICE WORKER + PWA INSTALL
// ==========================================
function isPwaStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
}

let pendingSwUpdateReload = false;
let swRegistration = null;

function hasBlockingUiForReload() {
  if (document.querySelector('.modal.open')) return true;
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return false;
  if (active.closest && (active.closest('form') || active.closest('.modal'))) return true;
  return false;
}

function applyPendingServiceWorkerUpdate() {
  pendingSwUpdateReload = true;
  const waiting = swRegistration && swRegistration.waiting;
  if (waiting) {
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return;
  }
  if (!hasBlockingUiForReload()) {
    window.location.reload();
  } else {
    pendingSwUpdateReload = false;
    notifyUser('Termina de editar o cierra el formulario antes de actualizar.', 'info');
    showSwUpdateBanner();
  }
}

function initServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      swRegistration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) {
        showSwUpdateBanner();
      }
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            showSwUpdateBanner();
          }
        });
      });
    }).catch((err) => {
      console.warn('Service worker no registrado:', err);
    });
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!pendingSwUpdateReload) return;
    if (hasBlockingUiForReload()) {
      pendingSwUpdateReload = false;
      showSwUpdateBanner();
      notifyUser('Hay una versión nueva. Termina de editar y pulsa Actualizar.', 'info');
      return;
    }
    pendingSwUpdateReload = false;
    window.location.reload();
  });
}

function showSwUpdateBanner() {
  const banner = document.getElementById('sw-update-banner');
  const reloadBtn = document.getElementById('btn-sw-reload');
  if (!banner) return;
  banner.hidden = false;
  if (reloadBtn && !reloadBtn.dataset.bound) {
    reloadBtn.dataset.bound = '1';
    reloadBtn.addEventListener('click', () => {
      applyPendingServiceWorkerUpdate();
    });
  }
}

function isAndroidDevice() {
  return /android/i.test(navigator.userAgent);
}

function isXiaomiDevice() {
  return /xiaomi|miui|redmi|hyperos|mi\s15|mi\s14/i.test(navigator.userAgent);
}

function appPublicUrl() {
  const path = window.location.pathname.replace(/index\.html$/i, '');
  const base = path.endsWith('/') ? path : `${path}/`;
  return `${window.location.origin}${base}`;
}

function refreshCanonicalLinks() {
  const url = appPublicUrl();
  const canonical = document.getElementById('canonical-url');
  if (canonical) canonical.href = url;
  const ogUrl = document.querySelector('meta[property="og:url"]');
  if (ogUrl) ogUrl.setAttribute('content', url);
  const ogImage = document.querySelector('meta[property="og:image"]');
  if (ogImage && !/^https?:\/\//i.test(ogImage.getAttribute('content') || '')) {
    ogImage.setAttribute('content', `${url}assets/icons/icon-512.png`);
  }
}

function initPwaInstall() {
  const installBtn = document.getElementById('btn-install-pwa');
  const headerBtn = document.getElementById('btn-install-header');
  const bannerBtn = document.getElementById('btn-install-banner');
  const bannerLater = document.getElementById('btn-install-later');
  const installBanner = document.getElementById('install-banner');
  const bannerText = document.getElementById('install-banner-text');
  const statusEl = document.getElementById('pwa-install-status');
  const iosHint = document.getElementById('pwa-install-ios-hint');
  const androidHint = document.getElementById('pwa-install-android-hint');
  const xiaomiNote = document.getElementById('pwa-xiaomi-note');
  const desktopHint = document.getElementById('pwa-install-desktop-hint');
  const modal = document.getElementById('modal-install-pwa');
  const closeModal = document.getElementById('close-install-modal');
  const nativeBtn = document.getElementById('btn-install-native');
  const copyBtn = document.getElementById('btn-install-copy-url');
  const openChromeBtn = document.getElementById('btn-install-open-chrome');
  const urlBox = document.getElementById('install-modal-url');

  refreshCanonicalLinks();
  if (urlBox) urlBox.textContent = appPublicUrl();

  let deferredPrompt = null;
  const isStandalone = isPwaStandalone();
  const isIos = isIosDevice();
  const isAndroid = isAndroidDevice();
  const snoozed = sessionStorage.getItem('goldwing_install_snooze') === '1';

  const setInstallButtonsVisible = (visible) => {
    [installBtn, headerBtn].forEach((btn) => {
      if (btn) btn.style.display = visible ? 'inline-flex' : 'none';
    });
  };

  const openInstallModal = () => {
    if (!modal) return;
    if (urlBox) urlBox.textContent = appPublicUrl();
    modal.classList.add('open');
  };

  const closeInstallModal = () => {
    if (modal) modal.classList.remove('open');
  };

  const triggerInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted' && statusEl) {
          statusEl.textContent = 'Instalación iniciada. Busca el icono GoldwingGas en la pantalla de inicio.';
        }
      } catch (err) {
        console.warn('Install prompt error:', err);
      }
      deferredPrompt = null;
      return true;
    }
    openInstallModal();
    return false;
  };

  if (isStandalone) {
    setInstallButtonsVisible(true);
    if (headerBtn) headerBtn.innerHTML = '<i class="fa-brands fa-chrome"></i> Abrir en Chrome';
    if (installBanner) installBanner.hidden = true;
    if (statusEl) {
      statusEl.textContent = 'Estás a pantalla completa (sin menú ⋮). Toca Abrir en Chrome arriba para ver la barra del navegador e instalar o compartir el enlace.';
    }
  } else {
    setInstallButtonsVisible(true);
    if (installBanner) installBanner.hidden = !!snoozed;
    if (bannerText) {
      bannerText.textContent = 'Toca Instalar: no necesitas el menú del navegador (útil si estás a pantalla completa).';
    }
    if (isIos && iosHint) {
      iosHint.hidden = false;
      if (statusEl) statusEl.textContent = 'En iPhone/iPad: Safari → Compartir → Añadir a pantalla de inicio.';
    } else if (isAndroid && androidHint) {
      androidHint.hidden = false;
      if (xiaomiNote && isXiaomiDevice()) xiaomiNote.hidden = false;
      if (statusEl) {
        statusEl.textContent = 'Toca Instalar app arriba. Si Chrome no muestra el recuadro, el botón abre las instrucciones (Xiaomi: Añadir a pantalla de inicio).';
      }
    } else if (desktopHint) {
      desktopHint.hidden = false;
    }
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (!isStandalone) {
      setInstallButtonsVisible(true);
      if (!snoozed && installBanner) installBanner.hidden = false;
    }
    if (statusEl && !isStandalone) {
      statusEl.textContent = 'Listo para instalar. Toca Instalar app (no hace falta el menú ⋮).';
    }
  });

  [installBtn, bannerBtn].forEach((btn) => {
    if (btn) btn.addEventListener('click', () => triggerInstall());
  });
  if (headerBtn) {
    headerBtn.addEventListener('click', () => {
      if (isPwaStandalone()) {
        window.open(appPublicUrl(), '_blank', 'noopener');
        return;
      }
      triggerInstall();
    });
  }
  if (nativeBtn) nativeBtn.addEventListener('click', () => triggerInstall());
  if (bannerLater) {
    bannerLater.addEventListener('click', () => {
      sessionStorage.setItem('goldwing_install_snooze', '1');
      if (installBanner) installBanner.hidden = true;
    });
  }
  if (closeModal) closeModal.addEventListener('click', closeInstallModal);
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeInstallModal();
    });
  }
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(appPublicUrl());
        copyBtn.textContent = 'Enlace copiado';
        setTimeout(() => { copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i> Copiar enlace'; }, 1600);
      } catch (err) {
        notifyUser(appPublicUrl(), 'info');
      }
    });
  }
  if (openChromeBtn) {
    openChromeBtn.addEventListener('click', () => {
      window.open(appPublicUrl(), '_blank', 'noopener');
    });
  }

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    setInstallButtonsVisible(false);
    if (installBanner) installBanner.hidden = true;
    closeInstallModal();
    if (statusEl) {
      statusEl.textContent = 'GoldwingGas quedó instalada. Ábrela desde el icono de la pantalla de inicio.';
    }
  });
}

// ==========================================
// BACKUP + LAST-EXPORT STATUS
// ==========================================
function daysSinceBackup() {
  const raw = state.settings && state.settings.lastBackupAt;
  if (!raw) return Infinity;
  const then = new Date(raw).getTime();
  if (Number.isNaN(then)) return Infinity;
  return (Date.now() - then) / (1000 * 60 * 60 * 24);
}

function formatBackupDate(iso) {
  if (!iso) return typeof t === 'function' ? t('backup.never') : 'Nunca';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return typeof t === 'function' ? t('backup.never') : 'Nunca';
  const locale = typeof getDateLocale === 'function' ? getDateLocale() : 'es-CL';
  return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

function markBackupDone() {
  state.settings.lastBackupAt = new Date().toISOString();
  saveData();
  sessionStorage.removeItem('goldwing_backup_snooze');
  updateBackupStatus();
}

async function buildBackupPayload() {
  const payload = persistableState();
  payload.exportedAt = new Date().toISOString();
  payload.photos = await getAllPhotos();
  (payload.fuelLogs || []).forEach((log) => {
    if (isDataUrl(log.image) && log.id) {
      payload.photos[log.id] = log.image;
      log.image = '';
      log.photoId = log.photoId || log.id;
    }
  });
  (payload.maintLogs || []).forEach((log) => {
    if (isDataUrl(log.image) && log.id) {
      payload.photos[log.id] = log.image;
      log.image = '';
      log.photoId = log.photoId || log.id;
    }
  });
  return payload;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function backupFilename() {
  return `goldwing_gas_backup_${todayIsoDate()}.json`;
}

async function downloadBackupFile() {
  try {
    const payload = await buildBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, backupFilename());
    markBackupDone();
  } catch (err) {
    alert('No se pudo generar el respaldo: ' + err.message);
  }
}

async function shareBackupFile() {
  try {
    const payload = await buildBackupPayload();
    const filename = backupFilename();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const file = new File([blob], filename, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ title: 'Respaldo GoldwingGas', files: [file] });
      markBackupDone();
      return;
    }
    downloadBlob(blob, filename);
    markBackupDone();
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    alert('No se pudo compartir el respaldo: ' + err.message);
  }
}

async function importBackupPayload(importedState) {
  const honest = honestDataApi();
  const valid = honest && typeof honest.isValidBackupPayload === 'function'
    ? honest.isValidBackupPayload(importedState)
    : !!(importedState
      && typeof importedState === 'object'
      && !Array.isArray(importedState)
      && Array.isArray(importedState.fuelLogs)
      && Array.isArray(importedState.maintLogs)
      && importedState.settings
      && typeof importedState.settings === 'object'
      && !Array.isArray(importedState.settings)
      && (!Object.prototype.hasOwnProperty.call(importedState, 'rides') || Array.isArray(importedState.rides)));
  if (!valid) {
    return false;
  }
  const sanitized = honest && typeof honest.sanitizeBackupPayload === 'function'
    ? honest.sanitizeBackupPayload(importedState)
    : importedState;
  const photos = sanitized.photos && typeof sanitized.photos === 'object' && !Array.isArray(sanitized.photos)
    ? sanitized.photos
    : {};
  const next = { ...sanitized };
  delete next.photos;
  delete next.exportedAt;
  state = next;
  ensureSettingsDefaults();
  const api = honestDataApi();
  if (api) api.applyIsSeedFallback(state);
  ensureLogIds(state.fuelLogs);
  ensureLogIds(state.maintLogs);
  if (!Array.isArray(state.rides)) state.rides = [];
  await clearAllPhotos();
  for (const [id, dataUrl] of Object.entries(photos)) {
    if (isDataUrl(dataUrl)) await putPhoto(id, dataUrl);
  }
  await migrateEmbeddedPhotosToIdb();
  if (!state.settings.lastBackupAt) {
    state.settings.lastBackupAt = sanitized.exportedAt || new Date().toISOString();
  }
  localStorageCorruption = null;
  hideStorageCorruptionNotice();
  saveData();
  return true;
}

function backupIsOverdue() {
  return daysSinceBackup() >= BACKUP_WARN_DAYS;
}

async function updateBackupStatus() {
  const lastEl = document.getElementById('backup-last-label');
  const hintEl = document.getElementById('backup-status-hint');
  const boxEl = document.getElementById('backup-status-box');
  const banner = document.getElementById('backup-banner');
  const bannerText = document.getElementById('backup-banner-text');
  const storageEl = document.getElementById('backup-storage-label');

  const last = state.settings.lastBackupAt || '';
  const overdue = backupIsOverdue();
  const snoozed = sessionStorage.getItem('goldwing_backup_snooze') === '1';

  if (lastEl) lastEl.textContent = formatBackupDate(last);
  if (boxEl) boxEl.classList.toggle('is-overdue', overdue);
  if (hintEl) {
    if (!last) {
      hintEl.textContent = 'Todavía no hay un archivo de respaldo. Descárgalo y guárdalo fuera del teléfono (Drive, PC o USB).';
    } else if (overdue) {
      hintEl.textContent = `Han pasado ${Math.floor(daysSinceBackup())} días. Conviene descargar un JSON nuevo.`;
    } else {
      hintEl.textContent = 'Las fotos de boletas viven en IndexedDB (aparte del historial) para no llenar el navegador. El JSON de respaldo las incluye.';
    }
  }

  if (banner) {
    const show = overdue && !snoozed;
    banner.hidden = !show;
    if (show && bannerText) {
      bannerText.textContent = last
        ? `Último archivo: ${formatBackupDate(last)}. Descarga una copia nueva para no perder la bitácora.`
        : 'Los datos viven en este navegador. Descarga un JSON y guárdalo fuera del teléfono.';
    }
  }

  if (storageEl && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      const usage = est.usage || 0;
      const quota = est.quota || 0;
      const fmt = (n) => {
        if (n > 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
        if (n > 1024) return `${Math.round(n / 1024)} KB`;
        return `${n} B`;
      };
      storageEl.textContent = quota ? `${fmt(usage)} de ${fmt(quota)}` : fmt(usage);
    } catch (err) {
      storageEl.textContent = photoDbAvailable ? 'Fotos en IndexedDB' : 'Solo localStorage';
    }
  } else if (storageEl) {
    storageEl.textContent = photoDbAvailable ? 'Fotos en IndexedDB' : 'Solo localStorage';
  }
}

function initBackupUi() {
  const backupNow = document.getElementById('btn-backup-now');
  const backupLater = document.getElementById('btn-backup-later');
  const shareBtn = document.getElementById('btn-share-backup');

  if (backupNow) {
    backupNow.addEventListener('click', () => downloadBackupFile());
  }
  if (backupLater) {
    backupLater.addEventListener('click', () => {
      sessionStorage.setItem('goldwing_backup_snooze', '1');
      const banner = document.getElementById('backup-banner');
      if (banner) banner.hidden = true;
    });
  }
  if (shareBtn) {
    try {
      const probe = new File(['{}'], 'goldwing_gas_backup.json', { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [probe] })) {
        shareBtn.style.display = 'inline-flex';
        shareBtn.addEventListener('click', () => shareBackupFile());
      }
    } catch (err) {
      // Share API no soporta archivos en este navegador
    }
  }
}

