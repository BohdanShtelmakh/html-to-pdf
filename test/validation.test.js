const assert = require('assert');
const { renderPdfFromHtml } = require('../src/index.js');
const { assertBuffer } = require('./helpers');

async function expectError(action, { type, message }) {
  await assert.rejects(action, (err) => {
    assert.ok(err instanceof type, `expected ${type.name}, got ${err?.constructor?.name}`);
    assert.match(err.message, message);
    return true;
  });
}

async function run() {
  // TypeError for non-string input
  for (const bad of [null, undefined, 123, {}, [], true]) {
    let threw = false;
    try {
      await renderPdfFromHtml(bad);
    } catch (err) {
      threw = true;
      assert.ok(err instanceof TypeError, `expected TypeError for ${typeof bad}, got ${err.constructor.name}`);
    }
    assert.ok(threw, `should throw TypeError for ${typeof bad}`);
  }

  await expectError(() => renderPdfFromHtml('<p>x</p>', { pageSize: [0, 100] }), {
    type: TypeError,
    message: /pageSize must be a PDFKit size name/,
  });
  await expectError(() => renderPdfFromHtml('<p>x</p>', { orientation: 'sideways' }), {
    type: TypeError,
    message: /orientation must be "portrait" or "landscape"/,
  });

  // Empty string still works (produces a valid PDF)
  const empty = await renderPdfFromHtml('<html><body></body></html>');
  assertBuffer(empty, 'empty body');

  // Minimal valid input
  const minimal = await renderPdfFromHtml('');
  assertBuffer(minimal, 'empty string');
}

module.exports = { name: 'validation', run };
