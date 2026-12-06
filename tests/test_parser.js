const assert = require('node:assert/strict');
const parser = require('../extension/history_parser.js');

const samples = [
  '2026111702530 6 Big Red',
  '2026111702529 9 Big Green',
  '2026111702528 9 Big Green',
  '2026111702527 0 Small Red Violet',
  '2026111702526 4 Small Red',
  '2026111702525 5 Big Green Violet',
  '2026111702524 5 Big Green Violet',
  '2026111702523 4 Small Red',
  '2026111702522 6 Big Red',
  '2026111702521 0 Small Red Violet'
];

const parsed = samples.map(parser.parseRowText);
assert.equal(parsed.filter(Boolean).length, 10, 'all screenshot-derived row strings should parse');
assert.equal(parsed[0].number, 6);
assert.equal(parsed[0].bigSmall, 'Big');
assert.equal(parsed[3].colour, 'Red+Violet');
assert.equal(parsed[5].colour, 'Green+Violet');
assert.equal(parser.parseRowText('Period Number Big Small Color'), null);
assert.equal(parser.rowsFromTexts([...samples, samples[0]]).length, 10, 'duplicate period should be deduplicated');
console.log('Parser tests passed: 10 sample rows, colour mapping, invalid row, de-duplication.');
