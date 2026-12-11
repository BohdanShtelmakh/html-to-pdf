const assert = require('assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { Readable, Writable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const PDFDocument = require('pdfkit');
const { renderPdfFromHtml, renderPdfStreamFromHtml } = require('../src/index.js');
const { pageCount } = require('./helpers');

async function collect(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function normalize(buffer) {
  return buffer.toString('latin1')
    .replace(/\/ID\s*\[.*?\]/g, '/ID []')
    .replace(/D:\d{14}Z/g, 'D:00000000000000Z');
}

async function run() {
  const options = { autoResolveFonts: false, autoResolveEmojiFont: false };
  for (const pageSize of ['A4', [320, 'auto']]) {
    const html = '<h1>Stream output</h1><p>Both APIs use the same renderer.</p>';
    const stream = renderPdfStreamFromHtml(html, { ...options, pageSize });
    assert.ok(stream instanceof Readable, 'stream is returned synchronously');
    const streamed = await collect(stream);
    const buffered = await renderPdfFromHtml(html, { ...options, pageSize });
    assert.strictEqual(streamed.subarray(0, 5).toString(), '%PDF-');
    assert.strictEqual(pageCount(streamed), 1);
    assert.strictEqual(normalize(streamed), normalize(buffered), 'same PDF apart from metadata');
  }

  for (const [html, settings, pattern] of [
    [123, {}, /html must be a string/],
    ['<p>x</p>', { pageSize: [0, 100] }, /pageSize/],
  ]) {
    await assert.rejects(collect(renderPdfStreamFromHtml(html, settings)), pattern);
  }

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-stream-'));
  try {
    const file = path.join(directory, 'out.pdf');
    await pipeline(renderPdfStreamFromHtml('<p>File output</p>', options), fs.createWriteStream(file));
    assert.strictEqual(fs.readFileSync(file).subarray(0, 5).toString(), '%PDF-');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }

  let bytes = 0;
  await pipeline(renderPdfStreamFromHtml('<p>Slow reader</p>'.repeat(100), options), new Writable({
    highWaterMark: 1,
    write(chunk, _encoding, done) {
      bytes += chunk.length;
      setImmediate(done);
    },
  }));
  assert.ok(bytes > 1000, 'slow reader receives the complete output');

  // Wait for an output chunk before serving the image: output must start during rendering.
  let releaseImage;
  let imageRequested = false;
  const ready = new Promise(resolve => { releaseImage = resolve; });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
  const server = http.createServer(async (_req, res) => {
    imageRequested = true;
    await ready;
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(png);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; releaseImage(); }, 5000);
  try {
    const stream = renderPdfStreamFromHtml(
      `<p>Before image</p><img src="http://127.0.0.1:${server.address().port}/image.png">`, options);
    stream.once('data', releaseImage);
    const output = await collect(stream);
    assert.ok(imageRequested, 'fixture actually loads the delayed image');
    assert.ok(!timedOut, 'first chunk arrives before image rendering completes');
    assert.ok(output.includes(Buffer.from('/Subtype /Image')), 'image remains in the PDF');
  } finally {
    clearTimeout(timeout);
    releaseImage();
    await new Promise(resolve => server.close(resolve));
  }

  const destinationFailure = new Error('deliberate destination failure');
  const failedStream = renderPdfStreamFromHtml('<p>Destination fails</p>', options);
  await assert.rejects(pipeline(failedStream, new Writable({
    write(_chunk, _encoding, done) { done(destinationFailure); },
  })), /deliberate destination failure/);
  assert.ok(failedStream.destroyed, 'destination errors close the output');

  const { loadStressCases } = require('../examples/comparison-cases.cjs');
  for (const fixture of loadStressCases()) {
    const streamed = await collect(renderPdfStreamFromHtml(fixture.html, options));
    const buffered = await renderPdfFromHtml(fixture.html, options);
    assert.strictEqual(normalize(streamed), normalize(buffered), `${fixture.name}: page buffering is preserved`);
  }

  const originalText = PDFDocument.prototype.text;
  try {
    PDFDocument.prototype.text = function () { throw new Error('deliberate render failure'); };
    await assert.rejects(collect(renderPdfStreamFromHtml('<p>Fail during rendering</p>', options)), /deliberate render failure/);
  } finally {
    PDFDocument.prototype.text = originalText;
  }

  const cancelled = renderPdfStreamFromHtml('<p>Cancelled</p>', options);
  cancelled.destroy();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(cancelled.destroyed, 'early consumer cancellation is safe');
}

module.exports = { name: 'stream', run };
