'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const honest = require('../js/honest-data.js');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const i18nJs = fs.readFileSync(path.join(root, 'js/i18n.js'), 'utf8');

function memoryPhotoStore(initial) {
  const photos = new Map(Object.entries(initial || {}));
  return {
    photos,
    async deletePhoto(id) {
      photos.delete(id);
    },
    has(id) {
      return photos.has(id);
    }
  };
}

describe('batch draft discard', () => {
  it('removes a pending draft and deletes its orphaned IndexedDB photo', async () => {
    const store = memoryPhotoStore({
      'draft-1': 'data:image/jpeg;base64,aaa',
      'kept-2': 'data:image/jpeg;base64,bbb'
    });
    const pending = [
      { log: { id: 'draft-1', photoId: 'draft-1' }, fileName: 'boleta.jpg' },
      { log: { id: 'kept-2', photoId: 'kept-2' }, fileName: 'otra.jpg' }
    ];

    const result = honest.discardPendingBatchItem(pending, 'draft-1');
    assert.equal(result.discarded.log.id, 'draft-1');
    assert.equal(result.photoId, 'draft-1');
    assert.deepEqual(result.pending.map((item) => item.log.id), ['kept-2']);
    await store.deletePhoto(result.photoId);
    assert.equal(store.has('draft-1'), false);
    assert.equal(store.has('kept-2'), true);
  });

  it('discard-all clears remaining drafts so the modal can close cleanly', async () => {
    const store = memoryPhotoStore({
      'fuel-a': 'photo-a',
      'maint-b': 'photo-b'
    });
    const fuel = honest.discardAllPendingBatchItems([
      { log: { id: 'fuel-a', photoId: 'fuel-a' }, fileName: 'a.jpg' }
    ]);
    const maint = honest.discardAllPendingBatchItems([
      { log: { id: 'maint-b', photoId: 'maint-b' }, fileName: 'b.jpg' }
    ]);
    for (const id of [...fuel.photoIds, ...maint.photoIds]) {
      await store.deletePhoto(id);
    }
    assert.deepEqual(fuel.pending, []);
    assert.deepEqual(maint.pending, []);
    assert.equal(store.photos.size, 0);

    const closeHandler = appJs.slice(
      appJs.indexOf("closeBtn.addEventListener('click'"),
      appJs.indexOf('async function processBatchFiles')
    );
    assert.match(closeHandler, /discardAllPendingBatchReviews/);
    assert.match(closeHandler, /classList\.remove\('open'\)/);
    assert.equal(closeHandler.includes("t('batch.pendingReview')"), false);
  });

  it('wires per-item Discard, discard-all, photo cleanup, and bilingual labels', () => {
    assert.match(indexHtml, /id="btn-discard-batch-pending"/);
    assert.match(indexHtml, /data-i18n="batch.discardAll"/);
    assert.match(i18nJs, /'batch.discard': 'Descartar'/);
    assert.match(i18nJs, /'batch.discard': 'Discard'/);
    assert.match(i18nJs, /'batch.discardAll': 'Descartar pendientes'/);
    assert.match(i18nJs, /'batch.discardAll': 'Discard pending'/);
    assert.match(appJs, /discardPendingBatchFuelReview/);
    assert.match(appJs, /discardPendingBatchMaintReview/);
    assert.match(appJs, /await deletePhoto\(photoId\)/);
    const fuelCard = appJs.slice(appJs.indexOf('function renderBatchFuelReviewCard'), appJs.indexOf('function syncPendingBatchFuelReviewsFromDom'));
    const maintCard = appJs.slice(appJs.indexOf('function renderBatchMaintReviewCard'), appJs.indexOf('function syncPendingBatchMaintReviewsFromDom'));
    assert.match(fuelCard, /batch.discard/);
    assert.match(maintCard, /batch.discard/);
  });
});

describe('batch confirm duplicate re-validation', () => {
  it('catches a fuel duplicate after the user edits odometer on a pending draft', () => {
    const existing = [{ id: 'fuel-1', odometer: 45150, date: '2026-05-15' }];
    const draft = honest.applyBatchFuelReviewEdits(
      honest.buildHonestBatchFuelLog({ date: '', odometer: null, liters: 14.5, cost: 16500 }),
      { date: '2026-05-20', odometer: '45150', liters: '14.5', cost: '16500' }
    );
    assert.equal(honest.isBatchFuelLogReady(draft), true);
    assert.equal(honest.isFuelLogDuplicate(existing, draft), true);
    assert.equal(honest.isFuelLogDuplicate(existing, { odometer: 45999 }), false);
    assert.equal(honest.isFuelLogDuplicate(existing, { odometer: 0 }), false);
  });

  it('catches a maintenance duplicate after the user edits date, type, and odometer', () => {
    const existing = [{
      id: 'maint-1',
      date: '2026-05-10',
      type: 'Cambio de Aceite y Filtro',
      odometer: 45000,
      cost: 35000
    }];
    const draft = honest.applyBatchMaintReviewEdits(
      honest.buildHonestBatchMaintLog({ date: '', odometer: null, cost: null, type: '' }),
      { date: '2026-05-10', odometer: '45000', cost: '36000', type: 'Cambio de Aceite y Filtro' }
    );
    assert.equal(honest.isBatchMaintLogReady(draft), true);
    assert.equal(honest.isMaintLogDuplicate(existing, draft), true);
    assert.equal(honest.isMaintLogDuplicate(existing, { ...draft, date: '2026-06-01' }), false);
  });

  it('commit handlers re-check duplicates before saving edited drafts', () => {
    const fuelCommit = appJs.slice(appJs.indexOf('function commitPendingBatchFuelReviews'), appJs.indexOf('function renderBatchMaintReviewCard'));
    const maintCommit = appJs.slice(appJs.indexOf('function commitPendingBatchMaintReviews'), appJs.indexOf('function markBatchReviewDiscarded'));
    assert.match(fuelCommit, /isFuelLogDuplicate/);
    assert.match(fuelCommit, /batch.duplicateFuel/);
    assert.match(maintCommit, /isMaintLogDuplicate/);
    assert.match(maintCommit, /batch.duplicateMaint/);
    assert.match(i18nJs, /batch.duplicateFuel/);
    assert.match(i18nJs, /batch.duplicateMaint/);
  });
});
