const fs = require('fs');
const path = require('path');

const tests = fs.readdirSync(__dirname)
  .filter(file => file.endsWith('.test.js'))
  .sort()
  .map(file => require(path.join(__dirname, file)));

async function main() {
  for (const t of tests) {
    const name = t.name || t.run?.name || 'test';
    await t.run();
    console.log(`ok - ${name}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
