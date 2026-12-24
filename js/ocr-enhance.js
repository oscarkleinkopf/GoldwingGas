/* GoldwingGas — OCR preprocess + extra Chilean receipt patterns */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GoldwingOcrEnhance = api;
    root.preprocessReceiptImage = api.preprocessReceiptImage;
    root.detectFuelStation = api.detectFuelStation;
    root.parseChileanMoney = api.parseChileanMoney;
    root.extractOcrPrice = api.extractOcrPrice;
    root.extractOcrLiters = api.extractOcrLiters;
    root.extractOcrOdometer = api.extractOcrOdometer;
    root.extractOcrMaintCost = api.extractOcrMaintCost;
    root.extractOcrDate = api.extractOcrDate;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const OCR_STATION_PATTERNS = [
    { re: /COPEC/, name: 'Copec' },
    { re: /SHELL/, name: 'Shell' },
    { re: /PETROBRAS|IPIRANGA/, name: 'Petrobras' },
    { re: /\bTERPEL\b/, name: 'Terpel' },
    { re: /\bARAMCO\b/, name: 'Aramco' },
    { re: /\bENEX\b/, name: 'Enex' },
    { re: /\bESSO\b/, name: 'Esso' },
    { re: /\bPRIMAX\b/, name: 'Primax' },
    { re: /\bYPF\b/, name: 'YPF' },
    { re: /PRONTO/, name: 'Pronto' }
  ];

  const OCR_ODO_LABEL = '(?:KILOMETRAJE|CUENTAKILOMETROS|ODOMETRO|ODÓMETRO|ODO|KMS|KM|KILOMETROS)';
  const OCR_VOLUME_UNIT = '(?:LITROS|LITRO|LTS|LTR|LIT|GALONES|GALON|GLS|GAL|L)';
  const OCR_VOLUME_LABEL = '(?:CANTIDAD|VOLUMEN|LITROS|LITRO|LTS)';
  const OCR_PRICE_LABEL = '(?:TOTAL\\s*(?:A\\s*PAGAR)?|SUBTOTAL|MONTO|PAGO|NETO|VALOR(?:\\s*TOTAL)?|COSTO|PRECIO|\\$|CLP|PESOS)';

  function dateCsvApi() {
    if (typeof GoldwingDateCsv !== 'undefined' && GoldwingDateCsv) return GoldwingDateCsv;
    if (typeof require === 'function') {
      try {
        return require('./date-csv-utils.js');
      } catch (err) { /* browser bundle without Node require */ }
    }
    return null;
  }

  function isValidCalendarDate(iso) {
    const api = dateCsvApi();
    if (api && typeof api.isValidCalendarDate === 'function') return api.isValidCalendarDate(iso);
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    const year = Number(iso.slice(0, 4));
    const month = Number(iso.slice(5, 7));
    const day = Number(iso.slice(8, 10));
    const dt = new Date(Date.UTC(year, month - 1, day));
    return dt.getUTCFullYear() === year && (dt.getUTCMonth() + 1) === month && dt.getUTCDate() === day;
  }

  function toIsoCalendarDate(year, month, day) {
    const api = dateCsvApi();
    if (api && typeof api.toIsoCalendarDate === 'function') return api.toIsoCalendarDate(year, month, day);
    const y = String(year == null ? '' : year).trim();
    const m = String(month == null ? '' : month).trim();
    const d = String(day == null ? '' : day).trim();
    if (!/^\d{4}$/.test(y) || !/^\d{1,2}$/.test(m) || !/^\d{1,2}$/.test(d)) return '';
    const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return isValidCalendarDate(iso) ? iso : '';
  }

  function preprocessReceiptImage(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const maxSide = Math.max(img.width, img.height);
          const scale = maxSide < 1200 ? 1200 / maxSide : maxSide > 2400 ? 1800 / maxSide : 1;
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const d = imageData.data;
          for (let i = 0; i < d.length; i += 4) {
            const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const contrasted = (gray - 128) * 1.45 + 128;
            const v = contrasted > 165 ? 255 : contrasted < 70 ? 0 : contrasted;
            d[i] = d[i + 1] = d[i + 2] = v;
          }
          ctx.putImageData(imageData, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        } catch (err) {
          console.warn('OCR preprocess fallback', err);
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  function detectFuelStation(normalizedText) {
    for (const p of OCR_STATION_PATTERNS) {
      if (p.re.test(normalizedText)) return p.name;
    }
    return '';
  }

  function parseChileanMoney(raw) {
    if (!raw) return 0;
    const cleaned = String(raw).replace(/[^\d.,]/g, '');
    if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) return parseInt(cleaned.replace(/\./g, ''), 10);
    if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) return parseInt(cleaned.replace(/,/g, ''), 10);
    const asNum = parseInt(cleaned.replace(/[.,]/g, ''), 10);
    return Number.isFinite(asNum) ? asNum : 0;
  }

  function extractOcrPrice(normalizedText) {
    const labeled = String(normalizedText || '').match(new RegExp(
      OCR_PRICE_LABEL + '\\s*[:\\.]?\\s*(\\d{1,3}(?:[.\\s]\\d{3})+|\\d{3,7})\\b'
    ));
    if (labeled) return parseChileanMoney(labeled[1]);
    return 0;
  }

  function parseLiterAmount(raw) {
    const val = parseFloat(String(raw).replace(',', '.'));
    if (!Number.isFinite(val) || val < 1 || val > 25) return null;
    return val;
  }

  function extractOcrLiters(normalizedText) {
    const text = String(normalizedText || '').toUpperCase();
    const unitAfter = [...text.matchAll(new RegExp('(\\d{1,2}[\\.,]\\d{1,3})\\s*' + OCR_VOLUME_UNIT + '\\b', 'g'))];
    for (const m of unitAfter) {
      const val = parseLiterAmount(m[1]);
      if (val != null) return val;
    }
    const labelBefore = [...text.matchAll(new RegExp('\\b' + OCR_VOLUME_LABEL + '\\s*[:\\.]?\\s*(\\d{1,2}(?:[\\.,]\\d{1,3})?)\\b', 'g'))];
    for (const m of labelBefore) {
      const val = parseLiterAmount(m[1]);
      if (val != null) return val;
    }
    const unitAfterInt = [...text.matchAll(new RegExp('\\b(\\d{1,2})\\s*' + OCR_VOLUME_UNIT + '\\b', 'g'))];
    for (const m of unitAfterInt) {
      const val = parseLiterAmount(m[1]);
      if (val != null) return val;
    }
    return null;
  }

  function extractOcrOdometer(normalizedText, highestOdo, nearbyWindow) {
    const text = String(normalizedText || '').toUpperCase();
    const windowKm = Number.isFinite(Number(nearbyWindow)) ? Number(nearbyWindow) : 2000;
    const baseline = Number(highestOdo);
    const highest = Number.isFinite(baseline) ? baseline : 0;

    const labeled = [
      text.match(new RegExp('\\b' + OCR_ODO_LABEL + '\\s*[:\\.]?\\s*(\\d{5,6})\\b')),
      text.match(new RegExp('\\b(\\d{5,6})\\s*' + OCR_ODO_LABEL + '\\b'))
    ];
    for (const match of labeled) {
      if (!match) continue;
      const val = parseInt(match[1], 10);
      if (Number.isFinite(val) && val > 0) return val;
    }

    const matches = [...text.matchAll(/\b(\d{5,6})\b/g)];
    for (const match of matches) {
      const val = parseInt(match[1], 10);
      if (val >= highest && val < highest + windowKm) return val;
    }
    return null;
  }

  function extractOcrMaintCost(normalizedText) {
    const text = String(normalizedText || '').toUpperCase();
    const labeled = text.match(new RegExp(
      OCR_PRICE_LABEL + '\\s*[:\\.]?\\s*(\\d{1,3}(?:[.\\s]\\d{3})+|\\d{3,7})\\b'
    ));
    if (!labeled) return null;
    const amount = parseChileanMoney(labeled[1]);
    return amount > 0 ? amount : null;
  }

  function extractOcrDate(normalizedText) {
    const text = String(normalizedText || '');
    const re = /\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})\b/g;
    let match;
    while ((match = re.exec(text))) {
      let day = match[1];
      let month = match[2];
      let year = match[3];
      if (year.length === 2) year = '20' + year;
      const iso = toIsoCalendarDate(year, month, day);
      if (iso) return iso;
    }
    return '';
  }

  return {
    preprocessReceiptImage,
    detectFuelStation,
    parseChileanMoney,
    extractOcrPrice,
    extractOcrLiters,
    extractOcrOdometer,
    extractOcrMaintCost,
    extractOcrDate
  };
});
