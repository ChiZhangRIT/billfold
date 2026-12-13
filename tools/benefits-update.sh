#!/bin/zsh
# launchd 固定 BILLFOLD_SCOPE=held：每天唤醒，按七天排班分批核对（tools/benefits-weekly.mjs）；明确传参数时仍是手动单批核对。
# 真正做事的是 tools/benefits-run.mjs（锁、仓库干不干净、联网检查、开所选助手（默认 Codex）核对、超时、判定成功 / 部分 / 失败、记录）；这里只找到 node 交给它。
# 退出码照它的：0 成功、3 部分、4 没成功（含网络被拦）、5 已经有一个在跑、6 仓库有没提交的修改、7 超时、8 漏了卡（结果不完整）、2 用法不对或没装好。
# 记录在 ~/Library/Logs/billfold-benefits.log，最近一次的结果在 ~/Library/Logs/billfold-benefits-last.json
set -u
REPO="${0:A:h:h}"
cd "$REPO" || exit 2
NODE="${NODE_BIN:-$(command -v node)}"
if [[ -z "$NODE" ]]; then
  mkdir -p "$HOME/Library/Logs"
  echo "$(date -u '+%Y-%m-%dT%H:%M:%SZ') status=failed exit=2 找不到 node（launchd 用的是 zsh -l 的 PATH）" >> "$HOME/Library/Logs/billfold-benefits.log"
  exit 2
fi
# 后台诊断（Billfold Launcher 的 diagnose 用）：zsh 读得到这个脚本、进得了仓库，再看 Node 和它启动的 Git、Codex；只读，不联网、不启动模型
if [[ "$#" -eq 1 && "$1" == "--diagnose" ]]; then
  exec "$NODE" tools/background-check.mjs --via zsh-node
fi
if [[ "${BILLFOLD_SCOPE:-}" == "held" && "$#" -eq 0 ]]; then
  exec "$NODE" tools/benefits-workspace.mjs
fi
exec "$NODE" tools/benefits-run.mjs "$@"
