/* GoldwingGas — resumen anual de cargas reales, odómetro y GPX (browser + Node). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GoldwingYearSummary = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const ISO_DATE_RE = /^(\d{4})-\d{2}-\d{2}$/;

  function extractIsoYear(dateStr) {
    if (typeof dateStr !== 'string') return null;
    const match = dateStr.match(ISO_DATE_RE);
    if (!match) return null;
    const year = parseInt(match[1], 10);
    return Number.isInteger(year) ? year : null;
  }

  function localCalendarYear(now) {
    const d = now instanceof Date ? now : new Date();
    if (Number.isNaN(d.getTime())) return new Date().getFullYear();
    return d.getFullYear();
  }

  function isSeedEntry(entry) {
    return !!(entry && entry.isSeed === true);
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function finiteNumber(value) {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function positiveOdometer(value) {
    const n = finiteNumber(value);
    return n !== null && n > 0 ? n : null;
  }

  function nonSeedEntries(entries) {
    return asArray(entries).filter((entry) => entry && !isSeedEntry(entry));
  }

  function allEntriesAreSeedOrEmpty(state) {
    const src = state && typeof state === 'object' ? state : {};
    const groups = [src.fuelLogs, src.maintLogs, src.rides];
    let sawEntry = false;
    for (let g = 0; g < groups.length; g++) {
      const list = asArray(groups[g]);
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        if (!entry) continue;
        sawEntry = true;
        if (!isSeedEntry(entry)) return false;
      }
    }
    return sawEntry;
  }

  function emptyYearSummary(year) {
    return {
      year: Number.isInteger(year) ? year : null,
      fillups: 0,
      totalLiters: 0,
      totalCost: 0,
      avgPricePerLiter: null,
      odometerKm: null,
      baseOdo: null,
      maxOdoInYear: null,
      gpxKm: 0,
      gpxRides: 0,
      maintenanceCost: 0,
      maintenanceCount: 0,
      hasData: false
    };
  }

  function getAvailableSummaryYears(state, currentYear) {
    const yearNow = Number.isInteger(currentYear) ? currentYear : localCalendarYear();
    const years = new Set();
    if (Number.isInteger(yearNow)) years.add(yearNow);

    const collect = (entries) => {
      nonSeedEntries(entries).forEach((entry) => {
        const y = extractIsoYear(entry.date);
        if (y !== null) years.add(y);
      });
    };

    const src = state && typeof state === 'object' ? state : {};
    collect(src.fuelLogs);
    collect(src.rides);
    collect(src.maintLogs);

    return [...years].sort((a, b) => b - a);
  }

  function lastPriorOdometer(priorOdoLogs) {
    const sorted = priorOdoLogs.slice().sort((a, b) => {
      const da = String(a.date);
      const db = String(b.date);
      if (da !== db) return da < db ? -1 : 1;
      return a.odometer - b.odometer;
    });
    return sorted[sorted.length - 1].odometer;
  }

  function computeOdometerKm(nonSeedFuel, year) {
    const yearStart = `${year}-01-01`;
    const yearOdoLogs = [];
    const priorOdoLogs = [];

    nonSeedFuel.forEach((log) => {
      const odo = positiveOdometer(log.odometer);
      if (odo === null) return;
      const logYear = extractIsoYear(log.date);
      if (logYear === year) {
        yearOdoLogs.push({ date: log.date, odometer: odo });
        return;
      }
      if (logYear !== null && String(log.date) < yearStart) {
        priorOdoLogs.push({ date: log.date, odometer: odo });
      }
    });

    const maxOdoInYear = yearOdoLogs.length
      ? Math.max.apply(null, yearOdoLogs.map((row) => row.odometer))
      : null;

    let baseOdo = null;
    if (priorOdoLogs.length > 0) {
      baseOdo = lastPriorOdometer(priorOdoLogs);
    } else if (yearOdoLogs.length >= 2) {
      baseOdo = Math.min.apply(null, yearOdoLogs.map((row) => row.odometer));
    }

    let odometerKm = null;
    if (baseOdo !== null && maxOdoInYear !== null && maxOdoInYear >= baseOdo) {
      odometerKm = maxOdoInYear - baseOdo;
    }

    return { odometerKm, baseOdo, maxOdoInYear };
  }

  function computeYearSummary(state, year) {
    const targetYear = Number.isInteger(year) ? year : parseInt(year, 10);
    if (!Number.isInteger(targetYear)) return emptyYearSummary(null);

    const src = state && typeof state === 'object' ? state : {};
    if (src.isDemo === true || allEntriesAreSeedOrEmpty(src)) {
      return emptyYearSummary(targetYear);
    }

    const fuelLogs = nonSeedEntries(src.fuelLogs).filter(
      (log) => extractIsoYear(log.date) === targetYear
    );
    const rides = nonSeedEntries(src.rides).filter(
      (ride) => extractIsoYear(ride.date) === targetYear
    );
    const maintLogs = nonSeedEntries(src.maintLogs).filter(
      (log) => extractIsoYear(log.date) === targetYear
    );

    let totalLiters = 0;
    let totalCost = 0;
    fuelLogs.forEach((log) => {
      const liters = finiteNumber(log.liters);
      if (liters !== null && liters > 0) totalLiters += liters;
      const cost = finiteNumber(log.cost);
      if (cost !== null && cost >= 0) totalCost += cost;
    });

    const odo = computeOdometerKm(nonSeedEntries(src.fuelLogs), targetYear);

    let gpxKm = 0;
    rides.forEach((ride) => {
      const km = finiteNumber(ride.distanceKm);
      if (km !== null && km > 0) gpxKm += km;
    });

    let maintenanceCost = 0;
    maintLogs.forEach((log) => {
      const cost = finiteNumber(log.cost);
      if (cost !== null && cost >= 0) maintenanceCost += cost;
    });

    const fillups = fuelLogs.length;
    const gpxRides = rides.length;
    const maintenanceCount = maintLogs.length;

    return {
      year: targetYear,
      fillups,
      totalLiters,
      totalCost,
      avgPricePerLiter: totalLiters > 0 && totalCost > 0 ? totalCost / totalLiters : null,
      odometerKm: odo.odometerKm,
      baseOdo: odo.baseOdo,
      maxOdoInYear: odo.maxOdoInYear,
      gpxKm,
      gpxRides,
      maintenanceCost,
      maintenanceCount,
      hasData: fillups > 0 || gpxRides > 0 || maintenanceCount > 0
    };
  }

  function canExportYearSummaryCard(summary) {
    const src = summary && typeof summary === 'object' ? summary : {};
    const fillups = Number(src.fillups);
    return src.hasData === true && Number.isFinite(fillups) && fillups > 0;
  }

  return {
    extractIsoYear,
    localCalendarYear,
    getAvailableSummaryYears,
    computeYearSummary,
    emptyYearSummary,
    canExportYearSummaryCard
  };
});
