const assert = require('node:assert/strict');
const { parseHtmlToObject } = require('../src/read-html');

async function run() {
  const options = { fetchExternalCss: false };
  const tree = await parseHtmlToObject(`
    <style>
      :root { --ink: #123456; }
      section { color: var(--ink); font-size: 16px; background-color: yellow; }
      p { color: red; }
      section > p:last-child { color: green; }
    </style>
    <section id="content">before<!-- ignored --><span>A</span>between<p>B</p>after</section>
    <script>throw new Error('must not execute');</script>
  `, options);
  assert.strictEqual(tree.children.length, 1, 'whitespace, style and script nodes stay excluded');
  const section = tree.children[0];
  assert.strictEqual(section.attrs.id, 'content');
  assert.deepStrictEqual(section.children.map(node => node.type === 'text' ? node.text : node.tag),
    ['before', 'span', 'between', 'p', 'after'], 'sibling traversal preserves mixed content order');
  const span = section.children[1];
  const paragraph = section.children[3];
  assert.strictEqual(span.styles.color, '#123456', 'custom properties resolve through inheritance');
  assert.strictEqual(span.styles['font-size'], section.styles['font-size']);
  assert.strictEqual(span.styles['background-color'], undefined, 'non-inherited styles stay local');
  assert.strictEqual(paragraph.styles.color, 'green', 'structural selectors retain the complete DOM');
  assert.strictEqual(span._isLastInParent, false);
  assert.strictEqual(paragraph._isLastInParent, true, 'trailing text does not change last-element metadata');
  assert.strictEqual(paragraph._parentTag, 'section');

  const inherited = await parseHtmlToObject(`
    <div style="color: purple; font-size: 20px">
      <p style="color: inherit; font-size: inherit">One</p><p>Two</p>
    </div>
  `, options);
  const parent = inherited.children[0];
  const [first, second] = parent.children;
  assert.strictEqual(first.styles.color, 'purple');
  assert.strictEqual(first.styles['font-size'], parent.styles['font-size']);
  first.styles.color = 'orange';
  assert.strictEqual(second.styles.color, 'purple', 'siblings retain independent style objects');
  assert.strictEqual(parent.styles.color, 'purple');

  await assert.rejects(parseHtmlToObject('<p>x</p>', { ...options, rootSelector: '#missing' }),
    /Root selector "#missing" not found/);
}

module.exports = { name: 'parser-tree', run };
