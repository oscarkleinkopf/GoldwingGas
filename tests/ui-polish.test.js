'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const summary = require('../js/year-summary.js');
const card = require('../js/year-summary-card.js');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const styleCss = fs.readFileSync(path.join(root, 'style.css'), 'utf8');

function sliceFn(src, name) {
  const start = src.indexOf(`function ${name}`);
  assert.ok(start >= 0, `missing ${name}`);
  const end = src.indexOf('\nfunction ', start + 1);
  return src.slice(start, end > start ? end : undefined);
}

describe('maintenance card status classes', () => {
  it('maps yellow/red card severity onto CSS warning/danger bar rules', () => {
    const fn = sliceFn(appJs, 'updateMaintenanceStatus');
    assert.match(fn, /statusClass = 'red'/);
    assert.match(fn, /statusClass = 'yellow'/);
    assert.match(fn, /barClass = statusClass === 'red' \? 'danger'/);
    assert.match(fn, /statusClass === 'yellow' \? 'warning'/);
    assert.match(fn, /maint-bar\$\{barClass \? ' ' \+ barClass : ''\}/);
    assert.match(fn, /border-\$\{statusClass\}/);
    assert.match(fn, /tag-badge \$\{statusClass\}/);
    assert.match(styleCss, /\.maint-bar\.warning/);
    assert.match(styleCss, /\.maint-bar\.danger/);
    assert.match(styleCss, /\.maint-bar\.yellow/);
    assert.match(styleCss, /\.maint-bar\.red/);
    assert.match(styleCss, /\.border-yellow/);
    assert.match(styleCss, /\.border-red/);
    assert.match(styleCss, /\.tag-badge\.yellow/);
    assert.match(styleCss, /\.tag-badge\.red/);
    assert.match(styleCss, /\.lamp-lens\.yellow\.active/);
    assert.match(styleCss, /\.lamp-lens\.red\.active/);
  });
});

describe('year summary PNG card for maintenance-only years', () => {
  it('keeps the dashboard year visible but refuses an empty fuel PNG export', () => {
    const result = summary.computeYearSummary({
      fuelLogs: [],
      maintLogs: [{ id: 'm1', date: '2026-08-01', cost: 20000 }],
      rides: [],
      settings: { currency: '$', lang: 'es' }
    }, 2026);
    assert.equal(result.hasData, true);
    assert.equal(result.fillups, 0);
    assert.equal(summary.canExportYearSummaryCard(result), false);
    assert.equal(card.canRenderYearSummaryCard(result), false);
    assert.match(appJs, /function yearSummaryCanExportPng/);
    assert.match(appJs, /yearSummaryCanExportPng\(summary\)/);
    const slotFn = sliceFn(appJs, 'renderYearSummaryExportSlot');
    assert.match(slotFn, /yearSummaryCanExportPng\(summary\)/);
    const prepareFn = sliceFn(appJs, 'prepareYearSummaryCardExport');
    assert.match(prepareFn, /yearSummaryCanExportPng\(summary\)/);
  });
});

