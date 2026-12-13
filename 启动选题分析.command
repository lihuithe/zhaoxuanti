#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
url=http://127.0.0.1:3876/
if curl -fsS "$url" 2>/dev/null | grep -q '找选题 · 深度视频选题分析'; then
  open "$url"
  exit
fi
if ! command -v node >/dev/null; then
  echo '请先安装 Node.js 22 或更新版本'
  exit 1
fi
[[ -f node_modules/papaparse/papaparse.min.js ]] || npm ci --omit=dev || exit 1
(sleep 1; if curl -fsS "$url" 2>/dev/null | grep -q '找选题 · 深度视频选题分析'; then open "$url"; fi) &
exec node analyzer/server.js
