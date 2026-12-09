// 设置（#/settings），从上到下和 PickNest 一样：语言（没有组名）、同步（「多设备同步」，右边是同步状态的小标签，进 #/settings/sync，views/sync.js）、
// 积分估值（进 #/settings/values，views/values.js：每种积分每点值几美分，「用哪张卡」按它算）、外观、数据（「备份与恢复」进 #/settings/data，views/data.js，
// 里面也有「从 Notion 导入」；「最近删除」进 #/deleted，「需要复核」进 #/review，后面都是几项）、关于（版本号、内置的信用卡资料有几张卡、什么时候核对的、
// 怎么核对：Mac 上的每周核对与每日分批续跑、装没装这里看不到（不猜）、要推送发布才更新；新版本下载好了也在这里说）。
// 每组下面一句：同步说仓库 / 没开时说是什么，积分估值说改过几种（没改过说这是什么），数据说上次备份是几天前。
// 语言、外观是本机设置（billfold.local），改了不通知订阅者：外观换完就地更新这一组按钮（不换掉按钮，焦点和读屏的位置不丢），
// 换语言由 app 就地重画所有页面（保留滚动；下拉框带 data-fid，重画后焦点回到它上面）。
// 自己管更新（返回 onChange）：数据变了（别的设备同步来的、撤销）只改「最近删除」后面的数和几组下面的那句，不整页重画。
import { h, linkTo, topBar } from '../ui/dom.js';
import { LANGS, LANG_LABELS, t } from '../i18n.js';
import { deletedCount } from '../core/deleted.js';
import { reviewItems } from '../core/review.js';
import { catalogStats } from '../core/catalog.js';
import { cppOf, cppDefault } from '../core/earn.js';
import { fmtDate } from '../core/days.js';
import { syncPage } from './sync.js';
import { dataPage, backupReminder } from './data.js';
import { valuesPage } from './values.js';

const THEMES = ['auto', 'light', 'dark'];
// 中英文写在一起：不管现在是哪种语言都找得到。中文那一半跟着界面写简体 / 繁体（繁体界面里冒出一个简体字很扎眼，读屏也按 zh-TW 念）
const LANG_ROW = { 'zh-Hans': '语言 / Language', 'zh-Hant-TW': '語言 / Language', en: 'Language / 语言' };

const sec = (id, title, kids, foot = null) => h('section.set-sec', { id: id ? 'set-' + id : null },
  title ? h('h2.group-h', null, title) : null, h('div.group', null, kids), foot);
// 只有一个下拉框时整行是 <label>（点哪里都行）；分段按钮用 <div>，免得点文字误按第一个按钮
const row = (label, control) => h((/^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName) ? 'label' : 'div') + '.group-row.set-row', null,
  h('span.set-label', null, label), control);

/**
 * 改过估值的积分有几种：同步的设置里 cpp.<积分> 和默认不一样的。core/earn.js 的 cppOf 已经把不是正数的、返现的、不认识的积分当成默认，
 * setCpp 把恢复默认存成 null：比 cppOf 和 cppDefault 就不会把这些算成「改过」
 * @param {any} state
 */
const changedValues = state => Object.keys((state && state.settings) || {})
  .filter(k => k.startsWith('cpp.'))
  .filter(k => { const p = k.slice(4), d = cppDefault(p); return d != null && cppOf(state, p) !== d; }).length;

/**
 * 关于里那一句：内置的信用卡资料有几张卡、最近一次成功核对是哪天、还有几张没核对成功；最近一次核对没成功（网页打不开、只核对了一部分）的另说一句
 * （core/catalog.js 的 catalogStats，按这台设备现在装着的资料版本；离线 App，不放链接） @param {string} lang
 */
function catalogLine(lang) {
  const st = catalogStats();
  const tried = st.tried && st.pending ? t('set.catalogPending', { date: fmtDate(st.tried, lang), m: st.pending }) : '';
  if (!st.verified) return t('set.catalogNone', { n: st.cards }) + tried;
  const date = fmtDate(st.newest, lang);
  return (st.unverified ? t('set.catalogSome', { n: st.cards, date, m: st.unverified }) : t('set.catalogAll', { n: st.cards, date })) + tried;
}