describe('accessible toast instead of alert fallback', () => {
  it('declares a polite live region and never falls back to alert from showToast/notifyUser', () => {
    assert.match(indexHtml, /id="app-toast"[^>]*role="status"[^>]*aria-live="polite"/);
    const toastFn = sliceFn(appJs, 'showToast');
    const notifyFn = sliceFn(appJs, 'notifyUser');
    const ensureFn = sliceFn(appJs, 'ensureAppToast');
    assert.match(ensureFn, /role', 'status'/);
    assert.match(ensureFn, /aria-live', 'polite'/);
    assert.equal(toastFn.includes('alert('), false);
    assert.equal(notifyFn.includes('alert('), false);
    assert.match(toastFn, /textContent/);
    assert.equal(toastFn.includes('innerHTML'), false);
    assert.match(styleCss, /\.app-toast/);
  });

  it('creates the toast node when the markup is missing instead of calling alert', () => {
    const created = [];
    const documentStub = {
      body: {
        appendChild(node) {
          created.push(node);
          documentStub._toast = node;
        }
      },
      getElementById(id) {
        return id === 'app-toast' ? documentStub._toast || null : null;
      },
      createElement() {
        return {
          id: '',
          className: '',
          hidden: true,
          textContent: '',
          attrs: {},
          classList: {
            _set: new Set(),
            add(name) { this._set.add(name); },
            remove() {}
          },
          setAttribute(name, value) { this.attrs[name] = value; },
          getAttribute(name) { return this.attrs[name]; }
        };
      }
    };
    const context = {
      document: documentStub,
      setTimeout: () => 1,
      clearTimeout() {},
      alert() { throw new Error('alert should not be used for toast fallback'); }
    };
    vm.runInNewContext(
      `${sliceFn(appJs, 'ensureAppToast')}\n${sliceFn(appJs, 'showToast')}\n${sliceFn(appJs, 'notifyUser')}\nnotifyUser('Guardado', 'success');`,
      context
    );
    assert.equal(created.length, 1);
    assert.equal(created[0].id, 'app-toast');
    assert.equal(created[0].attrs.role, 'status');
    assert.equal(created[0].attrs['aria-live'], 'polite');
    assert.equal(created[0].textContent, 'Guardado');
    assert.equal(created[0].hidden, false);
  });
});

describe('fuel note editing', () => {
  it('loads and saves the fuel notes field instead of dropping it', () => {
    assert.match(indexHtml, /id="fuel-notes"/);
    assert.match(indexHtml, /<label for="fuel-notes">Notas<\/label>/);
    const editStart = appJs.indexOf('window.editFuelLog');
    const editEnd = appJs.indexOf('window.deleteFuelLog', editStart);
    const editFn = appJs.slice(editStart, editEnd);
    assert.match(editFn, /fuel-notes/);
    assert.match(editFn, /log\.notes/);
    assert.match(appJs, /getElementById\('fuel-notes'\)/);
    assert.match(appJs, /notesEl \? String\(notesEl\.value \|\| ''\)\.trim\(\) : ''/);
    assert.match(appJs, /notes,/);
    assert.equal(appJs.includes('notes: (previous && previous.notes) || \'\''), false);
  });
});

describe('riding mode filter, currency maxlength, and form resets', () => {
  it('includes Deportivo in the fuel type filter and the riding mode selector', () => {
    const filter = indexHtml.slice(
      indexHtml.indexOf('id="fuel-filter-type"'),
      indexHtml.indexOf('id="btn-fuel-filter-clear"')
    );
    assert.match(filter, /value="Deportivo"/);
    assert.match(indexHtml, /id="fuel-type"[\s\S]*value="Deportivo"/);
    assert.match(appJs, /f\.type && log\.type !== f\.type/);
  });

  it('caps #settings-currency with maxlength consistent with save validation', () => {
    assert.match(indexHtml, /id="settings-currency"[^>]*maxlength="3"/);
    assert.equal(/id="settings-currency"[^>]*\smax="3"/.test(indexHtml), false);
    assert.match(appJs, /function normalizeCurrencySymbol/);
    const norm = sliceFn(appJs, 'normalizeCurrencySymbol');
    assert.match(norm, /slice\(0, 3\)/);
    assert.match(appJs, /normalizeCurrencySymbol\(document\.getElementById\('settings-currency'\)\.value\)/);
  });

  it('resets fuel and maintenance forms after cancel or successful save', () => {
    assert.match(appJs, /function resetFuelLogForm/);
    assert.match(appJs, /function resetMaintLogForm/);
    assert.match(appJs, /function closeFuelModal/);
    assert.match(appJs, /function closeMaintModal/);
    const closeFuel = sliceFn(appJs, 'closeFuelModal');
    const closeMaint = sliceFn(appJs, 'closeMaintModal');
    assert.match(closeFuel, /resetFuelLogForm\(\)/);
    assert.match(closeMaint, /resetMaintLogForm\(\)/);
    assert.match(appJs, /btn-cancel-fuel[\s\S]*closeFuelModal\(\)/);
    assert.match(appJs, /btn-cancel-maint[\s\S]*closeMaintModal\(\)/);
    assert.match(appJs, /closeFuelModal\(\);\s*\}\);/);
    assert.match(appJs, /closeMaintModal\(\);\s*\}\);/);
  });
});
