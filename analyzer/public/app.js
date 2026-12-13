const $ = (id) => document.getElementById(id);
const defaultRubric =
  '优先选择有现实痛点、认知冲突、普遍共鸣和长期价值的主题，能从人性、机制或具体案例展开深度分析。结合互动量及全表排名，侧重评论与收藏，避免只看赞同。降低简单问答、纯娱乐八卦和浅层资讯的评价。';
$('rubric').value = defaultRubric;
let rows = [],
  fields = [],
  name = '',
  filter = 0,
  page = 0,
  running = false,
  controller,
  lastSettings = '',
  loading = false;
const pageSize = 15;
const filters = [
  () => true,
  (r) => r.result?.matched.length,
  (r) => r.result?.worthy,
  (r) => r.error,
];
const status = (msg, error = false) => {
  $('message').textContent = msg;
  $('message').classList.toggle('error', error);
};
async function post(path, body, signal) {
  const response = await fetch('/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(Error(data.error || '服务请求失败'), {
      status: response.status,
    });
  return data;
}
$('settings').onclick = async () => {
  try {
    $('key').value = (await post('settings', {})).key;
    $('configError').textContent = '';
    $('config').showModal();
  } catch {
    status('本地服务未连接', true);
  }
};
$('close').onclick = () => $('config').close();
$('save').onclick = async () => {
  try {
    await post('settings', { key: $('key').value.trim() });
    $('config').close();
    status('密钥已保存到本机');
  } catch (e) {
    $('configError').textContent = e.message;
  }
};
$('config').onclose = () => {
  $('key').value = '';
};
$('reset').onclick = () => {
  $('rubric').value = defaultRubric;
};
function selectFilter(i) {
  filter = i;
  page = 0;
  [...$('filters').children].forEach((b, j) =>
    b.classList.toggle('selected', j === i),
  );
  render();
}
[...$('filters').children].forEach(
  (b, i) => (b.onclick = () => selectFilter(i)),
);
$('sort').onchange = () => {
  page = 0;
  render();
};
$('prev').onclick = () => {
  page--;
  render();
};
$('next').onclick = () => {
  page++;
  render();
};
function node(type, text, cls = '') {
  const n = document.createElement(type);
  n.textContent = text;
  n.className = cls;
  return n;
}
function render() {
  const done = rows.filter((r) => r.result).length;
  const failed = rows.filter(filters[3]).length;
  const worthy = rows.filter(filters[2]).length;
  const percent = rows.length
    ? Math.round(((done + failed) / rows.length) * 100)
    : 0;
  $('total').textContent = rows.length;
  $('match').textContent = rows.filter(filters[1]).length;
  $('yes').textContent = worthy;
  $('fail').textContent = failed;
  $('percent').textContent = percent + '%';
  $('fill').style.width = percent + '%';
  $('run').textContent = running
    ? '停止分析'
    : rows.some((r) => r.status === '待分析') && done
      ? '继续分析'
      : done
        ? '重新分析'
        : '开始分析';
  $('retry').hidden = running || !rows.some((r) => r.error && r.title);
  $('inputs').disabled =
    $('settings').disabled =
    $('demo').disabled =
      running || loading;
  $('run').disabled = loading;
  $('allCSV').disabled = !rows.length || running;
  $('bestCSV').disabled = !worthy || running;
  const subset = rows.filter(filters[filter]);
  if ($('sort').selectedIndex)
    subset.sort((a, b) => (b.result?.score ?? -1) - (a.result?.score ?? -1));
  $('empty').hidden = !!subset.length;
  $('empty').querySelector('h3').textContent = rows.length
    ? '没有符合条件的选题'
    : '还没有选题';
  $('empty').querySelector('p').hidden = !!rows.length;
  const pages = Math.ceil(subset.length / pageSize);
  page = Math.max(0, Math.min(page, pages - 1));
  $('pager').hidden = pages <= 1;
  $('page').textContent = page + 1 + ' / ' + pages;
  $('prev').disabled = !page;
  $('next').disabled = page + 1 >= pages;
  $('list').replaceChildren();
  for (const row of subset.slice(page * pageSize, (page + 1) * pageSize)) {
    const v = row.result;
    const box = node('div', '', 'row');
    const url = row.raw.链接;
    const title = node(
      /^https?:\/\//i.test(url) ? 'a' : 'strong',
      row.title || '（空标题）',
    );
    if (title.tagName === 'A') {
      title.href = url;
      title.target = '_blank';
      title.rel = 'noopener noreferrer';
    }
    const badge = node(
      'span',
      v
        ? (v.worthy ? '值得制作' : '不推荐') + ' · ' + v.score.toFixed(1)
        : row.status,
      'badge' + (v?.worthy ? ' good' : row.error ? ' error' : ''),
    );
    const stats = metrics
      .map((m) => m.slice(0, -1) + ' ' + (row.stats[m]?.[0] ?? '—'))
      .join('　');
    box.append(
      title,
      badge,
      node('small', stats),
      node(
        'small',
        row.error || v?.matched.join('、') || (v ? '类型未匹配' : ''),
      ),
    );
    $('list').append(box);
  }
}
function load(table, filename) {
  const data = prepare(table);
  if (
    rows.some((r) => r.result) &&
    !confirm('替换当前数据？未导出的分析结果将丢失。')
  )
    return;
  rows = data.rows;
  fields = data.fields;
  name = filename;
  lastSettings = '';
  for (const r of rows) if (!r.title) r.error = '缺少标题';
  $('filename').textContent = name;
  $('fileinfo').textContent = rows.length + ' 条选题 · 点击更换文件';
  const missing = rows.filter((r) =>
    Object.values(r.stats).some((v) => v === null),
  ).length;
  status(
    missing
      ? '有 ' + missing + ' 条缺少部分互动数据，缺失项按未知处理'
      : '已导入 ' + rows.length + ' 条 · 类型匹配且评分 ≥ 7 分即推荐',
  );
  selectFilter(0);
}
async function upload(file) {
  if (!file || running || loading) return;
  loading = true;
  render();
  try {
    if (!/\.csv$/i.test(file.name)) throw Error('请选择 CSV 文件');
    const bytes = await file.arrayBuffer();
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder('gb18030').decode(bytes);
    }
    const parsed = Papa.parse(text, {
      skipEmptyLines: 'greedy',
      delimitersToGuess: [',', ';', '\t'],
    });
    if (parsed.errors.some((e) => e.code !== 'UndetectableDelimiter'))
      throw Error('CSV 引号或格式有误');
    load(parsed.data, file.name);
  } catch (e) {
    status(e.message, true);
  } finally {
    loading = false;
    render();
  }
}
$('drop').onclick = () => $('file').click();
$('file').onchange = (e) => {
  upload(e.target.files[0]);
  e.target.value = '';
};
document.ondragover = (e) => {
  e.preventDefault();
  $('drop').classList.add('drag');
};
document.ondragleave = (e) => {
  if (!e.relatedTarget) $('drop').classList.remove('drag');
};
document.ondrop = (e) => {
  e.preventDefault();
  $('drop').classList.remove('drag');
  upload(e.dataTransfer.files[0]);
};
$('demo').onclick = () =>
  load(
    [
      ['标题', '链接', ...metrics],
      ['为什么越能干的人越容易被领导打压？', '', 3268, 586, 2109, 392],
      ['如何煮一碗白粥？', '', 12, 1, 3, 0],
      ['AI 会让普通程序员失业吗？', '', 2150, 320, 1680, 210],
      ['同事把功劳都揽走了，要不要当场拆穿？', '', 983, 201, 723, 162],
      ['怎样选一把小提琴？', '', 420, 28, 91, 27],
    ].map((r) => r.map(String)),
    '示例选题.csv',
  );
