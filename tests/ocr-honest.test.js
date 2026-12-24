'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ocr = require('../js/ocr-enhance.js');
const honest = require('../js/honest-data.js');

const root = path.join(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

describe('honest OCR odometer extraction', () => {
  it('rejects folio, RUT, and amount when no odometer label or near-odometer match exists', () => {
    const receipt = 'FOLIO 123456 RUT 76123456 TOTAL 16500 FECHA 15/05/2026';
    assert.equal(ocr.extractOcrOdometer(receipt, 45000, 2000), null);
    assert.equal(ocr.extractOcrOdometer('BOLETA 987654 MONTO 18900', 0, 5000), null);
  });

  it('accepts an explicit km/odo/kilometraje label and a plausible near-odometer reading', () => {
    assert.equal(ocr.extractOcrOdometer('ODOMETRO 45150 KM', 12000, 2000), 45150);
    assert.equal(ocr.extractOcrOdometer('KILOMETRAJE: 46220', 10000, 2000), 46220);
    assert.equal(ocr.extractOcrOdometer('LECTURA 45180', 45000, 2000), 45180);
  });

  it('routes a batch fuel item with unread odometer to honest review', () => {
    const parsedOdo = ocr.extractOcrOdometer('FOLIO 123456 TOTAL 16500 14.5 L', 45000, 5000);
    assert.equal(parsedOdo, null);
    const log = honest.buildHonestBatchFuelLog({
      date: '2026-05-15',
      odometer: parsedOdo,
      liters: 14.5,
      cost: 16500,
      station: 'Copec'
    });
    assert.equal(log.odometer, null);
    assert.equal(honest.isBatchFuelLogReady(log), false);
    assert.deepEqual(honest.batchFuelMissingFields(log), ['odometer']);
    assert.match(appJs, /parseHonestOcrOdometer/);
    assert.equal(appJs.includes('bestOdoCandidate = parseInt(odoMatches[0][1])'), false);
    assert.equal(appJs.includes('odometer = parseInt(odoMatch[0][1])'), false);
    const batch = appJs.slice(appJs.indexOf('async function processBatchFiles'), appJs.indexOf('function renderBatchFuelReviewCard'));
    assert.match(batch, /isBatchFuelLogReady/);
    assert.match(batch, /pendingBatchFuelReviews\.push/);
  });
});

describe('honest OCR liters extraction', () => {
  it('rejects unlabeled decimals that look like time, date, or VAT', () => {
    assert.equal(ocr.extractOcrLiters('HORA 12.05 FECHA 15.05 IVA 19.00 TOTAL 16500'), null);
    assert.equal(ocr.extractOcrLiters('19.00'), null);
    assert.equal(ocr.extractOcrLiters('12.05'), null);
  });

  it('parses liters only when a volume unit or quantity label is present', () => {
    assert.equal(ocr.extractOcrLiters('14.5 L'), 14.5);
    assert.equal(ocr.extractOcrLiters('14,50 lts'), 14.5);
    assert.equal(ocr.extractOcrLiters('LITROS: 15.2'), 15.2);
    assert.equal(ocr.extractOcrLiters('CANTIDAD 16,0'), 16);
  });
});

describe('honest maintenance cost extraction', () => {
  it('rejects unlabeled integers that used to be guessed as cost', () => {
    assert.equal(ocr.extractOcrMaintCost('CAMBIO ACEITE 15000'), null);
    assert.equal(ocr.extractOcrMaintCost('SERVICIO 45000 KM 45150'), null);
  });

  it('accepts cost only when anchored by currency or a price/total label', () => {
    assert.equal(ocr.extractOcrMaintCost('$15.000'), 15000);
    assert.equal(ocr.extractOcrMaintCost('Total: 45000'), 45000);
    assert.equal(ocr.extractOcrMaintCost('CLP 32.500'), 32500);
    assert.equal(ocr.extractOcrMaintCost('PRECIO 28000'), 28000);
  });

  it('maintenance OCR paths no longer grab unlabeled integers as cost', () => {
    assert.match(appJs, /extractOcrMaintCost/);
    assert.equal(appJs.includes('val >= 2000 && val <= 150000 && val !== detectedOdo'), false);
    assert.equal(appJs.includes('val >= 2000 && val <= 150000 && val !== odometer'), false);
  });
});

describe('OCR calendar dates', () => {
  it('rejects impossible receipt dates and keeps real leap days', () => {
    assert.equal(ocr.extractOcrDate('FECHA 30/02/2026'), '');
    assert.equal(ocr.extractOcrDate('FECHA 29/02/2026'), '');
    assert.equal(ocr.extractOcrDate('FECHA 31/04/2026'), '');
    assert.equal(ocr.extractOcrDate('FECHA 01/13/2026'), '');
    assert.equal(ocr.extractOcrDate('FECHA 00/00/2026'), '');
    assert.equal(ocr.extractOcrDate('FECHA 29/02/2024'), '2024-02-29');
    assert.equal(ocr.extractOcrDate('FECHA 23/12/2026'), '2026-12-23');
  });
});

describe('maintenance and batch OCR preprocessing', () => {
  it('preprocesses maintenance and batch images before Tesseract, with original fallback', () => {
    const maint = appJs.slice(appJs.indexOf('function handleMaintOcrImage'), appJs.indexOf('function parseMaintOcrResults'));
    assert.match(maint, /ocrReadyImage\(originalData\)/);
    assert.match(maint, /maint-image-data'\)\.value = originalData/);
    const batch = appJs.slice(appJs.indexOf('async function processBatchFiles'), appJs.indexOf('function renderBatchFuelReviewCard'));
    assert.match(batch, /ocrReadyImage\(originalImage\)/);
    assert.match(batch, /attachPhotoToLog\(maintLog, originalImage\)/);
    assert.match(batch, /attachPhotoToLog\(fuelLog, originalImage\)/);
    assert.match(appJs, /async function ocrReadyImage/);
    assert.match(appJs, /return dataUrl/);
  });
});
