const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { analyze } = require('./jev');
const port = Number(process.env.PORT || 3876);
const config = path.join(__dirname, '../.env');
function getKey() {
  return fs.existsSync(config)
    ? fs
        .readFileSync(config, 'utf8')
        .match(/^TYPESAFE_API_KEY=(.*)$/m)?.[1]
        ?.trim() || ''
    : '';
}
const assets = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/data.js': ['data.js', 'text/javascript'],
  '/papa.js': [
    '../../node_modules/papaparse/papaparse.min.js',
    'text/javascript',
  ],
};
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  const send = (status, data) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
    });
    res.end(JSON.stringify(data));
  };
  const host = req.headers.host;
  if (!['127.0.0.1:' + port, 'localhost:' + port].includes(host))
    return send(403, {});
  try {
    if (req.method === 'GET' && Object.hasOwn(assets, req.url)) {
      const [file, mime] = assets[req.url];
      res.setHeader('Content-Type', mime + '; charset=utf-8');
      return res.end(fs.readFileSync(path.join(__dirname, 'public', file)));
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json'
    )
      return send(403, {});
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 500000) return send(413, { error: '请求过大' });
    }
    const body = JSON.parse(raw);
    if (req.url === '/settings') {
      if (Object.hasOwn(body, 'key')) {
        if (
          typeof body.key !== 'string' ||
          !/^[\x21-\x7e]{1,512}$/.test(body.key)
        )
          return send(400, { error: '请填写有效密钥' });
        fs.writeFileSync(config, 'TYPESAFE_API_KEY=' + body.key + '\n', {
          mode: 0o600,
        });
      }
      return send(200, { key: getKey() });
    }
    if (req.url !== '/analyze') return send(404, {});
    const key = getKey();
    if (!key) return send(401, { error: '请先配置 API Key' });
    const { rows, topics, rubric } = body;
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > 20 ||
      !Array.isArray(topics) ||
      !topics.length ||
      topics.length > 20 ||
      topics.some((v) => typeof v !== 'string' || !v.trim()) ||
      typeof rubric !== 'string' ||
      !rubric.trim() ||
      rows.some((r) => typeof r.title !== 'string' || !r.title.trim())
    )
      return send(400, { error: '请检查标题、类型和标准' });
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    const results = await analyze(key, rows, topics, rubric, controller.signal);
    send(200, { results });
  } catch (e) {
    if (!res.destroyed)
      send(e.status || 502, {
        error: e.status ? e.message : '请求失败，请检查网络和模型服务',
      });
  }
});
server.listen(port, '127.0.0.1', () =>
  console.log('找选题 http://127.0.0.1:' + port),
);
