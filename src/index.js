const { parseHtmlToObject } = require('./read-html');
const { makePdf } = require('./obj-pdf');
const { PassThrough } = require('stream');

/**
 * Render a PDF buffer from an HTML string.
 * @param {string} html
 * @param {Object} [options]
 * @param {string} [options.rootSelector]
 * @param {boolean} [options.fetchExternalCss]
 * @param {number} [options.loadTimeoutMs]
 * @param {number} [options.externalCssTimeoutMs]
 * @param {boolean} [options.allowScripts]
 * @param {boolean} [options.ignoreInvalidImages]
 * @param {number} [options.imgLoadTimeoutMs]
 * @param {number} [options.imgLoadTimeout]
 * @param {boolean} [options.enableInternalAnchors]
 * @param {boolean} [options.autoResolveFonts]
 * @param {{top?: number, right?: number, bottom?: number, left?: number}} [options.margins]
 * @param {string|[number, number|'auto']} [options.pageSize] PDFKit size name ("A4", "LETTER", ...) or [width, height] in points; height 'auto' fits the last page to its content. Default "A4".
 * @param {'portrait'|'landscape'} [options.orientation] Default "portrait".
 * @param {number} [options.svgScale]
 * @param {number} [options.svgDpi]
 * @param {string} [options.emojiFont] Path to a color-emoji font (sbix or COLRv0) for native color emoji.
 * @param {boolean} [options.autoResolveEmojiFont] Use a known system emoji font (Apple/Segoe) when no emojiFont is given. Default true.
 * @param {boolean} [options.autoDownloadEmojiFont] Opt-in: download an open Twemoji (COLRv0) font when none is available locally. Default false.
 * @param {string} [options.emojiFontCacheDir] Override the cache dir for auto-downloaded emoji fonts.
 * @param {Object<string, string|{regular?: string, bold?: string, italic?: string, boldItalic?: string}>} [options.fonts]
 * @returns {Promise<Buffer>}
 */
const MAX_HTML_LENGTH = 50_000_000; // 50 MB

async function preparePdfTree(html, options = {}) {
  if (typeof html !== 'string') {
    throw new TypeError('renderPdfFromHtml: html must be a string, got ' + typeof html);
  }
  if (html.length > MAX_HTML_LENGTH) {
    throw new RangeError('renderPdfFromHtml: html exceeds maximum length of ' + MAX_HTML_LENGTH + ' characters');
  }

  const tree = await parseHtmlToObject(html, {
    fetchExternalCss: !!options.fetchExternalCss,
    rootSelector: options.rootSelector || 'body',
    loadTimeoutMs: options.loadTimeoutMs,
    externalCssTimeoutMs: options.externalCssTimeoutMs,
    allowScripts: options.allowScripts,
  });
  return tree;
}

function pdfOptions(options) {
  return {
    fonts: options.fonts,
    ignoreInvalidImages: options.ignoreInvalidImages,
    imgLoadTimeoutMs: options.imgLoadTimeoutMs,
    imgLoadTimeout: options.imgLoadTimeout,
    enableInternalAnchors: options.enableInternalAnchors,
    autoResolveFonts: options.autoResolveFonts,
    margins: options.margins,
    pageSize: options.pageSize,
    orientation: options.orientation,
    svgScale: options.svgScale,
    svgDpi: options.svgDpi,
    emojiFont: options.emojiFont,
    autoResolveEmojiFont: options.autoResolveEmojiFont,
    autoDownloadEmojiFont: options.autoDownloadEmojiFont,
    emojiFontCacheDir: options.emojiFontCacheDir,
  };
}

async function renderPdfFromHtml(html, options = {}) {
  const tree = await preparePdfTree(html, options);
  const pdfBuffer = await makePdf(tree, pdfOptions(options));
  return pdfBuffer;
}

function renderPdfStreamFromHtml(html, options = {}) {
  const stream = new PassThrough();
  let document;
  stream.once('close', () => document?.destroy());
  preparePdfTree(html, options)
    .then((tree) => {
      if (stream.destroyed) return;
      return makePdf(tree, pdfOptions(options), (doc) => {
        document = doc;
        doc.on('error', (error) => stream.destroy(error));
        doc.pipe(stream);
      });
    })
    .catch((error) => {
      document?.destroy();
      stream.destroy(error);
    });
  return stream;
}

module.exports = { renderPdfFromHtml, renderPdfStreamFromHtml };
