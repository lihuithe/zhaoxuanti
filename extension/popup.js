const $ = id => document.getElementById(id);
let active, tabId, rows, version = 0;
async function refresh() {
  const current = ++version;
  const [state, data, [tab]] = await Promise.all([
    chrome.storage.session.get(['active', 'error']),
    chrome.storage.local.get(null),
    chrome.tabs.query({ active: true, currentWindow: true })
  ]);
  const page = await chrome.tabs.sendMessage(tab.id, { type: 'pageState' }).catch(() => null);
  const { home = false, scrolling = false } = page || {};
  if (current !== version) return;
  active = state.active;
  tabId = tab.id;
  rows = Object.values(data).sort((a,b) => a.time - b.time || a.index - b.index);
  document.body.classList.toggle('running', !!active);
  $('status').textContent = active ? '采集已开启' : '已停止';
  $('scroll').disabled = !home && !scrolling;
  $('scroll').textContent = scrolling ? '停止滚动' : '自动滚动';
  $('scroll').setAttribute('aria-pressed', String(scrolling));
  if (scrolling) $('status').textContent = (active?.tabId === tabId ? '采集 · ' : '') + (home ? '滚动中' : '滚动暂停');
  $('count').textContent = rows.length.toLocaleString();
  $('hint').textContent = state.error || (active
    ? active.tabId !== tabId ? '采集已在另一个标签页开启。'
      : !home ? '已暂停，回到知乎推荐首页后继续。'
      : '下滚时自动保存标题和互动数据，可关闭此窗口。'
    : !home ? '请打开知乎推荐首页。首次安装后请刷新页面。'
      : rows.length ? '再次开始会追加记录，相同链接只保留一条。' : '开始后会保存推荐标题、链接和四项互动数据。');
  if (scrolling && !state.error) {
    $('hint').textContent = !home ? '回到推荐首页后继续滚动。'
      : active?.tabId === tabId ? '正在自动滚动并采集，可关闭此窗口。'
      : active ? '当前页仅滚动，采集在另一个标签页进行。'
      : '当前仅自动滚动。点击「开始采集」保存数据。';
  }
  $('toggle').textContent = active ? '停止采集' : '开始采集';
  $('toggle').disabled = !active && !home;
  $('save').disabled = !rows.length;
  $('clear').disabled = !!active || !rows.length;
  const list = document.querySelector('ol');
  list.replaceChildren();
  for (const row of rows.slice(-3).reverse()) {
    const link = document.createElement('a');
    link.textContent = link.title = row.title;
    link.href = row.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const item = list.appendChild(document.createElement('li'));
    item.append(link);
    const m = row.metrics || {};
    const stats = document.createElement('small');
    stats.textContent = '赞同 ' + (m.votes ?? '—') + '　评论 ' + (m.comments ?? '—')
      + '　收藏 ' + (m.favorites ?? '—') + '　喜欢 ' + (m.likes ?? '—');
    item.append(stats);
  }
  if (!rows.length) list.textContent = '暂无记录';
}

async function command(type) {
  $('toggle').disabled = $('clear').disabled = true;
  if (type === 'stop') await chrome.tabs.sendMessage(active.tabId, { type: 'flush' }).catch(() => {});
  const result = await chrome.runtime.sendMessage({ type, tabId }).catch(e => ({ error: e.message }));
  await refresh();
  if (result?.error) $('hint').textContent = result.error;
}
// Keep preferences outside the collected rows so clearing CSV data preserves them.
const speedInput = $('speed');
speedInput.value = localStorage.getItem('scrollSpeed') || speedInput.defaultValue;
if (!speedInput.validity.valid) speedInput.value = speedInput.defaultValue;
speedInput.oninput = () => {
  $('speedError').hidden = speedInput.validity.valid;
  if (!speedInput.validity.valid) return;
  const speed = speedInput.valueAsNumber;
  localStorage.setItem('scrollSpeed', String(speed));
  if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'speed', speed }).catch(() => {});
};
$('scroll').onclick = async () => {
  const enabled = $('scroll').getAttribute('aria-pressed') !== 'true';
  if (enabled && !speedInput.reportValidity()) return;
  $('scroll').disabled = true;
  const actual = await chrome.tabs.sendMessage(tabId, { type: 'scroll', enabled, speed: speedInput.valueAsNumber }).catch(() => null);
  await refresh();
  if (actual !== enabled) $('hint').textContent = '请刷新知乎推荐首页后重试。';
};
$('toggle').onclick = () => command(active ? 'stop' : 'start');
$('clear').onclick = () => {
  if (confirm('清空全部 ' + rows.length + ' 条本地记录？已下载的 CSV 不受影响。')) command('clear');
};
$('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([makeCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const now = new Date();
  const stamp = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0,19).replace(/[T:]/g,'-');
  a.download = '知乎选题-' + stamp + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};
chrome.storage.onChanged.addListener(refresh);
refresh();
