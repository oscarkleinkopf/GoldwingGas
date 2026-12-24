/* GoldwingGas — tarjeta PNG del resumen anual (browser + Node). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GoldwingYearSummaryCard = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const CARD_WIDTH = 1080;
  const CARD_HEIGHT = 1350;
  const FONT_WAIT_MS = 1500;
  const BRAND = 'GOLDWINGGAS';

  const COPY = {
    es: {
      locale: 'es-ES',
      title: function (year) { return 'Resumen ' + year; },
      liters: 'Litros',
      cost: 'Gasto total',
      km: 'Kilómetros',
      fillupsOne: '1 carga',
      fillups: function (count) { return count + ' cargas'; },
      avgPrice: function (price) { return price + '/L promedio'; },
      gpxOne: function (km) { return 'GPX ' + km + ' km · 1 viaje'; },
      gpx: function (km, count) { return 'GPX ' + km + ' km · ' + count + ' viajes'; }
    },
    en: {
      locale: 'en-US',
      title: function (year) { return 'Summary ' + year; },
      liters: 'Liters',
      cost: 'Total spend',
      km: 'Kilometers',
      fillupsOne: '1 fill-up',
      fillups: function (count) { return count + ' fill-ups'; },
      avgPrice: function (price) { return price + '/L average'; },
      gpxOne: function (km) { return 'GPX ' + km + ' km · 1 ride'; },
      gpx: function (km, count) { return 'GPX ' + km + ' km · ' + count + ' rides'; }
    }
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatLocalIsoDate(date) {
    const d = date instanceof Date ? date : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function delay(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function resolveLang(lang) {
    return lang === 'en' ? 'en' : 'es';
  }

  function copyFor(lang) {
    return COPY[resolveLang(lang)];
  }

  function finiteNumber(value) {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function formatGrouped(value, fractionDigits, locale) {
    const digits = Number.isInteger(fractionDigits) ? fractionDigits : 0;
    return Number(value).toLocaleString(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      useGrouping: true
    });
  }

  function missingMetric(value) {
    return value === null || value === undefined || value === '';
  }

  function formatLiters(liters, locale) {
    if (missingMetric(liters)) return '—';
    const n = finiteNumber(liters);
    if (n === null || n <= 0) return '—';
    return formatGrouped(n, 1, locale) + ' L';
  }

  function formatCost(cost, currency, locale) {
    if (missingMetric(cost)) return '—';
    const n = finiteNumber(cost);
    if (n === null || n < 0) return '—';
    const symbol = currency || '$';
    return symbol + formatGrouped(Math.round(n), 0, locale);
  }

  function formatKm(km, locale) {
    if (missingMetric(km)) return '—';
    const n = finiteNumber(km);
    if (n === null || n < 0) return '—';
    return formatGrouped(Math.round(n), 0, locale) + ' km';
  }

  function resolveBikeName(settings) {
    if (!settings || typeof settings !== 'object') return '';
    const raw = settings.bikeName;
    if (typeof raw !== 'string') return '';
    return raw.trim();
  }

  function yearSummaryCardFilename(year) {
    const y = Number.isInteger(year) ? year : parseInt(year, 10);
    const token = Number.isInteger(y) ? String(y) : 'year';
    return 'goldwinggas-resumen-' + token + '.png';
  }

  function yearSummaryCardSignature(summary, options) {
    const src = summary && typeof summary === 'object' ? summary : {};
    const opts = options && typeof options === 'object' ? options : {};
    const settings = opts.settings && typeof opts.settings === 'object' ? opts.settings : {};
    const lang = resolveLang(opts.lang || settings.lang);
    const currency = opts.currency || settings.currency || '$';
    const bikeName = opts.bikeName != null ? String(opts.bikeName).trim() : resolveBikeName(settings);
    const generatedDate = opts.generatedDate || formatLocalIsoDate();
    return [
      src.year,
      src.hasData === true ? '1' : '0',
      src.fillups,
      src.totalLiters,
      src.totalCost,
      src.avgPricePerLiter,
      src.odometerKm,
      src.gpxKm,
      src.gpxRides,
      lang,
      currency,
      bikeName,
      generatedDate
    ].join('|');
  }

  function buildYearSummaryCardViewModel(summary, options) {
    const src = summary && typeof summary === 'object' ? summary : {};
    const opts = options && typeof options === 'object' ? options : {};
    const settings = opts.settings && typeof opts.settings === 'object' ? opts.settings : {};
    const lang = resolveLang(opts.lang || settings.lang);
    const copy = copyFor(lang);
    const locale = opts.locale || copy.locale;
    const currency = opts.currency || settings.currency || '$';
    const year = Number.isInteger(src.year) ? src.year : parseInt(src.year, 10);
    const yearLabel = Number.isInteger(year) ? year : '';
    const fillups = Number(src.fillups) || 0;
    const gpxRides = Number(src.gpxRides) || 0;
    const bikeName = opts.bikeName != null ? String(opts.bikeName).trim() : resolveBikeName(settings);
    const generatedDate = opts.generatedDate || formatLocalIsoDate();

    let avgPriceText = null;
    if (src.avgPricePerLiter != null && finiteNumber(src.avgPricePerLiter) !== null) {
      avgPriceText = copy.avgPrice(formatCost(src.avgPricePerLiter, currency, locale));
    }

    let gpxText = null;
    if (gpxRides > 0) {
      const gpxKm = finiteNumber(src.gpxKm);
      const kmLabel = formatGrouped(gpxKm !== null && gpxKm > 0 ? gpxKm : 0, 1, locale);
      gpxText = gpxRides === 1 ? copy.gpxOne(kmLabel) : copy.gpx(kmLabel, gpxRides);
    }

    return {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      lang: lang,
      locale: locale,
      year: Number.isInteger(year) ? year : null,
      brand: BRAND,
      title: copy.title(yearLabel),
      bikeName: bikeName,
      litersLabel: copy.liters,
      litersValue: formatLiters(src.totalLiters, locale),
      costLabel: copy.cost,
      costValue: fillups > 0 ? formatCost(src.totalCost, currency, locale) : '—',
      kmLabel: copy.km,
      kmValue: formatKm(src.odometerKm, locale),
      fillupsText: fillups > 0
        ? (fillups === 1 ? copy.fillupsOne : copy.fillups(fillups))
        : (lang === 'en' ? 'No fill-ups' : 'Sin cargas'),
      avgPriceText: avgPriceText,
      gpxText: gpxText,
      generatedDate: generatedDate,
      hasData: src.hasData === true,
      filename: yearSummaryCardFilename(year)
    };
  }

  function waitForFonts(timeoutMs) {
    const timeout = Number.isFinite(timeoutMs) ? timeoutMs : FONT_WAIT_MS;
    if (typeof document === 'undefined' || !document.fonts || !document.fonts.ready) {
      return Promise.resolve();
    }
    return Promise.race([
      Promise.resolve(document.fonts.ready).catch(function () {}),
      delay(timeout)
    ]);
  }

  function pathRoundRect(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, w, h, r) {
    pathRoundRect(ctx, x, y, w, h, r);
    ctx.fill();
  }

  function strokeRoundRect(ctx, x, y, w, h, r) {
    pathRoundRect(ctx, x, y, w, h, r);
    ctx.stroke();
  }

  function fitFontSize(ctx, text, maxWidth, startSize, minSize, family, weight) {
    let size = startSize;
    const label = String(text || '');
    while (size > minSize) {
      ctx.font = (weight || '700') + ' ' + size + 'px ' + family;
      if (ctx.measureText(label).width <= maxWidth) return size;
      size -= 2;
    }
    ctx.font = (weight || '700') + ' ' + minSize + 'px ' + family;
    return minSize;
  }

  function measureChipLineWidth(chips, measureWidth, gap, separator) {
    const list = Array.isArray(chips) ? chips : [];
    if (!list.length) return 0;
    let width = 0;
    list.forEach(function (chip, index) {
      if (index > 0) width += gap + separator + gap;
      width += measureWidth(String(chip || ''));
    });
    return width;
  }

  function layoutYearSummaryCardStrip(chips, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const list = (Array.isArray(chips) ? chips : []).filter(function (chip) {
      return chip != null && String(chip) !== '';
    }).map(function (chip) { return String(chip); });
    const maxWidth = Number.isFinite(opts.maxWidth) ? opts.maxWidth : 872;
    const startSize = Number.isFinite(opts.startSize) ? opts.startSize : 26;
    const minSize = Number.isFinite(opts.minSize) ? opts.minSize : 16;
    const gap = Number.isFinite(opts.gap) ? opts.gap : 18;
    const separator = Number.isFinite(opts.separator) ? opts.separator : 8;
    const measureAt = typeof opts.measureWidth === 'function'
      ? opts.measureWidth
      : function (text, size) { return String(text || '').length * size * 0.56; };

    function measureLine(line, size) {
      return measureChipLineWidth(line, function (text) {
        return measureAt(text, size);
      }, gap, separator);
    }

    function fits(lines, size) {
      return lines.every(function (line) {
        return measureLine(line, size) <= maxWidth;
      });
    }

    let size = startSize;
    let lines = [list];
    while (size >= minSize) {
      if (fits([list], size)) {
        return { lines: [list], fontSize: size, wrapped: false, maxWidth: maxWidth };
      }
      size -= 2;
    }

    size = startSize;
    if (list.length >= 2) {
      const firstCount = list.length === 3 ? 2 : Math.ceil(list.length / 2);
      lines = [list.slice(0, firstCount), list.slice(firstCount)];
    } else {
      lines = [list];
    }

    while (size >= minSize) {
      if (fits(lines, size)) {
        return { lines: lines, fontSize: size, wrapped: lines.length > 1, maxWidth: maxWidth };
      }
      size -= 2;
    }

    return { lines: lines, fontSize: minSize, wrapped: lines.length > 1, maxWidth: maxWidth };
  }

  function drawCard(ctx, view) {
    const w = CARD_WIDTH;
    const h = CARD_HEIGHT;
    const displayFont = 'Orbitron, "Share Tech Mono", sans-serif';
    const bodyFont = 'Montserrat, sans-serif';

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#12161a');
    bg.addColorStop(0.45, '#0b0d0e');
    bg.addColorStop(1, '#070809');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * 0.5, 180, 40, w * 0.5, 180, 520);
    glow.addColorStop(0, 'rgba(255, 179, 0, 0.16)');
    glow.addColorStop(1, 'rgba(255, 179, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, 640);

    ctx.strokeStyle = 'rgba(255, 179, 0, 0.35)';
    ctx.lineWidth = 3;
    strokeRoundRect(ctx, 28, 28, w - 56, h - 56, 36);

    ctx.fillStyle = '#ffb300';
    fillRoundRect(ctx, 72, 78, 268, 52, 26);
    ctx.fillStyle = '#0b0d0e';
    ctx.font = '700 22px ' + displayFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(view.brand, 206, 104);

    ctx.fillStyle = '#e1e8ed';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const titleSize = fitFontSize(ctx, view.title, w - 144, 64, 36, displayFont, '700');
    ctx.font = '700 ' + titleSize + 'px ' + displayFont;
    ctx.fillText(view.title, 72, 210);

    if (view.bikeName) {
      ctx.fillStyle = '#8899a6';
      const bikeSize = fitFontSize(ctx, view.bikeName, w - 144, 28, 18, bodyFont, '600');
      ctx.font = '600 ' + bikeSize + 'px ' + bodyFont;
      ctx.fillText(view.bikeName, 72, 258);
    }

    ctx.fillStyle = '#ffb300';
    ctx.fillRect(72, view.bikeName ? 286 : 246, 160, 6);

    const tiles = [
      { label: view.litersLabel, value: view.litersValue },
      { label: view.costLabel, value: view.costValue },
      { label: view.kmLabel, value: view.kmValue }
    ];
    const tileTop = view.bikeName ? 330 : 292;
    const tileH = 196;
    const tileGap = 22;
    tiles.forEach(function (tile, index) {
      const y = tileTop + index * (tileH + tileGap);
      ctx.fillStyle = 'rgba(20, 23, 26, 0.92)';
      fillRoundRect(ctx, 72, y, w - 144, tileH, 24);
      ctx.strokeStyle = 'rgba(255, 179, 0, 0.28)';
      ctx.lineWidth = 2;
      strokeRoundRect(ctx, 72, y, w - 144, tileH, 24);

      ctx.fillStyle = '#ffb300';
      ctx.fillRect(72, y + 28, 8, tileH - 56);

      ctx.fillStyle = '#8899a6';
      ctx.font = '700 26px ' + bodyFont;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(String(tile.label).toUpperCase(), 112, y + 62);

      ctx.fillStyle = '#ffb300';
      const valueSize = fitFontSize(ctx, tile.value, w - 220, 72, 36, displayFont, '700');
      ctx.font = '700 ' + valueSize + 'px ' + displayFont;
      ctx.fillText(tile.value, 112, y + 148);
    });

    const stripY = tileTop + 3 * (tileH + tileGap) + 8;
    const stripH = 118;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    fillRoundRect(ctx, 72, stripY, w - 144, stripH, 20);

    const chips = [view.fillupsText];
    if (view.avgPriceText) chips.push(view.avgPriceText);
    if (view.gpxText) chips.push(view.gpxText);

    const stripInnerLeft = 104;
    const stripInnerRight = w - 104;
    const stripMaxWidth = stripInnerRight - stripInnerLeft;
    const layout = layoutYearSummaryCardStrip(chips, {
      maxWidth: stripMaxWidth,
      startSize: 26,
      minSize: 16,
      measureWidth: function (text, size) {
        ctx.font = '600 ' + size + 'px ' + bodyFont;
        return ctx.measureText(String(text || '')).width;
      }
    });

    ctx.fillStyle = '#e1e8ed';
    ctx.font = '600 ' + layout.fontSize + 'px ' + bodyFont;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lineCount = layout.lines.length;
    layout.lines.forEach(function (line, lineIndex) {
      const chipY = lineCount === 1
        ? stripY + (stripH / 2)
        : stripY + 38 + lineIndex * 42;
      const lineWidth = measureChipLineWidth(line, function (text) {
        ctx.font = '600 ' + layout.fontSize + 'px ' + bodyFont;
        return ctx.measureText(String(text || '')).width;
      }, 18, 8);
      let chipX = stripInnerLeft + Math.max(0, (stripMaxWidth - lineWidth) / 2);
      line.forEach(function (chip, index) {
        if (index > 0) {
          ctx.fillStyle = '#ffb300';
          ctx.beginPath();
          ctx.arc(chipX + 8, chipY, 4, 0, Math.PI * 2);
          ctx.fill();
          chipX += 28;
          ctx.fillStyle = '#e1e8ed';
        }
        ctx.font = '600 ' + layout.fontSize + 'px ' + bodyFont;
        ctx.fillText(chip, chipX, chipY);
        chipX += ctx.measureText(chip).width + 18;
      });
    });

    ctx.fillStyle = '#8899a6';
    ctx.font = '600 24px ' + bodyFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(view.generatedDate, w / 2, h - 78);
  }

  function dataUrlToPngBlob(dataUrl) {
    const raw = String(dataUrl || '');
    const comma = raw.indexOf(',');
    const payload = comma >= 0 ? raw.slice(comma + 1) : raw;
    const binary = typeof atob === 'function' ? atob(payload) : '';
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: 'image/png' });
  }

  function canvasToPngBlob(canvas) {
    return new Promise(function (resolve, reject) {
      function fallback() {
        try {
          if (typeof canvas.toDataURL !== 'function') {
            reject(new Error('PNG export unavailable'));
            return;
          }
          resolve(dataUrlToPngBlob(canvas.toDataURL('image/png')));
        } catch (err) {
          reject(err);
        }
      }

      if (typeof canvas.toBlob !== 'function') {
        fallback();
        return;
      }

      try {
        canvas.toBlob(function (blob) {
          if (blob) {
            resolve(blob);
            return;
          }
          fallback();
        }, 'image/png');
      } catch (err) {
        fallback();
      }
    });
  }

  function createCanvas(options) {
    if (options && options.canvas) return options.canvas;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      return document.createElement('canvas');
    }
    throw new Error('Canvas unavailable');
  }

  function canRenderYearSummaryCard(summary) {
    const src = summary && typeof summary === 'object' ? summary : {};
    const fillups = Number(src.fillups);
    return src.hasData === true && Number.isFinite(fillups) && fillups > 0;
  }

  async function renderYearSummaryCard(summary, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!canRenderYearSummaryCard(summary)) {
      throw new Error('Year summary card requires fuel records');
    }
    const view = buildYearSummaryCardViewModel(summary, opts);
    if (!opts.skipFontWait) {
      await waitForFonts(opts.fontTimeoutMs);
    }

    const canvas = createCanvas(opts);
    canvas.width = CARD_WIDTH;
    canvas.height = CARD_HEIGHT;
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    try {
      drawCard(ctx, view);
    } catch (err) {
      ctx.fillStyle = '#0b0d0e';
      ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
      ctx.fillStyle = '#ffb300';
      ctx.font = '700 48px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(view.title, CARD_WIDTH / 2, CARD_HEIGHT / 2);
    }

    return canvasToPngBlob(canvas);
  }

  return {
    CARD_WIDTH: CARD_WIDTH,
    CARD_HEIGHT: CARD_HEIGHT,
    FONT_WAIT_MS: FONT_WAIT_MS,
    formatLocalIsoDate: formatLocalIsoDate,
    yearSummaryCardFilename: yearSummaryCardFilename,
    yearSummaryCardSignature: yearSummaryCardSignature,
    buildYearSummaryCardViewModel: buildYearSummaryCardViewModel,
    resolveBikeName: resolveBikeName,
    layoutYearSummaryCardStrip: layoutYearSummaryCardStrip,
    waitForFonts: waitForFonts,
    canRenderYearSummaryCard: canRenderYearSummaryCard,
    renderYearSummaryCard: renderYearSummaryCard
  };
});
