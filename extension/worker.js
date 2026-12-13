const { session, local } = chrome.storage;

// Serialize writes so a late batch cannot undo a stop or clear.
let queue = Promise.resolve();
function enqueue(job) {
  const result = queue.then(job);
  queue = result.catch(console.error);
  return result;
}

async function stop(tabId, error = '') {
  await session.set({ active: null, error });
  await chrome.action.setBadgeText({ text: error ? '!' : '' });
  if (tabId != null) await chrome.tabs.sendMessage(tabId, { type: 'stop' }).catch(() => {});
}

async function handle(msg, sender) {
  const { active } = await session.get('active');
  const source = sender.tab?.id;
  if (msg.type === 'resume') return active && active.tabId === source ? active.token : null;
  if (msg.type === 'append') {
    if (!active || source !== active.tabId || msg.token !== active.token) return;
    const existing = await local.get(msg.rows.map(row => row.key));
    const batch = {};
    const time = Date.now();
    msg.rows.forEach((row, index) => {
      const old = batch[row.key] || existing[row.key];
      if (!old) {
        batch[row.key] = { ...row, time, index };
      } else if (Object.entries(row.metrics).some(([k, v]) => old.metrics?.[k] !== v)) {
        // Keep the original URL and order when counts load later or change.
        batch[row.key] = { ...old, metrics: { ...old.metrics, ...row.metrics } };
      }
    });
    try {
      if (Object.keys(batch).length) await local.set(batch);
    } catch {
      await stop(source, '保存失败，采集已停止。请导出已有记录，清空后重试。');
    }
    return;
  }
  if (sender.url !== chrome.runtime.getURL('popup.html')) return;
  if (msg.type === 'start' && !active) {
    const token = crypto.randomUUID();
    const tabId = msg.tabId;
    const ok = await chrome.tabs.sendMessage(tabId, { type: 'start', token }).catch(() => false);
    if (!ok) throw Error('请打开知乎推荐首页，刷新后再开始。');
    await session.set({ active: { tabId, token }, error: '' });
    await chrome.action.setBadgeBackgroundColor({ color: '#007762' });
    await chrome.action.setBadgeText({ text: 'ON' });
  } else if (msg.type === 'stop' && active) {
    await stop(active.tabId);
  } else if (msg.type === 'clear' && !active) {
    await local.clear();
    await stop();
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  enqueue(() => handle(msg, sender)).then(value => reply(value ?? null), e => reply({ error: e.message }));
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => enqueue(async () => {
  const { active } = await session.get('active');
  if (active?.tabId === tabId) await stop();
}));
