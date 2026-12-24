/* GoldwingGas — i18n (ES / EN) */
const I18N_MESSAGES = {
  es: {
    'nav.dashboard': 'Tablero',
    'nav.fuel': 'Bencina',
    'nav.maintenance': 'Mantenimiento',
    'nav.panas': 'Guía de Panas',
    'nav.settings': 'Ajustes',
    'header.odometer': 'ODÓMETRO TOTAL',
    'settings.bikeConfig': 'Configuración de la Motocicleta',
    'settings.modelYear': 'Año de Fabricación (GL-1000)',
    'settings.bikeName': 'Nombre de la moto',
    'settings.bikeNamePlaceholder': 'Opcional, aparece en la tarjeta PNG',
    'settings.initialOdo': 'Odómetro Inicial al comenzar a usar la App (km)',
    'settings.currency': 'Símbolo de Moneda',
    'settings.language': 'Idioma de la interfaz',
    'settings.save': 'Guardar Configuración',
    'settings.saved': 'Configuración de la moto guardada con éxito.',
    'settings.backup': 'Respaldo y Datos',
    'settings.lang.es': 'Español',
    'settings.lang.en': 'English',
    'backup.pendingTitle': 'Respaldo pendiente',
    'backup.pendingText': 'Los datos viven en este navegador. Descarga un JSON y guárdalo fuera del teléfono.',
    'backup.download': 'Descargar respaldo',
    'backup.later': 'Más tarde',
    'backup.last': 'Último respaldo',
    'backup.never': 'Nunca',
    'backup.storage': 'Almacenamiento usado',
    'backup.invalidPayload': 'El formato del archivo JSON no coincide con el esquema requerido. El historial actual no se modificó.',
    'storage.corruptTitle': 'Datos locales dañados',
    'storage.corruptText': 'Los datos locales estaban dañados. Se guardó una copia de respaldo y no se reemplazó el historial. Descarga el respaldo crudo o restaura un JSON.',
    'storage.corruptTextNoBackup': 'Los datos locales estaban dañados. No se pudieron copiar por falta de espacio, y el historial original no se sobrescribió. Restaura un JSON o descarga lo que quede.',
    'storage.downloadRaw': 'Descargar respaldo crudo',
    'storage.restoreJson': 'Restaurar JSON',
    'storage.continueEmpty': 'Continuar vacío',
    'storage.noRawBackup': 'No hay un respaldo crudo para descargar.',
    'batch.reviewHint': 'El OCR no leyó todos los campos. Completa los valores reales antes de guardar.',
    'batch.missingFields': 'Completa fecha, odómetro, litros y costo de cada boleta antes de guardar. No se inventan valores.',
    'batch.pendingReview': 'Hay boletas con campos faltantes. Complétalas antes de cerrar.',
    'batch.maintReviewHint': 'El OCR no leyó todos los campos del servicio. Completa los valores reales antes de guardar.',
    'batch.maintMissingFields': 'Completa fecha, servicio, odómetro y costo de cada nota de mantención antes de guardar. No se inventan valores.',
    'batch.discard': 'Descartar',
    'batch.discardAll': 'Descartar pendientes',
    'batch.discarded': 'Descartado. La foto no se guardó en el historial.',
    'batch.duplicateFuel': 'Esa carga ya existe con el mismo odómetro. Corrige el borrador o descártalo.',
    'batch.duplicateMaint': 'Ese servicio ya existe con la misma fecha, tipo y odómetro. Corrige el borrador o descártalo.',
    'table.fuel.date': 'Fecha',
    'table.fuel.odometer': 'Odómetro (km)',
    'table.fuel.liters': 'Carga (L)',
    'table.fuel.cost': 'Total ($)',
    'table.fuel.consumption': 'Consumo',
    'table.fuel.receipt': 'Boleta/Foto',
    'table.fuel.notes': 'Notas',
    'table.fuel.actions': 'Acciones',
    'table.fuel.empty': 'No hay registros de bencina cargados.',
    'table.fuel.viewReceipt': 'Ver boleta',
    'table.fuel.initialLoad': 'N/A (Carga inicial)',
    'table.maint.date': 'Fecha',
    'table.maint.service': 'Servicio / Tarea',
    'table.maint.odometer': 'Kilometraje (km)',
    'table.maint.cost': 'Costo ($)',
    'table.maint.details': 'Detalles / Repuestos',
    'table.maint.photo': 'Foto/Nota',
    'table.maint.actions': 'Acciones',
    'table.maint.empty': 'No hay mantenimientos registrados.',
    'table.maint.viewNote': 'Ver nota',
    'common.edit': 'Editar',
    'common.delete': 'Eliminar',
    'common.save': 'Guardar',
    'common.cancel': 'Cancelar',
    'validation.dateRequired': 'La fecha es obligatoria.',
    'validation.futureDate': 'La fecha es posterior a hoy. ¿Es correcto?',
    'validation.odometerRequired': 'El odómetro es obligatorio.',
    'validation.odometerBelowInitial': 'El kilometraje no puede ser inferior al odómetro inicial ({km} km).',
    'validation.odometerBelowPrevious': 'El odómetro ({km} km) es menor al último registro. ¿Continuar igual?',
    'validation.litersPositive': 'Los litros deben ser mayores que 0.',
    'validation.costPositive': 'El costo debe ser mayor que 0.',
    'validation.costInvalid': 'El costo no puede ser negativo.',
    'validation.warningsTitle': 'Revisa estos avisos:',
    'validation.continueAnyway': '¿Deseas guardar de todos modos?',
    'yearSummary.title': 'Resumen {year}',
    'yearSummary.yearLabel': 'Año',
    'yearSummary.liters': 'Litros',
    'yearSummary.cost': 'Gasto total',
    'yearSummary.km': 'Kilómetros recorridos',
    'yearSummary.kmHint': 'Hacen falta al menos dos lecturas de odómetro, o una del año anterior, para calcular km.',
    'yearSummary.empty': 'Aún no hay registros reales en {year}',
    'yearSummary.fillupsOne': '1 carga',
    'yearSummary.fillups': '{count} cargas',
    'yearSummary.avgPrice': '{price}/L promedio',
    'yearSummary.gpxOne': 'GPX {km} km · 1 viaje',
    'yearSummary.gpx': 'GPX {km} km · {count} viajes',
    'yearSummary.maint': 'Mantención {cost} · {count}',
    'yearSummary.exportShare': 'Compartir / Descargar tarjeta',
    'yearSummary.exportDownload': 'Descargar tarjeta PNG',
    'yearSummary.exportPreparing': 'Preparando tarjeta...',
    'yearSummary.exportFailed': 'No se pudo generar la tarjeta PNG. Inténtalo de nuevo.',
    'yearSummary.shareTitle': 'Resumen {year}',
    'yearSummary.shareText': 'Resumen {year} · GoldwingGas'
  },
  en: {
    'nav.dashboard': 'Dashboard',
    'nav.fuel': 'Fuel',
    'nav.maintenance': 'Maintenance',
    'nav.panas': 'Troubleshooting',
    'nav.settings': 'Settings',
    'header.odometer': 'TOTAL ODOMETER',
    'settings.bikeConfig': 'Motorcycle Settings',
    'settings.modelYear': 'Model Year (GL-1000)',
    'settings.bikeName': 'Bike name',
    'settings.bikeNamePlaceholder': 'Optional, shown on the PNG card',
    'settings.initialOdo': 'Initial Odometer when starting the app (km)',
    'settings.currency': 'Currency Symbol',
    'settings.language': 'Interface language',
    'settings.save': 'Save Settings',
    'settings.saved': 'Motorcycle settings saved successfully.',
    'settings.backup': 'Backup & Data',
    'settings.lang.es': 'Español',
    'settings.lang.en': 'English',
    'backup.pendingTitle': 'Backup pending',
    'backup.pendingText': 'Your data lives in this browser. Download a JSON file and store it elsewhere.',
    'backup.download': 'Download backup',
    'backup.later': 'Later',
    'backup.last': 'Last backup',
    'backup.never': 'Never',
    'backup.storage': 'Storage used',
    'backup.invalidPayload': 'The JSON file does not match the required schema. The current logbook was left unchanged.',
    'storage.corruptTitle': 'Local data damaged',
    'storage.corruptText': 'Local data was damaged. A backup copy was saved and the logbook was not replaced. Download the raw backup or restore a JSON file.',
    'storage.corruptTextNoBackup': 'Local data was damaged. A copy could not be saved because storage is full, and the original logbook was not overwritten. Restore a JSON file or download whatever remains.',
    'storage.downloadRaw': 'Download raw backup',
    'storage.restoreJson': 'Restore JSON',
    'storage.continueEmpty': 'Continue empty',
    'storage.noRawBackup': 'There is no raw backup to download.',
    'batch.reviewHint': 'OCR did not read every field. Enter the real values before saving.',
    'batch.missingFields': 'Fill in date, odometer, liters, and cost for each receipt before saving. Missing values are never invented.',
    'batch.pendingReview': 'Some receipts still have missing fields. Complete them before closing.',
    'batch.maintReviewHint': 'OCR did not read every service field. Enter the real values before saving.',
    'batch.maintMissingFields': 'Fill in date, service, odometer, and cost for each maintenance note before saving. Missing values are never invented.',
    'batch.discard': 'Discard',
    'batch.discardAll': 'Discard pending',
    'batch.discarded': 'Discarded. The photo was not saved to the logbook.',
    'batch.duplicateFuel': 'That fill-up already exists with the same odometer. Edit the draft or discard it.',
    'batch.duplicateMaint': 'That service already exists with the same date, type, and odometer. Edit the draft or discard it.',
    'table.fuel.date': 'Date',
    'table.fuel.odometer': 'Odometer (km)',
    'table.fuel.liters': 'Fuel (L)',
    'table.fuel.cost': 'Total ($)',
    'table.fuel.consumption': 'Consumption',
    'table.fuel.receipt': 'Receipt/Photo',
    'table.fuel.notes': 'Notes',
    'table.fuel.actions': 'Actions',
    'table.fuel.empty': 'No fuel logs yet.',
    'table.fuel.viewReceipt': 'View receipt',
    'table.fuel.initialLoad': 'N/A (Initial fill-up)',
    'table.maint.date': 'Date',
    'table.maint.service': 'Service / Task',
    'table.maint.odometer': 'Mileage (km)',
    'table.maint.cost': 'Cost ($)',
    'table.maint.details': 'Details / Parts',
    'table.maint.photo': 'Photo/Note',
    'table.maint.actions': 'Actions',
    'table.maint.empty': 'No maintenance records yet.',
    'table.maint.viewNote': 'View note',
    'common.edit': 'Edit',
    'common.delete': 'Delete',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'validation.dateRequired': 'Date is required.',
    'validation.futureDate': 'The date is in the future. Is that correct?',
    'validation.odometerRequired': 'Odometer is required.',
    'validation.odometerBelowInitial': 'Mileage cannot be below the initial odometer ({km} km).',
    'validation.odometerBelowPrevious': 'Odometer ({km} km) is lower than the last log. Continue anyway?',
    'validation.litersPositive': 'Liters must be greater than 0.',
    'validation.costPositive': 'Cost must be greater than 0.',
    'validation.costInvalid': 'Cost cannot be negative.',
    'validation.warningsTitle': 'Please review:',
    'validation.continueAnyway': 'Save anyway?',
    'yearSummary.title': '{year} summary',
    'yearSummary.yearLabel': 'Year',
    'yearSummary.liters': 'Liters',
    'yearSummary.cost': 'Total spend',
    'yearSummary.km': 'Kilometers ridden',
    'yearSummary.kmHint': 'Need at least two odometer readings, or one from the previous year, to compute km.',
    'yearSummary.empty': 'No real logs recorded in {year} yet',
    'yearSummary.fillupsOne': '1 fill-up',
    'yearSummary.fillups': '{count} fill-ups',
    'yearSummary.avgPrice': '{price}/L average',
    'yearSummary.gpxOne': 'GPX {km} km · 1 ride',
    'yearSummary.gpx': 'GPX {km} km · {count} rides',
    'yearSummary.maint': 'Maintenance {cost} · {count}',
    'yearSummary.exportShare': 'Share / Download card',
    'yearSummary.exportDownload': 'Download PNG card',
    'yearSummary.exportPreparing': 'Preparing card...',
    'yearSummary.exportFailed': 'Could not generate the PNG card. Try again.',
    'yearSummary.shareTitle': '{year} summary',
    'yearSummary.shareText': '{year} summary · GoldwingGas'
  }
};

function getLang() {
  if (typeof state !== 'undefined' && state.settings && state.settings.lang) {
    return state.settings.lang === 'en' ? 'en' : 'es';
  }
  return 'es';
}

function getDateLocale() {
  return getLang() === 'en' ? 'en-US' : 'es-ES';
}

function t(key, vars) {
  const lang = getLang();
  let text = (I18N_MESSAGES[lang] && I18N_MESSAGES[lang][key])
    || (I18N_MESSAGES.es && I18N_MESSAGES.es[key])
    || key;
  if (vars) {
    Object.keys(vars).forEach((k) => {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), vars[k]);
    });
  }
  return text;
}

function applyI18n() {
  document.documentElement.lang = getLang();
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (!key) return;
    el.textContent = t(key);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.getAttribute('data-i18n-title'));
  });
}
