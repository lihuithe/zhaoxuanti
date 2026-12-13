const test = require('node:test');
const assert = require('node:assert/strict');
const Papa = require('papaparse');
const { prepare, exportTable } = require('./public/data');
const { build, parse } = require('./jev');
test('plugin CSV retains fields, ties, zero, missing values and extra columns', () => {
  const table = Papa.parse(
    '\ufeff标题,链接,赞同数,评论数,收藏数,喜欢数,备注\r\n"职场,话题",https://example.org,"1,200",0,,7,abc\r\n"测试""引号",,1.2万,0,1,0,def\r\n第三条,,1200,5,3,1,ghi',
  ).data;
  const { fields, rows } = prepare(table);
  assert.deepEqual(rows[0].stats.赞同数, [1200, 0]);
  assert.deepEqual(rows[1].stats.赞同数, [12000, 100]);
  assert.deepEqual(rows[0].stats.评论数, [0, 0]);
  assert.equal(rows[0].stats.收藏数, null);
  assert.deepEqual(rows[2].stats.赞同数, [1200, 0]);
  rows[0].result = { matched: ['职场', 'AI'], score: 8.4, worthy: true };
  rows[0].status = '已完成';
  const output = Papa.parse(Papa.unparse(exportTable(fields, rows))).data;
  assert.deepEqual(output[1].slice(0, 7), table[1]);
  assert.deepEqual(output[1].slice(7), [
    '是',
    '职场、AI',
    '8.4',
    '是',
    '已完成',
  ]);
  assert.equal(output[2][0], '测试"引号');
  assert.equal(prepare(output).fields.length, 7);
  assert.throws(() => prepare([['链接'], ['a']]), /标题/);
});
test('multiple independent topics, mapping by ID, threshold and unmatched high score', () => {
  const rows = ['甲', '乙', '丙'].map((title) => ({
    title,
    stats: {},
    raw: { 链接: 'PRIVATE' },
  }));
  const topics = ['职场', 'AI'];
  const request = build(rows, topics, '标准');
  assert.equal(Object.keys(request.questions).length, 9);
  assert.ok(!JSON.stringify(request).includes('PRIVATE'));
  const answers = {
    R3_value: { score: 2 },
    R1_value: { score: 2.8 },
    R2_value: { score: 4 },
  };
  for (let i = 1; i <= 3; i++)
    for (let j = 0; j < 2; j++)
      answers['R' + i + '_t' + j] = { choice: i === 2 ? 'no' : 'yes' };
  const result = parse(answers, rows, topics);
  assert.deepEqual(
    result.map((r) => r.worthy),
    [true, false, false],
  );
  assert.deepEqual(result[0].matched, topics);
  assert.equal(result[0].score, 7);
  delete answers.R2_value;
  assert.throws(() => parse(answers, rows, topics));
});
