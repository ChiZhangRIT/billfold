// 页面共用的小部件：状态的小标签（照 Notion 的颜色习惯）、进度条（福利用了多少、开卡奖励花了多少）、
// 「标签 — 值」的一组（卡和账户的资料）、一节（组名 + 内容 + 下面一句）。样子在 styles.css 的 .pill、.meter、.facts。
import { h } from './dom.js';

/**
 * 状态的小标签：tone 是 ok 绿（正常、已出 5/24）、warn 琥珀（消费中、等待奖励、AU）、hot 红（计入 5/24）、
 * done 紫（已关户）、muted 灰（已关卡、不知道）。颜色只是辅助，字本身要说清楚（读屏、色弱）
 * @param {string} text @param {'ok' | 'warn' | 'hot' | 'done' | 'muted'} [tone] @param {{ cls?: string }} [opts]
 */
export function pill(text, tone = 'muted', { cls = '' } = {}) {
  return h('span.pill.pill-' + tone + (cls ? '.' + cls : ''), null, text);
}

/**
 * 进度条：used / cap（cap 不是正数时整条是空的）。role=progressbar，读屏念 label 和「已用多少」：
 * label 写清楚是什么（「Marriott Brilliant 餐饮额度已用 $10，共 $25」），数字也写在旁边的字里，不只靠条
 * @param {number} used @param {number | null} cap @param {{ label?: string, tone?: 'accent' | 'ok' | 'warn' }} [opts]
 */
export function meter(used, cap, { label = '', tone = 'accent' } = {}) {
  const max = cap && cap > 0 ? cap : 0;
  const v = Math.max(0, Math.min(used || 0, max));
  const pct = max ? Math.round((v / max) * 1000) / 10 : 0;
  return h('div.meter.meter-' + tone, { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(max), 'aria-valuenow': String(v), 'aria-label': label || null },
    h('span.meter-fill', { style: { width: pct + '%' } }));
}

/**
 * 「标签 — 值」的一组（卡、账户的资料）：rows = [[标签, 值（字或元素）, { fid, cls }?], …]，值是 null / '' 的那一行不画。
 * 用 <dl>：读屏按「标签：值」念
 * @param {([string, any] | [string, any, { cls?: string }] | null | false)[]} rows
 */
export function facts(rows) {
  const items = rows.filter(r => r && r[1] != null && r[1] !== '');
  return h('dl.facts', null, items.map(r => h('div.fact' + (r[2] && r[2].cls ? '.' + r[2].cls : ''), null, h('dt', null, r[0]), h('dd', null, r[1]))));
}

/**
 * 能收起来的一节（参考资料：怎么花点、提示、申卡规则、资料来源……日常不用看的）：组名在 summary 里，默认收起；
 * open / onToggle 让重画以后还是原来的样子（同步、记一笔都会重画）；mark 是收起时也看得到的一句（「有待确认」、核对状态）。
 * 收起只是不显示，里面的东西照样在（读屏、查找都还能看到展开后的内容）
 * @param {string} title @param {any} kids @param {{ id?: string, open?: boolean, onToggle?: ((open: boolean) => void) | null, mark?: string, cls?: string }} [opts]
 */
export function fold(title, kids, { id = '', open = false, onToggle = null, mark = '', cls = '' } = {}) {
  return h('section.sec.fold' + (cls ? '.' + cls : ''), { id: id ? 'sec-' + id : null },
    h('details.fold-d', { open: open || null, ontoggle: (/** @type {any} */ e) => { if (onToggle) onToggle(!!e.target.open); } },
      h('summary.fold-s', { dataset: { fid: 'fold-' + (id || title) } }, h('h2.group-h', null, title), mark ? h('span.fold-mark', null, mark) : null),
      h('div.fold-body', null, kids)));
}

/**
 * 一节：组名（h2.group-h）+ 内容 + 下面一句小字。id 给了就是 sec-<id>（概览、卡片页滚到某一节用）
 * @param {string | null} title @param {any} kids @param {{ foot?: any, id?: string, cls?: string, action?: any, level?: 2 | 3 }} [opts] action：组名右边的按钮（「全部福利 ›」）；
 *   level 3：大组里的小组（福利页「额度与优惠」下面按重置日的几组）
 */
export function sec(title, kids, { foot = null, id = '', cls = '', action = null, level = 2 } = {}) {
  return h('section.sec' + (cls ? '.' + cls : ''), { id: id ? 'sec-' + id : null },
    title || action ? h('div.sec-head', null, title ? h((level === 3 ? 'h3' : 'h2') + '.group-h', null, title) : h('span'), action) : null,
    kids,
    foot ? h('div.group-foot', null, foot) : null);
}
