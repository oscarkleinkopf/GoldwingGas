/* GoldwingGas — fechas locales, odómetro 0 y parser CSV (browser + Node). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GoldwingDateCsv = api;
    root.formatLocalIsoDate = api.formatLocalIsoDate;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const BUILTIN_CSV_TEMPLATE =
    'Fecha;Kilometraje;Litros;Costo;Tipo;Notas\n' +
    '2026-05-15;45150;15.2;16500;Turismo;Carga inicial\n' +
    '2026-05-28;45360;14.8;16100;Ciudad;Ruta urbana\n' +
    '2026-06-10;45610;16.5;18000;Autopista;Viaje a Vina';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /** YYYY-MM-DD from the local calendar fields of `date` (no UTC conversion). */
  function formatLocalIsoDate(date) {
    const d = date instanceof Date ? date : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  /** Calendar arithmetic on a YYYY-MM-DD string, kept in UTC so the day never shifts. */
  function addIsoDays(iso, days) {
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return '';
    d.setUTCDate(d.getUTCDate() + days);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }

  function formatIsoDateUtc(iso, locale, options) {
    if (!iso) return '';
    const raw = String(iso).trim();
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const date = match
      ? new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`)
      : new Date(raw);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(locale || 'es-ES', Object.assign({ timeZone: 'UTC' }, options || {}));
  }

  /**
   * True only when year/month/day form a real calendar day.
   * Uses UTC round-trip so Date rollover cannot accept 2026-02-30 or 2026-02-29.
   */
  function isValidCalendarDate(iso) {
    if (typeof iso !== 'string') return false;
    const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
    const dt = new Date(Date.UTC(year, month - 1, day));
    return dt.getUTCFullYear() === year
      && (dt.getUTCMonth() + 1) === month
      && dt.getUTCDate() === day;
  }

  function toIsoCalendarDate(year, month, day) {
    const y = String(year == null ? '' : year).trim();
    const m = String(month == null ? '' : month).trim();
    const d = String(day == null ? '' : day).trim();
    if (!/^\d{4}$/.test(y) || !/^\d{1,2}$/.test(m) || !/^\d{1,2}$/.test(d)) return '';
    const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return isValidCalendarDate(iso) ? iso : '';
  }

  function parseExcelDate(rawDate) {
    if (!rawDate) return '';
    const dateStr = String(rawDate).trim();

    let match = dateStr.match(/^(\d{4})[\-\/](\d{1,2})[\-\/](\d{1,2})/);
    if (match) {
      return toIsoCalendarDate(match[1], match[2], match[3]);
    }

    match = dateStr.match(/^(\d{1,2})[\-\/](\d{1,2})[\-\/](\d{2,4})/);
    if (match) {
      let day = match[1];
      let month = match[2];
      let year = match[3];
      if (year.length === 2) year = '20' + year;
      return toIsoCalendarDate(year, month, day);
    }

    const months = {
      jan: '01', ene: '01',
      feb: '02',
      mar: '03',
      apr: '04', abr: '04',
      may: '05',
      jun: '06',
      jul: '07',
      aug: '08', ago: '08',
      sep: '09',
      oct: '10',
      nov: '11',
      dec: '12', dic: '12'
    };

    match = dateStr.match(/^(\d{1,2})[\s\-\/]([a-zA-Z]{3,4})[\s\-\/](\d{2,4})/i);
    if (match) {
      const day = match[1].padStart(2, '0');
      const monthName = match[2].toLowerCase().substring(0, 3);
      let year = match[3];
      if (year.length === 2) year = '20' + year;
      const month = months[monthName];
      if (month) return toIsoCalendarDate(year, month, day);
    }

    const isoPrefix = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoPrefix && !isValidCalendarDate(`${isoPrefix[1]}-${isoPrefix[2]}-${isoPrefix[3]}`)) {
      return '';
    }

    try {
      const d = new Date(dateStr);
      if (!Number.isNaN(d.getTime())) {
        const iso = formatLocalIsoDate(d);
        return isValidCalendarDate(iso) ? iso : '';
      }
    } catch (e) { /* ignore */ }

    return '';
  }

  function isZeroOdometer(odometer) {
    return Number(odometer) === 0;
  }

  function isSeedLog(log) {
    return !!(log && log.isSeed === true);
  }

  function odometerSortValue(log) {
    const n = Number(log && log.odometer);
    return Number.isFinite(n) ? n : 0;
  }

  /** Chronological order; same calendar day ties break by odometer ascending (0 / missing first). */
  function compareFuelLogsByDateThenOdo(a, b) {
    const dateCmp = String((a && a.date) || '').localeCompare(String((b && b.date) || ''));
    if (dateCmp !== 0) return dateCmp;
    return odometerSortValue(a) - odometerSortValue(b);
  }

  function sortFuelLogsChronologically(logs) {
    return (Array.isArray(logs) ? logs : []).slice().sort(compareFuelLogsByDateThenOdo);
  }

  /**
   * km/L between consecutive positive-odometer fill-ups.
   * Intermediate odometer === 0 fill-ups contribute their liters to the denominator.
   * Seed rows are skipped. Mutates `efficiency` on each log.
   */
  function applyFuelLogEfficiencies(fuelLogs, initialOdo) {
    const logs = Array.isArray(fuelLogs) ? fuelLogs : [];
    const initial = parseInt(initialOdo, 10) || 0;
    let totalEfficiencySum = 0;
    let efficiencyCounts = 0;

    for (let i = 0; i < logs.length; i++) {
      const log = logs[i];
      if (!log) continue;
      if (isSeedLog(log)) {
        log.efficiency = null;
        continue;
      }

      const currentOdoVal = Number(log.odometer);
      if (!(currentOdoVal > 0)) {
        log.efficiency = null;
        continue;
      }

      let prevOdo = initial;
      let intermediateLiters = 0;
      for (let j = i - 1; j >= 0; j--) {
        const prev = logs[j];
        if (!prev || isSeedLog(prev)) continue;
        const prevOdoVal = Number(prev.odometer);
        if (prevOdoVal > 0) {
          prevOdo = prevOdoVal;
          break;
        }
        const extra = parseFloat(prev.liters);
        if (Number.isFinite(extra) && extra > 0) intermediateLiters += extra;
      }

      if (prevOdo === 0) {
        log.efficiency = null;
        continue;
      }

      const dist = currentOdoVal - prevOdo;
      const litersUsed = parseFloat(log.liters) + intermediateLiters;
      if (dist > 0 && litersUsed > 0) {
        const eff = dist / litersUsed;
        log.efficiency = eff;
        totalEfficiencySum += eff;
        efficiencyCounts += 1;
      } else {
        log.efficiency = null;
      }
    }

    return { totalEfficiencySum, efficiencyCounts };
  }

  /** `odometer: 0` is allowed even when initialOdo > 0. */
  function odometerViolatesInitial(odometer, initialOdo) {
    const odo = Number(odometer);
    const initial = parseInt(initialOdo, 10) || 0;
    if (!Number.isFinite(odo)) return false;
    if (odo === 0) return false;
    return odo < initial;
  }

  function nonNegativeDistance(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return 0;
    return n;
  }

  function computeTotalDistance(fuelLogs, maintLogs, initialOdo) {
    const initial = parseInt(initialOdo, 10) || 0;
    const fuels = Array.isArray(fuelLogs) ? fuelLogs : [];
    const maints = Array.isArray(maintLogs) ? maintLogs : [];
    let totalDist = 0;

    if (fuels.length > 0) {
      const nonZeroOdos = fuels.map((l) => Number(l.odometer)).filter((o) => o > 0);
      const minFuelOdo = nonZeroOdos.length > 0 ? Math.min(...nonZeroOdos) : initial;
      const maxFuelOdoVal = Math.max(...fuels.map((l) => Number(l.odometer) || 0));
      if (minFuelOdo > initial && initial > 0) {
        totalDist = maxFuelOdoVal - initial;
      } else {
        totalDist = maxFuelOdoVal - minFuelOdo;
      }
    } else if (maints.length > 0) {
      const nonZeroMaintOdos = maints.map((l) => Number(l.odometer)).filter((o) => o > 0);
      const currentOdo = nonZeroMaintOdos.length > 0 ? Math.max(...nonZeroMaintOdos, initial) : initial;
      totalDist = currentOdo - initial;
    }

    return nonNegativeDistance(totalDist);
  }

  function gpsEfficiencyForLog(log, ride) {
    if (!log || !ride) return { gpsKm: null, gpsEfficiency: null };
    const liters = parseFloat(log.liters);
    const km = Number(ride.distanceKm);
    if (km > 0 && liters > 0) {
      return { gpsKm: km, gpsEfficiency: km / liters };
    }
    return { gpsKm: null, gpsEfficiency: null };
  }

  function applyGpsEfficiency(log, ride) {
    const gps = gpsEfficiencyForLog(log, ride);
    if (log) {
      log.gpsKm = gps.gpsKm;
      log.gpsEfficiency = gps.gpsEfficiency;
    }
    return gps;
  }

  /**
   * Average L/100km by riding style.
   * Skips odometer 0 and logs whose efficiency is null / non-positive.
   */
  function efficiencyByStyleAverages(fuelLogs, initialOdo, styles) {
    const styleList = Array.isArray(styles) && styles.length
      ? styles
      : ['Turismo', 'Ciudad', 'Autopista', 'Deportivo'];
    const dataMap = {};
    styleList.forEach((style) => { dataMap[style] = []; });

    const initial = parseInt(initialOdo, 10) || 0;
    const usable = (Array.isArray(fuelLogs) ? fuelLogs : [])
      .filter((log) => log && Number(log.odometer) > 0)
      .slice()
      .sort((a, b) => Number(a.odometer) - Number(b.odometer));

    for (let i = 0; i < usable.length; i++) {
      const curr = usable[i];
      const hasEfficiency = Object.prototype.hasOwnProperty.call(curr, 'efficiency');
      if (hasEfficiency && (curr.efficiency == null || !(Number(curr.efficiency) > 0))) {
        continue;
      }

      let consumption = null;
      if (Number(curr.efficiency) > 0) {
        consumption = (100 / Number(curr.efficiency));
      } else {
        let prevOdo = initial;
        for (let j = i - 1; j >= 0; j--) {
          if (Number(usable[j].odometer) > 0) {
            prevOdo = Number(usable[j].odometer);
            break;
          }
        }
        const distance = Number(curr.odometer) - prevOdo;
        if (distance > 0 && Number(curr.liters) > 0) {
          consumption = (Number(curr.liters) / distance) * 100;
        }
      }

      if (consumption == null || !Number.isFinite(consumption)) continue;
      const style = curr.type || 'Turismo';
      if (dataMap[style]) dataMap[style].push(consumption);
    }

    return styleList.map((style) => {
      const arr = dataMap[style];
      if (arr && arr.length > 0) {
        const sum = arr.reduce((a, b) => a + b, 0);
        return parseFloat((sum / arr.length).toFixed(1));
      }
      return 0;
    });
  }

  function detectCsvSeparator(headerLine) {
    const header = String(headerLine || '');
    if (header.includes('\t')) return '\t';
    if (header.includes(',')) {
      if (header.includes(';')) return ';';
      return ',';
    }
    return ';';
  }

  function splitCsvLine(line, sep) {
    const fields = [];
    const s = String(line == null ? '' : line);
    const delimiter = sep || ',';
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inQuotes) {
        if (ch === '"') {
          if (s[i + 1] === '"') {
            current += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          current += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        fields.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    fields.push(current.trim());
    return fields;
  }

  function parseCsvRecords(text, sep) {
    const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    const rows = [];
    let current = '';
    let inQuotes = false;
    const lines = [];

    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (ch === '"') {
        if (inQuotes && src[i + 1] === '"') {
          current += '""';
          i += 1;
          continue;
        }
        inQuotes = !inQuotes;
        current += ch;
        continue;
      }
      if (!inQuotes && (ch === '\n' || ch === '\r')) {
        if (ch === '\r' && src[i + 1] === '\n') i += 1;
        lines.push(current);
        current = '';
        continue;
      }
      current += ch;
    }
    if (current.length) lines.push(current);

    const delimiter = sep || detectCsvSeparator(lines.find((l) => l.trim()) || '');
    lines.forEach((line) => {
      if (!String(line).trim()) return;
      rows.push(splitCsvLine(line, delimiter));
    });
    return { rows, sep: delimiter };
  }

  /**
   * Chilean / mixed numeric parser:
   * "45.150" → 45150, "15,2" / "15.2" → 15.2, "$16.500" → 16500.
   */
  function parseLocaleNumber(raw) {
    if (raw == null) return NaN;
    let s = String(raw).trim();
    if (!s) return NaN;
    s = s.replace(/[^\d.,\-]/g, '');
    if (!s || s === '-' || s === '.' || s === ',' || s === '-.' || s === '-,') return NaN;

    const negative = s.startsWith('-');
    if (negative) s = s.slice(1);

    const hasComma = s.includes(',');
    const hasDot = s.includes('.');
    let normalized = s;

    if (hasComma && hasDot) {
      const lastComma = s.lastIndexOf(',');
      const lastDot = s.lastIndexOf('.');
      if (lastComma > lastDot) {
        normalized = s.replace(/\./g, '').replace(',', '.');
      } else {
        normalized = s.replace(/,/g, '');
      }
    } else if (hasComma) {
      const parts = s.split(',');
      if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
        normalized = `${parts[0]}.${parts[1]}`;
      } else if (parts.length > 1 && parts.slice(1).every((p) => p.length === 3)) {
        normalized = parts.join('');
      } else {
        normalized = s.replace(',', '.');
      }
    } else if (hasDot) {
      const parts = s.split('.');
      if (parts.length > 2) {
        normalized = parts.join('');
      } else if (parts.length === 2 && parts[1].length === 3 && parts[0].length > 0) {
        // Chilean thousands: 45.150 / 16.500
        normalized = parts[0] + parts[1];
      }
    }

    const n = Number(normalized);
    if (!Number.isFinite(n)) return NaN;
    return negative ? -n : n;
  }

  function parseCsvOdometer(raw) {
    if (raw == null) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    const n = parseLocaleNumber(trimmed);
    if (!Number.isFinite(n)) return null;
    return Math.round(n);
  }

  /**
   * Liters are small fuel quantities. "15.200" / "15,200" mean 15.2 L,
   * not Chilean thousands. Odometer/cost keep parseLocaleNumber thousands.
   */
  function parseCsvLiters(raw) {
    if (raw == null) return NaN;
    const original = String(raw).trim();
    if (!original) return NaN;

    const stripped = original.replace(/[^\d.,\-]/g, '');
    const decimalMatch = stripped.match(/^(-?)(\d+)[.,](\d{1,3})$/);
    if (decimalMatch) {
      const intPart = decimalMatch[2];
      const intValue = Number(intPart);
      if (intPart.length > 0 && Number.isFinite(intValue) && intValue < 100) {
        const n = Number(`${decimalMatch[1]}${intPart}.${decimalMatch[3]}`);
        if (Number.isFinite(n)) return n;
      }
    }

    return parseLocaleNumber(raw);
  }

  function parseCsvCost(raw) {
    const n = parseLocaleNumber(raw);
    if (!Number.isFinite(n)) return NaN;
    return Math.round(n);
  }

  function headerIndex(headers, keys) {
    return headers.findIndex((h) => keys.some((k) => h.includes(k)));
  }

  function parseFuelCsv(text) {
    const parsed = parseCsvRecords(text);
    const rows = parsed.rows;
    if (rows.length < 2) {
      return { ok: false, reason: 'empty', rows: [], errorCount: 0, sep: parsed.sep };
    }

    const headers = rows[0].map((h) => String(h || '').trim().toLowerCase().replace(/"/g, ''));
    const dateIdx = headerIndex(headers, ['fech', 'date']);
    const odoIdx = headerIndex(headers, ['kilomet', 'odo', 'read', 'km']);
    const litersIdx = headerIndex(headers, ['litr', 'cant', 'vol', 'add']);
    const costIdx = headerIndex(headers, ['cost', 'tot', 'prec', 'val']);
    const typeIdx = headerIndex(headers, ['tipo', 'modo', 'style']);
    const notesIdx = headerIndex(headers, ['not', 'coment', 'detall']);

    if (dateIdx === -1 || odoIdx === -1 || litersIdx === -1 || costIdx === -1) {
      return { ok: false, reason: 'headers', rows: [], errorCount: rows.length - 1, sep: parsed.sep };
    }

    const out = [];
    let errorCount = 0;
    const minCols = Math.max(dateIdx, odoIdx, litersIdx, costIdx) + 1;

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (row.length < minCols) {
        errorCount += 1;
        continue;
      }
      const parsedDate = parseExcelDate(row[dateIdx]);
      const odometer = parseCsvOdometer(row[odoIdx]);
      const liters = parseCsvLiters(row[litersIdx]);
      const cost = parseCsvCost(row[costIdx]);
      if (!parsedDate || odometer == null || !Number.isFinite(odometer) || Number.isNaN(liters) || Number.isNaN(cost)) {
        errorCount += 1;
        continue;
      }
      if (odometer < 0 || liters <= 0 || cost <= 0) {
        errorCount += 1;
        continue;
      }
      out.push({
        date: parsedDate,
        odometer,
        liters,
        cost,
        type: typeIdx !== -1 && row[typeIdx] ? row[typeIdx] : 'Turismo',
        notes: notesIdx !== -1 && row[notesIdx] ? row[notesIdx] : ''
      });
    }

    return { ok: true, reason: null, rows: out, errorCount, sep: parsed.sep };
  }

  function dedupeFuelCsvRows(existingLogs, incomingRows) {
    const existingOdos = new Set(
      (Array.isArray(existingLogs) ? existingLogs : [])
        .filter((l) => l && !isSeedLog(l))
        .map((l) => parseInt(l.odometer, 10))
    );
    const accepted = [];
    let duplicateCount = 0;

    (Array.isArray(incomingRows) ? incomingRows : []).forEach((row) => {
      const odometer = Number(row.odometer);
      if (odometer > 0 && existingOdos.has(odometer)) {
        duplicateCount += 1;
        return;
      }
      accepted.push(row);
      if (odometer > 0) existingOdos.add(odometer);
    });

    return { accepted, duplicateCount };
  }

  return {
    BUILTIN_CSV_TEMPLATE,
    formatLocalIsoDate,
    addIsoDays,
    formatIsoDateUtc,
    isValidCalendarDate,
    toIsoCalendarDate,
    parseExcelDate,
    isZeroOdometer,
    isSeedLog,
    odometerSortValue,
    compareFuelLogsByDateThenOdo,
    sortFuelLogsChronologically,
    applyFuelLogEfficiencies,
    odometerViolatesInitial,
    nonNegativeDistance,
    computeTotalDistance,
    gpsEfficiencyForLog,
    applyGpsEfficiency,
    efficiencyByStyleAverages,
    detectCsvSeparator,
    splitCsvLine,
    parseCsvRecords,
    parseLocaleNumber,
    parseCsvOdometer,
    parseCsvLiters,
    parseCsvCost,
    parseFuelCsv,
    dedupeFuelCsvRows
  };
});