export function render(main, params, ctx) {
  if (params.sub === 'sync') return syncPage(main, params, ctx);
  if (params.sub === 'data') return dataPage(main, params, ctx);
  if (params.sub === 'values') return valuesPage(main, params, ctx);
  const page = h('div.page.set');
  const updateLine = h('p.small.set-update', { role: 'status' }, t('set.updateReady'));
  const langRow = LANG_ROW[ctx.lang()] || LANG_ROW['zh-Hans'];
  // 没有按钮也有吸顶的第一行（空的，ui/dom.js 的 topBar）：主屏幕 App 不画顶上的模糊，大标题和别的顶层页面一样高
  main.append(topBar(), h('header.page-head', null, h('h1.lt', null, t('nav.settings'))), page);

  function themeSeg() {
    const cur = THEMES.includes(ctx.local.theme) ? ctx.local.theme : 'auto';
    const buttons = THEMES.map(v => h('button', {
      type: 'button', class: v === cur ? 'on' : null, 'aria-pressed': String(v === cur), dataset: { fid: 'set-theme-' + v },
      onclick: () => { ctx.setTheme(v); mark(v); },
    }, t('set.theme.' + v)));
    const mark = v => buttons.forEach((b, i) => { b.classList.toggle('on', THEMES[i] === v); b.setAttribute('aria-pressed', String(THEMES[i] === v)); });
    return h('div.seg.set-seg', { role: 'group', 'aria-label': t('set.theme') }, buttons);
  }

  // 名称：卡和账户显示自己起的名字还是官方名称（同步的设置 names）
  function namesSeg() {
    const cur = ctx.state.settings.names === 'official' ? 'official' : 'mine';
    const opts = [['mine', t('set.namesMine')], ['official', t('set.namesOfficial')]];
    const buttons = opts.map(([v, label]) => h('button', {
      type: 'button', class: v === cur ? 'on' : null, 'aria-pressed': String(v === cur), dataset: { fid: 'set-names-' + v },
      onclick: () => { ctx.setSetting('names', v === 'official' ? 'official' : undefined); mark(v); },
    }, label));
    const mark = v => buttons.forEach((b, i) => { b.classList.toggle('on', opts[i][0] === v); b.setAttribute('aria-pressed', String(opts[i][0] === v)); });
    return h('div.seg.set-seg', { role: 'group', 'aria-label': t('set.names') }, buttons);
  }

  const go = (path, label, extra = null) => h('a.group-row.set-row.go', { href: '#' + path, onclick: linkTo(ctx, path) }, h('span.set-label', null, label), extra);
  // 下面那几句和「最近删除」后面的数：就地改字，元素不换（onChange、同步状态变了时）
  const syncFoot = h('div.group-foot');
  const valuesFoot = h('div.group-foot');
  const backupFoot = h('div.group-foot');
  const deletedN = h('span.set-count');
  const reviewN = h('span.set-count');
  function paintSync() {
    const st = ctx.sync ? ctx.sync.status() : { on: false };
    syncFoot.textContent = st.on ? (st.repo ? t('set.syncRepo', { repo: st.repo }) : '') : t('set.syncOffFoot');
    syncFoot.hidden = !syncFoot.textContent;
  }
  // 积分估值是同步的设置：别的设备改了、撤销了，这一句跟着变
  function paintValues() {
    const n = changedValues(ctx.state);
    valuesFoot.textContent = n ? t('set.valuesChanged', { n }) : t('set.valuesFoot');
  }
  function paintData() {
    const n = deletedCount(ctx.state);
    deletedN.textContent = n ? String(n) : '';           // 和 Babble 一样：没有删掉的就不写 0
    const r = reviewItems(ctx.state, ctx.today()).length;
    reviewN.textContent = r ? String(r) : '';
    const b = backupReminder(ctx);
    backupFoot.textContent = b.text;
    backupFoot.classList.toggle('set-warn', b.stale);     // 还没备份过、30 天以上没备份：琥珀色
  }

  page.append(
    // 语言放最上面、不要组名：标题三种语言都写，不管现在是哪种语言都找得到
    sec('lang', null, [row(langRow, h('select.set-in.set-select', { 'aria-label': langRow, dataset: { fid: 'set-lang' }, onchange: (e) => ctx.setLang(e.target.value) },
      LANGS.map(l => h('option', { value: l, lang: l, selected: l === ctx.lang() }, LANG_LABELS[l]))))]),
    // 同步那一行本身是链接：里面的状态标签不能再是链接（app 换新标签时照原来的样子换）
    sec('sync', t('set.syncH'), [go('/settings/sync', t('set.sync'), ctx.syncBadge ? ctx.syncBadge({ link: false }) : null)], syncFoot),
    sec('values', t('set.valuesH'), [go('/settings/values', t('val.title'))], valuesFoot),
    sec('names', t('set.namesH'), [row(t('set.names'), namesSeg())], h('div.group-foot', null, t('set.namesFoot'))),
    sec('look', t('set.lookH'), [row(t('set.theme'), themeSeg())]),
    sec('data', t('set.dataH'), [
      go('/settings/data', t('set.data')),
      go('/deleted', t('deleted.title'), deletedN),
      go('/review', t('rev.title'), reviewN),
    ], backupFoot),
    h('section.set-sec#set-about', null, h('h2.group-h', null, t('set.aboutH')),
      h('div.card.set-about', null,
        h('div.set-about-top', null,
          h('img', { src: 'icons/icon-180.png', alt: '', width: 48, height: 48, onerror: (e) => e.target.remove() }),
          h('div', null, h('b', null, t('common.appName')), h('p.small.muted', null, t('set.aboutLine')))),
        h('p.small', null, t('set.about1')),
        h('p.small.muted.set-catalog', null, catalogLine(ctx.lang())),
        // 网页 App 不知道 Mac 上的定时任务装没装、跑没跑：只说怎么核对、怎么查、怎么才会更新，不显示猜的状态
        h('div.set-check', null, ['set.checkHow', 'set.checkTask', 'set.checkPush'].map(k => h('p.small.muted', { dataset: { k } }, t(k)))),
        h('p.small.muted.set-version', null, t('set.version', { v: ctx.build })),
        updateLine)),
  );
  paintSync();
  paintValues();
  paintData();
  if (ctx.on) ctx.on('sync', paintSync);
  // 新版本下载好了（app.js 在启动、切回来时检查）：说一声，关掉再打开就用上
  function paintUpdate() { updateLine.hidden = !(ctx.updateReady && ctx.updateReady()); }
  paintUpdate();
  if (ctx.on) ctx.on('update', paintUpdate);
  return { onChange() { paintValues(); paintData(); } };
}
