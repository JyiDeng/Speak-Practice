#!/bin/bash
# SpeakLab 登录自启脚本：拉起本地服务，就绪后打开页面。
# 数据目录沿用项目 data/，不做任何清理或迁移。

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)" || exit 1
NODE_BIN="/opt/homebrew/bin/node"
URL="http://127.0.0.1:5188"

cd "$PROJECT_DIR" || exit 1

# 若已有服务在跑，只打开页面，不重复启动（避免端口冲突）。
# 注意：这里不能直接 exit 0 —— 那样 launchd 会认为任务完成、不再保活，
# 等原来的服务停掉后就再也没人拉起。改为留守监测，原服务一停就退出，
# 交给 launchd 按 KeepAlive 重新拉起本脚本（此时下面的启动分支会接管）。
if /usr/bin/curl -sf "$URL/api/health" >/dev/null 2>&1; then
  /usr/bin/open "$URL"
  while /usr/bin/curl -sf "$URL/api/health" >/dev/null 2>&1; do
    sleep 5
  done
  exit 1
fi

# 等服务就绪后打开默认浏览器页面。
(
  for i in $(seq 1 30); do
    if /usr/bin/curl -sf "$URL/api/health" >/dev/null 2>&1; then
      /usr/bin/open "$URL"
      break
    fi
    sleep 1
  done
) &

exec "$NODE_BIN" server/index.mjs
