(() => {
  const selector = '.Topstory-recommend .ContentItem-title a[href], .TopstoryItem-isRecommend .ContentItem-title a[href]';
  let token, timer;
  let seen = new WeakMap();

  function readMetrics(card) {
    const metrics = {};
    const actions = card?.querySelector('.ContentItem-actions');
    if (!actions) return metrics;
    for (const button of actions.querySelectorAll('button')) {
      const text = button.textContent.replace(/[\u200b\ufeff]/g, '').trim();
      const label = button.getAttribute('aria-label') || '';
      const combined = text + ' ' + label;
      let field;
      if (combined.includes('赞同') || button.matches('.VoteButton:not(.VoteButton--down)')) field = 'votes';
      else if (combined.includes('评论') || button.querySelector('.ZDI--ChatBubbleFill24')) field = 'comments';
      else if (combined.includes('收藏') || button.querySelector('.Zi--Star')) field = 'favorites';
      else if (combined.includes('喜欢') || button.querySelector('.Zi--Heart, .ZDI--HeartFill24')) field = 'likes';
      else continue;
      const number = combined.replace(/[,，]/g, '').match(/(\d+(?:\.\d+)?)\s*([万亿千kKwW]?)/);
      if (number) {
        const scale = { 万: 10000, 亿: 100000000, 千: 1000, k: 1000, w: 10000 };
        metrics[field] = Math.round(Number(number[1]) * (scale[number[2].toLowerCase()] || 1));
      } else if (/^(赞同|添加评论|收藏|喜欢)$/.test(text)) {
        metrics[field] = 0;
      }
    }
    return metrics;
  }
  const home = () => location.pathname === '/';

  // The page owns the scroll loop so closing the popup does not interrupt it.
  let scrollTimer, speed = 720, remainder = 0;
  function updateSpeed(value) {
    if (Number.isInteger(value) && value >= 20 && value <= 10000) {
      speed = value;
      remainder = 0;
    }
  }
  function setScrolling(enabled) {
    clearTimeout(scrollTimer);
    scrollTimer = undefined;
    if (!enabled || !home()) return;
    function tick() {
      if (!window.document || !chrome.runtime.id) return;
      let delay = 500;
      if (home() && !document.hidden && document.querySelector('.Topstory-recommend, .TopstoryItem-isRecommend')) {
        const before = window.scrollY;
        // Carry fractions across the 20 ticks per second.
        remainder += speed;
        const top = Math.floor(remainder / 20);
        remainder %= 20;
        window.scrollBy({ top, behavior: 'instant' });
        // Wait for the next batch if the page has reached its current end.
        if (window.scrollY > before) delay = 50;
      }
      scrollTimer = setTimeout(tick, delay);
    }
    tick();
  }
  window.addEventListener('pagehide', () => setScrolling(false));

  function scan() {
    timer = undefined;
    if (!token || !home()) return;
    const rows = [];
    for (const a of document.querySelectorAll(selector)) {
      const title = a.textContent.replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
      if (!title || !/^https?:\/\//.test(a.href)) continue;
      const url = new URL(a.href);
      if (!/(^|\.)zhihu\.com$/.test(url.hostname)) continue;
      const key = url.origin + url.pathname.replace(/\/$/, '');
      const metrics = readMetrics(a.closest('.TopstoryItem') || a.closest('.ContentItem'));
      const signature = key + JSON.stringify(metrics);
      if (seen.get(a) === signature) continue;
      seen.set(a, signature);
      rows.push({ key, title, href: url.href, metrics });
    }
    if (rows.length) chrome.runtime.sendMessage({ type: 'append', token, rows });
  }

  const observer = new MutationObserver(() => {
    if (!window.document || !chrome.runtime.id) return stop();
    if (!timer && home()) timer = setTimeout(scan, 120);
  });

  function stop() {
    observer.disconnect();
    clearTimeout(timer);
    timer = token = undefined;
    seen = new WeakMap();
  }

  function start(id) {
    stop();
    token = id;
    observer.observe(document.body, {
      childList: true, subtree: true, characterData: true, attributeFilter: ['href', 'aria-label']
    });
    scan();
  }

  let changed = false;
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.type === 'start') {
      if (!home()) return reply(false);
      changed = true;
      start(msg.token);
      reply(true);
    } else if (msg.type === 'stop') {
      changed = true;
      stop();
      reply(true);
    } else if (msg.type === 'flush') {
      clearTimeout(timer);
      scan();
      reply(true);
    } else if (msg.type === 'speed') {
      updateSpeed(msg.speed);
      reply(speed);
    } else if (msg.type === 'scroll') {
      updateSpeed(msg.speed);
      setScrolling(msg.enabled);
      reply(scrollTimer !== undefined);
    } else if (msg.type === 'pageState') {
      reply({ home: home(), scrolling: scrollTimer !== undefined });
    }
  });

  chrome.runtime.sendMessage({ type: 'resume' }).then(id => {
    if (!changed && id) start(id);
  });
})();
