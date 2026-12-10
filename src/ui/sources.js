// 「资料来源与核对详情」里的几样（卡片页、「用哪张卡」查商家共用）：出处链接、积分计划 / 发卡行 / 商家这种共用实体自己的核对记录。
// 说法在两处一样；每个实体用自己的记录，不拿卡的日子顶替
import { h, icon } from './dom.js';
import { t, listJoin } from '../i18n.js';
import { sharedCheck } from '../core/catalog.js';
import { fmtDate, isDay } from '../core/days.js';

/** 出处的链接：只认 http / https，显示域名（去掉 www.）；认不出的不画 @param {unknown} s */
export function sourceOf(s) {
  try {
    const u = new URL(String(s));
    return /^https?:$/.test(u.protocol) ? { href: u.href, host: u.hostname.replace(/^www\./, '') } : null;
  } catch (e) { return null; }
}

/** 出处链接（新标签页打开；只认 http / https）；一个都没有 → null @param {unknown} list */
export function srcLinks(list) {
  const links = (Array.isArray(list) ? list : []).map(sourceOf).filter(Boolean);
  // 同一个网站有好几页：在域名后面编号，不然看起来像重复的同一个链接
  const total = links.reduce((m, u) => m.set(u.host, (m.get(u.host) || 0) + 1), new Map()), seen = new Map();
  const label = (/** @type {{ host: string }} */ u) => { const n = (seen.get(u.host) || 0) + 1; seen.set(u.host, n); return total.get(u.host) > 1 ? `${u.host} ${n}` : u.host; };
  return links.length ? h('p.cd-src', null, h('span', null, t('card.sources')), links.map((u, i) => [i ? ' · ' : null,
    h('a.cd-src-a', { href: u.href, target: '_blank', rel: 'noopener noreferrer' }, h('span', null, label(u)), icon('open', { cls: 'cd-src-ic' }))])) : null;
}

/**
 * 共用实体待确认的一项：「过期规则（打不开）」「第 2 条规则（条款不明确）」「「美国门店」这种买法（打不开）」「「Prime Visa 5%」这条规则（几处说法不一样）」
 * @param {{ what: string, why: string }} o @param {(kind: string, key: string) => string} [label] 商家的买法、规则 → 给人看的名字（没有 → ''，照编号写）
 */
export const sharedOpenText = (o, label = () => '') => {
  const [kind, n] = String(o.what).split(':');
  const name = kind === 'rule' || kind === 'channel' ? label(kind, n) : '';
  const what = kind === 'rule' ? (name ? t('card.chk.ruleOf', { name }) : t('card.chk.rule', { n: Number(n) + 1 })) : kind === 'channel' ? t('card.chk.channel', { name: name || n }) : t('card.chk.' + kind);
  return what + t('card.chk.why', { why: t('card.chk.why.' + o.why) });
};

/**
 * 积分计划、发卡行、商家：它们自己的记录（最近完整成功、之后没核对完 / 没成功、只核对过一部分、没核对过）
 * @param {string} entity @param {string} lang @param {(kind: string, key: string) => string} [label] 见 sharedOpenText
 */
export function sharedCheckLine(entity, lang, label) {
  const ch = sharedCheck(entity);
  const day = (/** @type {string} */ d) => fmtDate(d, lang);
  const open = ch && ch.result !== 'ok' && Array.isArray(ch.open) ? listJoin(ch.open.filter((/** @type {any} */ o) => o.what !== 'coverage').map((/** @type {any} */ o) => sharedOpenText(o, label)), lang) : '';
  const failed = ch && ch.result === 'failed';
  const key = (/** @type {string} */ withOpen, /** @type {string} */ none) => (open ? withOpen : none);
  return !ch ? t('card.src.chkNever')
    : isDay(ch.ok) && ch.result === 'ok' ? t('card.src.chkOk', { date: day(ch.ok) })
      : isDay(ch.ok) ? t(failed ? key('card.src.chkOkThenFailed', 'card.src.chkOkThenFailedNone') : key('card.src.chkOkThen', 'card.src.chkOkThenNone'), { date: day(ch.ok), at: day(ch.at), open })
        : t(failed ? key('card.src.chkTried', 'card.src.chkTriedNone') : key('card.src.chkPartial', 'card.src.chkPartialNone'), { date: day(ch.at), open });
}
