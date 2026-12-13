const metrics = ['赞同数', '评论数', '收藏数', '喜欢数'];
const labels = ['类型匹配', '匹配类型', '选题评分', '值得制作', '分析状态'];
function count(value) {
  const m = String(value ?? '')
    .replace(/[,，\s]/g, '')
    .match(/^(\d+(?:\.\d+)?)(万|亿|千|k|w)?\+?$/i);
  if (!m) return null;
  const n = Math.round(
    +m[1] *
      ({ 万: 10000, 亿: 1e8, 千: 1000, k: 1000, w: 10000 }[
        m[2]?.toLowerCase()
      ] || 1),
  );
  return Number.isSafeInteger(n) ? n : null;
}
function prepare(table) {
  const headers = table[0]?.map((s) => s.trim()) || [];
  if (!headers.includes('标题'))
    throw Error('CSV 缺少「标题」列，请使用插件导出的文件');
  if (new Set(headers).size !== headers.length) throw Error('CSV 存在重名列');
  const fields = headers.filter((h) => !labels.includes(h));
  const rows = table.slice(1).map((cells, i) => {
    if (cells.length > headers.length)
      throw Error('第 ' + (i + 2) + ' 行列数过多');
    const raw = Object.fromEntries(headers.map((h, j) => [h, cells[j] ?? '']));
    const title = raw.标题.trim();
    return {
      id: i,
      raw,
      title,
      stats: {},
      status: title ? '待分析' : '缺少标题',
    };
  });
  if (!rows.length) throw Error('CSV 没有数据行');
  for (const name of metrics) {
    const values = rows.map((r) => count(r.raw[name]));
    const sorted = values.filter((n) => n !== null).sort((a, b) => a - b);
    const ranks = new Map();
    sorted.forEach((v, i) => {
      if (!ranks.has(v))
        ranks.set(
          v,
          sorted.length > 1
            ? Math.round((100 * i) / (sorted.length - 1))
            : null,
        );
    });
    rows.forEach((r, i) => {
      const n = values[i];
      r.stats[name] = n === null ? null : [n, ranks.get(n)];
    });
  }
  return { fields, rows };
}
function exportTable(fields, rows) {
  return [
    [...fields, ...labels],
    ...rows.map((r) => {
      const v = r.result;
      return [
        ...fields.map((h) => r.raw[h]),
        ...(v
          ? [
              v.matched.length ? '是' : '否',
              v.matched.join('、'),
              v.score.toFixed(1),
              v.worthy ? '是' : '否',
            ]
          : ['', '', '', '']),
        r.error || r.status,
      ];
    }),
  ];
}
if (typeof module !== 'undefined') module.exports = { prepare, exportTable };
