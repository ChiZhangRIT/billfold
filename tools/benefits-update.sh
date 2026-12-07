#!/bin/zsh
# 每周一次的「资料联网核对」：launchd 每周一跑（模板 tools/com.billfold.benefits.plist，装法：在「终端」里跑 node tools/benefits-install.mjs），也可以手动跑：zsh tools/benefits-update.sh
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
exec "$NODE" tools/benefits-run.mjs "$@"
