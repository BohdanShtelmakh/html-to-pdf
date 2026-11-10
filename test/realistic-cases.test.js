const assert = require('assert');
const { renderPdfFromHtml } = require('../src/index.js');
const { assertBuffer, pageCount } = require('./helpers');

async function run() {
  const receipt = `
    <html><head><style>
      @page { margin: 12px; }
      body { margin: 0; width: 280px; font-family: Helvetica, sans-serif; font-size: 11px; }
      .receipt { border: 1px dashed #333; padding: 10px; }
      .row { display: flex; justify-content: space-between; }
      .total { border-top: 1px solid #333; margin-top: 8px; padding-top: 8px; font-weight: bold; }
      .ref { white-space: nowrap; font-size: 9px; }
    </style></head><body>
      <div class="receipt">
        <h2 style="text-align:center">Northwind Market</h2>
        <div style="text-align:center">Receipt #NW-2026-108</div>
        <div style="margin:8px 0;border-top:1px dashed #777"></div>
        <div class="row"><span>Reusable bottle</span><span>$12.50</span></div>
        <div class="row"><span>USB-C charging cable</span><span>$18.00</span></div>
        <div class="row"><span>Long product name that wraps safely</span><span>$24.75</span></div>
        <div class="total"><span>Total</span> <span>$55.25</span></div>
        <p class="ref">Transaction: 9f3a2c77-2026-10-15-000108</p>
      </div>
    </body></html>`;

  const pdf = await renderPdfFromHtml(receipt, {
    pageSize: [320, 'auto'],
    autoResolveFonts: false,
    allowScripts: false,
    fetchExternalCss: false,
  });

  assertBuffer(pdf, 'auto-height receipt');
  assert.strictEqual(pageCount(pdf), 1, 'receipt should fit one auto-height page');
  assert.ok(pdf.length > 500, 'receipt PDF should contain rendered content');
}

module.exports = { name: 'realistic-cases', run };