async function requestBatch(group, settings, signal) {
  const rows = group.map(({ title, stats }) => ({ title, stats }));
  for (let i = 0; ; i++) {
    try {
      return (await post('analyze', { rows, ...settings }, signal)).results;
    } catch (e) {
      if (signal.aborted || i >= 3 || (e.status < 500 && e.status !== 429))
        throw e;
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1000 * 2 ** i);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
      signal.throwIfAborted();
    }
  }
}
async function run(retry) {
  if (running || loading) return;
  if (!rows.length) return $('file').click();
  const topics = [
    ...new Set(
      $('topics')
        .value.split(/[,，、\n]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  const rubric = $('rubric').value.trim();
  if (!topics.length || topics.length > 20 || !rubric)
    return status('请填写 1 至 20 个目标类型和判断标准', true);
  const settings = { topics, rubric },
    signature = JSON.stringify(settings);
  const changed = lastSettings && lastSettings !== signature;
  if (retry && changed)
    return status('判断条件已更改，请恢复原设置或重新分析全部', true);
  const reset = !retry && (changed || !rows.some((r) => r.status === '待分析'));
  if (
    reset &&
    rows.some((r) => r.result) &&
    !confirm('按当前条件重新分析全部选题？将替换已有评分并再次调用 Jev。')
  )
    return;
  if (reset)
    for (const r of rows)
      if (r.title) {
        r.result = r.error = null;
        r.status = '待分析';
      }
  const pending = rows.filter((r) => r.title && (retry ? r.error : !r.result));
  if (!pending.length) return status('没有可分析的标题', true);
  for (const r of pending) {
    r.error = null;
    r.status = '待分析';
  }
  lastSettings = signature;
  running = true;
  controller = new AbortController();
  const { signal } = controller;
  let cursor = 0,
    completed = 0,
    fatal = '';
  const size = Math.min(
    +$('batch').value,
    Math.max(1, Math.floor(60 / (topics.length + 1))),
  );
  selectFilter(0);
  if (window.innerWidth <= 790)
    document.querySelector('.metrics').scrollIntoView({ behavior: 'smooth' });
  const update = () => {
    status(
      '正在分析 ' +
        completed +
        ' / ' +
        pending.length +
        ' 条 · 每批最多 ' +
        size +
        ' 条',
    );
    render();
  };
  async function worker() {
    while (!signal.aborted && cursor < pending.length) {
      const group = pending.slice(cursor, cursor + size);
      cursor += size;
      group.forEach((r) => (r.status = '分析中'));
      update();
      try {
        const result = await requestBatch(group, settings, signal);
        group.forEach((r, i) => {
          r.result = result[i];
          r.status = '已完成';
        });
      } catch (e) {
        if (signal.aborted) {
          group.forEach((r) => (r.status = '待分析'));
          return;
        }
        group.forEach((r) => {
          r.error = e.message;
          r.status = '失败';
        });
        if ([400, 401, 402, 403, 429].includes(e.status)) {
          fatal = e.message;
          controller.abort();
        }
      }
      completed += group.length;
      update();
    }
  }
  await Promise.all(Array.from({ length: +$('parallel').value }, worker));
  running = false;
  const errors = rows.filter((r) => r.error).length;
  status(
    fatal ||
      (signal.aborted
        ? '已停止，已完成的结果会保留'
        : '已完成 ' +
          rows.filter((r) => r.result).length +
          ' 条' +
          (errors
            ? ' · ' + errors + ' 条失败'
            : ' · 类型匹配且评分 ≥ 7 分即推荐')),
    !!fatal,
  );
  render();
}
$('run').onclick = () => (running ? controller.abort() : run(false));
$('retry').onclick = () => run(true);
function download(best) {
  const data = exportTable(fields, best ? rows.filter(filters[2]) : rows);
  const csv = Papa.unparse(data, { escapeFormulae: true, newline: '\r\n' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }),
  );
  a.download =
    name.replace(/\.csv$/i, '') + (best ? '-值得制作' : '-分析结果') + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$('allCSV').onclick = () => download(false);
$('bestCSV').onclick = () => download(true);
window.onbeforeunload = (e) => {
  if (running || rows.some((r) => r.result)) {
    e.preventDefault();
    e.returnValue = '';
  }
};
render();
