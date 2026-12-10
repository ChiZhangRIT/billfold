// 一整页的编辑（编辑信用卡、编辑账户共用的外壳），照 PickNest 的 views/recipeEdit.js：
// - 顶栏「取消 · 标题 · 保存」：「取消」是 .back.text，双栏右栏里照样显示（上一页是那张卡，不是左栏）；⌘S / ⌘回车（别的系统 Ctrl）= 保存，Esc = 取消。
//   回车（iPhone 键盘上的「下一项」）不保存，跳到下一个输入框：不然名字一打完点「完成」就存了一张只有名字的卡
// - 「保存」才存：页面的 validate 查出来的错标在那一格下面（ui/form.js 的 showErr），焦点给页面上第一个错的；没错就页面的 save（在 ctx.mutate 里）。
// - 改了没保存：「取消」、Esc、换页（底栏、侧栏、双栏左栏、浏览器后退）、关标签页都先问「放弃没保存的修改？」（ctx.guard）。
// - 没保存的修改随手另存在本机（billfold.draft.card.<id|new>、billfold.draft.account.<id|new>，只在这台设备上，不同步）：iOS 在后台把 App 关掉也不丢，
//   下次打开同一个编辑页时接着改（上面一句「接着上次没保存的修改」，可以「放弃修改」）；保存、放弃时删掉。打字时 0.4 秒后存，
//   切到后台（app 调 flush）、页面被收起（pagehide）马上存：iOS 页面一隐藏就停掉计时器。
// - 自己管更新（返回 onChange）：别的设备同步来的改动不重画正在改的表单（打的字不能被冲掉）。没改过的表单换成新的样子；改过的保存时
//   只把这一页改过的字段放到这条记录最新的样子上（别的设备改的、这一页没动的字段不被旧值盖回去）。这条在别的设备上删掉了：没改过就离开，改过的保存时问要不要存成新的。
//
// 工作副本（w）是一层平的对象：输入框里的字（金额、天数也是字）、开关、提醒的数组；开卡奖励这种嵌套的字段用 'sub.spend' 这样的键，
// 和 validateCard / validateAccount 返回的错误键一样，错误直接对到那一格。页面负责「记录 ↔ 工作副本」两头的转换。
//
// editPage(main, ctx, opts) → { onChange, flush, cleanup }（页面直接 return 它）
//   opts.title          顶栏的标题
//   opts.draftKey       另存草稿的完整键（billfold.draft.card.new 这种）
//   opts.isNew / id     新建，还是改哪一条
//   opts.current()      这条记录现在的样子（工作副本）；新建的给空白的；记录不在了 → null
//   opts.fix(raw)       草稿里读出来的整理成工作副本（坏了 → null；旧版的草稿缺的字段补默认值）
//   opts.build(form)    画表单（按 form.w），返回几节；放弃草稿、换成别的设备改过的新样子时会再调一次
//   opts.validate(w)    → { 字段键: 文案键 }，没错是 {}
//   opts.save(state, w, id, now)   在 ctx.mutate 里调：存好的记录（id 是 null = 新建）；存不了 → null
//   opts.saved(rec, { created })   存好以后去哪
//   opts.backTo         「取消」回哪（没有上一页时）
//   opts.gone()         记录不在了（没改过时直接离开：回列表 + 提示）
//   opts.goneQ          保存时记录在别的设备上删掉了：问「存成新的？」的那句话
//   opts.remove         最下面的删除（已有的记录）：{ label, title, message, undoLabel, collection, id, to }
//   opts.start(form)    第一次画好以后（新建信用卡时弹选卡面板、焦点）
//   opts.beforeSave(input, form)  检查通过以后、真的存之前（可以不给）：要再问一句的（换了资料库的卡：改正还是产品变更）→ Promise<新的 input | null>，null = 不存了
//   opts.storage        测试给假的 localStorage（不给用 localStorage）
// form（交给 build / start）：w（工作副本）、isNew、resumed（接着草稿改的）、touched(key)（改了 w 以后调：存草稿、去掉这一格的错、跑 live）、
//   live(fn)（改了东西以后要跟着变的：说明、显示哪几格；fn(key)，画好时调一次 fn(null)）、field(key, label, control, opts)（一行，key 给了错误就标在这一行）、
//   register(key, row)（自己做的一行也能接错误：{ err, control, focusEl?, mark? }）、text / date / area / select / seg / check（和 w[key] 绑好的控件）、
//   more(label, kids, open, keys)（收起来的「更多设置」：不常用的几格放进去，收起只是不显示，值照样在、照样存；保存时有错的那一格在里面就先展开；
//   keys 是里面几格的字段键（或者返回它的函数：选没选资料库的卡，格子会挪进挪出），接着草稿改、草稿里改过其中哪一格时一打开就展开）、
//   focusFid(fid)、sid(name)（这一页里不重复的 id）
import { h, icon } from './dom.js';
import { t } from '../i18n.js';
import { field as fieldRow, showErr, composing } from './form.js';
import { canon } from '../core/store.js';
import { isObj } from '../core/util.js';
import { isDay } from '../core/days.js';

const defaultStorage = () => { try { return globalThis.localStorage || null; } catch (e) { return null; } };
/** 工作副本只有字、开关、null 和提醒的数组：JSON 来回一趟就是深拷贝 @param {any} v */
export const clone = v => JSON.parse(JSON.stringify(v));

/**
 * 把 w 里改过的字段（和 from 比）放到 onto 上：别的设备后来改的、这一页没动的字段用 onto 的。
 * 保存时 from 是打开时的样子、onto 是这条记录现在的样子；接着草稿改时 from 是草稿当时打开的样子
 * @param {Record<string, any>} w @param {Record<string, any>} from @param {Record<string, any>} onto
 */
export function rebase(w, from, onto) {
  const out = clone(onto);
  for (const k of Object.keys(w)) if (canon(w[k]) !== canon(from[k])) out[k] = clone(w[k]);
  return out;
}

/**
 * 草稿里读出来的 → 工作副本：按 template（空白的工作副本）的字段一个个取，类型不对的用 template 的；
 * template 里是 null 的（卡种：null / true / false）收 null 和真假；special 里给了的字段用它整理（提醒、状态这类有固定取值的）
 * @param {unknown} raw @param {Record<string, any>} template @param {Record<string, (v: any) => any>} [special]
 */
export function fixWorking(raw, template, special = {}) {
  if (!isObj(raw)) return null;
  /** @type {Record<string, any>} */
  const out = {};
  for (const [k, def] of Object.entries(template)) {
    const v = raw[k];
    if (Object.prototype.hasOwnProperty.call(special, k)) out[k] = special[k](v);
    else if (typeof def === 'string') out[k] = typeof v === 'string' ? v : def;
    else if (typeof def === 'boolean') out[k] = typeof v === 'boolean' ? v : def;
    else if (def === null) out[k] = v === true || v === false ? v : null;
    else out[k] = clone(def);
  }
  return out;
}

/**
 * 地址带 ?focus=…（复核里的「编辑笔记」「去编辑」）：焦点给那一格、滚到中间
 * @param {any} form @param {unknown} focus @param {Record<string, string>} fids
 */
export function focusAsked(form, focus, fids) {
  const fid = typeof focus === 'string' && Object.prototype.hasOwnProperty.call(fids, focus) ? fids[focus] : '';
  const el = fid ? form.focusFid(fid) : null;
  if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
}

/** 回车跳到下一个能打字的框：单行的输入框和多行文本框，藏起来的、禁用的、收起来的「更多设置」里的不算 @param {any} root */
function textFields(root) {
  /** @type {any[]} */
  const out = [];
  (function walk(el) {
    for (const c of el.children || []) {
      if (c.hidden || (c.tagName === 'DETAILS' && !c.open)) continue;
      if (c.tagName === 'TEXTAREA' || (c.tagName === 'INPUT' && isLineType(c))) { if (!c.disabled) out.push(c); } else walk(c);
    }
  })(root);
  return out;
}
/** 单行打字的输入框（日期、勾选框不算） @param {any} el */
function isLineType(el) {
  const type = String((el.getAttribute && el.getAttribute('type')) || el.type || 'text').toLowerCase();
  return type === 'text' || type === 'search';
}

let seq = 0;

/** @param {any} main @param {any} ctx @param {Record<string, any>} opts */
export function editPage(main, ctx, opts) {
  const storage = opts.storage !== undefined ? opts.storage : defaultStorage();
  const isNew = !!opts.isNew;
  const uid = 'ed' + (++seq);
  let done = false;                 // 存好了 / 放弃了 / 删掉了：离开时不再问、不再另存
  let unmounted = false, saving = false;

  // ---------- 另存的草稿 ----------
  function readDraft() {
    try { const d = storage && JSON.parse(storage.getItem(opts.draftKey) || 'null'); return isObj(d) && isObj(d.w) ? d : null; } catch (e) { return null; }
  }
  /** @type {any} */
  let timer = null;
  function persist() {
    clearTimeout(timer); timer = null;
    try { if (!storage) return; if (dirty()) storage.setItem(opts.draftKey, JSON.stringify({ v: 1, w, base, at: Date.now() })); else storage.removeItem(opts.draftKey); } catch (e) { /* 存不下就算了：只是保险 */ }
  }
  const persistSoon = () => { clearTimeout(timer); timer = setTimeout(persist, 400); };
  function dropDraft() { clearTimeout(timer); timer = null; try { if (storage) storage.removeItem(opts.draftKey); } catch (e) { /* 同上 */ } }

  /** 打开时的样子（改没改过和它比） */
  let base = opts.current();
  let w = clone(base);
  let resumed = false;
  const d = readDraft();
  if (d) {
    const dw = opts.fix(d.w), db = isObj(d.base) ? opts.fix(d.base) : null;
    // 草稿里改过的放到这条现在的样子上：草稿存下以后别的设备改的、草稿里没动的字段，显示和保存的都是新的
    if (dw) { w = db ? rebase(dw, db, base) : dw; resumed = true; }
  }
  const dirty = () => canon(w) !== canon(base);
  if (resumed && !dirty()) { dropDraft(); resumed = false; }
  // 在别处换页、点了「放弃」：删掉另存的草稿（不然下次打开又回来了）
  ctx.guard(() => !done && dirty(), () => { done = true; dropDraft(); });

  // ---------- 顶栏 ----------
  const navbar = h('header.navbar.lp-nav.push-nav', null,
    h('button.back.text', { type: 'button', dataset: { fid: 'ed-cancel' }, onclick: () => cancel() }, t('common.cancel')),
    h('h1.nb-title', { tabindex: -1, dataset: { fid: 'lp-title' } }, opts.title),
    h('button.tb-btn.ed-save', { type: 'button', dataset: { fid: 'ed-save' }, onclick: () => save() }, t('common.save')));

  // ---------- 表单 ----------
  /** @type {Map<string, any>} 字段键 → 那一行（错误标在这里）。Map 是建控件的先后，不一定是页面上的（「更多设置」里的格子建得早、放在最下面）：焦点按 DOM 找 */
  const rows = new Map();
  /** @type {((key: string | null) => void)[]} */
  let lives = [];
  /** @type {{ box: any, keys: string[] | (() => string[]) }[]} 「更多设置」和里面几格的字段键（接着草稿改时看要不要展开） */
  let mores = [];
  const body = h('div.ed-body');
  const focusFid = (fid) => { const el = fid ? main.querySelector(`[data-fid="${fid}"]`) : null; if (el) el.focus({ preventScroll: true }); return el; };
  const fidOf = (key) => 'ed-' + String(key).replace(/\./g, '-');
  function touched(key = null) {
    if (done || unmounted) return;
    persistSoon();
    if (key && rows.has(key)) showErr(rows.get(key), null);
    for (const fn of lives) fn(key);
  }
  /** 和 w[key] 绑好的单行输入框；回车跳到下一格（见 onKey） */
  function text(key, attrs = {}) {
    const el = h('input.f-in', { type: 'text', value: w[key], autocomplete: 'off', enterkeyhint: 'next', dataset: { fid: fidOf(key) }, ...attrs,
      oninput: () => { w[key] = el.value; touched(key); } });
    return el;
  }
  /** 日期框：存的日期不是 YYYY-MM-DD（导入的旧写法）时先用文字框，看得到原来写的、能改（日期框放不进去，会显示成空的） */
  function date(key, attrs = {}) {
    const odd = !!w[key] && !isDay(w[key]);
    const on = () => { if (w[key] === el.value) return; w[key] = el.value; touched(key); };
    const el = h('input.f-in.ed-date', { type: odd ? 'text' : 'date', value: w[key], dataset: { fid: fidOf(key) }, ...attrs, oninput: on, onchange: on });
    return el;
  }
  function area(key, attrs = {}) {
    const el = h('textarea.f-in', { rows: 3, value: w[key], dataset: { fid: fidOf(key) }, ...attrs, oninput: () => { w[key] = el.value; touched(key); } });
    return el;
  }
  /** 下拉框：choices = [[值, 字]]；现在的值不在里面（别处写进来的）也加一项，不悄悄丢掉 */
  function select(key, choices, attrs = {}) {
    const list = choices.some(([v]) => v === w[key]) ? choices : [...choices, [w[key], String(w[key])]];
    const el = h('select.f-in', { dataset: { fid: fidOf(key) }, ...attrs, onchange: () => { w[key] = el.value; touched(key); } },
      list.map(([v, label]) => h('option', { value: v, selected: v === w[key] }, label)));
    return el;
  }
  /**
   * 分段按钮（状态、卡种）：choices = [[值, 字]]（值可以是 null / true / false）。选中的就地换样子，不换按钮（焦点、读屏的位置不丢）。
   * el.paint() 按 w[key] 重新标；el.setChoices(新的) 换一组按钮（选卡以后卡种多了「跟资料」）。shown(v)：显示成选中的是哪个（没有资料库的卡时 null 显示成个人卡）
   */
  function seg(key, choices, { shown = (v) => v, label = '' } = {}) {
    const el = h('div.seg.ed-seg', { role: 'group', 'aria-label': label || null });
    let btns = [];
    el.setChoices = (list) => {
      btns = list.map(([v, txt]) => h('button', { type: 'button', dataset: { fid: fidOf(key) + '-' + String(v) }, onclick: () => { w[key] = v; el.paint(); touched(key); } }, txt));
      btns.forEach((b, i) => { b.val = list[i][0]; });
      el.replaceChildren(...btns);
      el.paint();
    };
    el.paint = () => { const cur = shown(w[key]); for (const b of btns) { const on = b.val === cur; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } };
    el.setChoices(choices);
    return el;
  }
  /** 勾选框一行（整行是 label，点字也能勾）；help 给了写在下面 */
  function check(key, label, { help = null } = {}) {
    const box = h('input', { type: 'checkbox', checked: !!w[key], dataset: { fid: fidOf(key) }, onchange: () => { w[key] = box.checked; touched(key); } });
    const row = h('div.f-row.ed-check-row', null, h('label.ed-check', null, box, h('span', null, label)), help ? h('p.f-help', null, help) : null);
    row.control = box;
    return row;
  }
  const form = {
    ctx, isNew,
    get w() { return w; },
    get resumed() { return resumed; },
    touched, focusFid, text, date, area, select, seg, check,
    sid: (name) => `${uid}-${name}`,
    live(fn) { lives.push(fn); },
    field(key, label, control, o = {}) {
      const row = fieldRow(label, control, o);
      if (key) rows.set(key, row);
      return row;
    },
    register(key, row) { rows.set(key, row); return row; },
    /** 收起来的一组（「更多设置」）：open 给 true 的一打开就展开（以前改过里面的值）；展开、收起不改任何值 */
    more(label, kids, open = false, keys = null) {
      const box = h('details.ed-more-box', { open: open || null }, h('summary.ed-more-s', { dataset: { fid: fidOf('more') } }, label), h('div.ed-card', null, ...kids.filter(Boolean)));
      if (keys) mores.push({ box, keys });
      return box;
    },
  };
  function draw() {
    rows.clear();
    lives = [];
    mores = [];
    body.replaceChildren(...opts.build(form).filter(Boolean));
    for (const fn of lives) fn(null);
    // 接着草稿改的：草稿里改过「更多设置」里的哪一格（和这条现在的样子比），一打开就展开，让人看得到要存的是什么。只展开，不动值、不存
    if (resumed) {
      for (const m of mores) {
        const keys = typeof m.keys === 'function' ? m.keys() : m.keys;
        if (keys.some(k => canon(w[k] ?? null) !== canon(base[k] ?? null))) m.box.open = true;
      }
    }
  }

  // 接着草稿改的：上面说一句，可以「放弃修改」（回到这条现在的样子；新建的回到空白）
  let banner = resumed ? h('div.ed-draft', { role: 'status' }, h('span', null, t('edit.draftBack')),
    h('button.btn.small', { type: 'button', dataset: { fid: 'ed-drop' }, onclick: () => discard() }, t('edit.draftDrop'))) : null;
  const del = opts.remove ? h('div.ed-foot', null,
    h('button.btn.block.danger.ed-del', { type: 'button', dataset: { fid: 'ed-del' }, onclick: () => remove() }, icon('trash'), opts.remove.label)) : null;
  draw();
  main.append(navbar, h('div.page.ed-form', null, ...[banner, body, del].filter(Boolean)));

  // ---------- 保存、取消、放弃草稿、删除 ----------
  /** 离开这一页（存好了、放弃了、删掉了）：不再问、不再另存 */
  function leave() { done = true; dropDraft(); ctx.guard(null); }

  async function save() {
    if (saving || done) return;
    let target = isNew ? null : opts.id;
    const cur = isNew ? null : opts.current();
    // 只把这一页改过的放到最新的样子上（编辑的时候别的设备改了别的字段，不被这一页打开时的旧值盖回去）
    const input = cur ? rebase(w, base, cur) : w;
    const errs = opts.validate(input) || {};
    // 一行可以接好几个错误键（期限那一格：月数、天数）：取有错的那个，不能让后面没错的把前面的错清掉。
    // mark：自己做的一行（提醒）要在里面再标出是哪几条
    const byRow = new Map();
    for (const [key, row] of rows) if (!byRow.get(row)) byRow.set(row, errs[key] || null);
    for (const [row, e] of byRow) { showErr(row, e); if (row.mark) row.mark(e); }
    const keys = Object.keys(errs);
    if (keys.length) {
      // 页面上第一个有错的那一行：按 DOM 从上往下找（不在页面上的退回建控件的先后）
      const bad = new Set([...byRow].filter(([, e]) => e).map(([row]) => row));
      const walk = (/** @type {any} */ el) => { if (bad.has(el)) return el; for (const c of el.children || []) { const r = walk(c); if (r) return r; } return null; };
      const row = bad.size ? walk(body) || [...bad][0] : null;
      const el = row ? (row.focusEl ? row.focusEl() : row.control) : null;
      // 有错的格子收在「更多设置」里：展开（每个有错的都是，不然改完上面那个再存才看得到下一个错），焦点给页面上第一个
      for (const r of bad) for (let p = r; p; p = p.parentNode) if (String(p.tagName || p.tag || '').toLowerCase() === 'details') p.open = true;
      if (el) el.focus();
      // 页面上没有那一格的错（不该有）：至少说一声，不能点了保存没反应
      const stray = keys.find(k => !rows.has(k));
      if (stray) ctx.toast(t(errs[stray]));
      return;
    }
    let ready = input;
    if (opts.beforeSave) {
      saving = true;
      try { ready = await opts.beforeSave(input, form); } finally { saving = false; }
      if (!ready || unmounted || done) return;
    }
    if (!isNew && !cur) {
      // 在别的设备上删掉了：存成一条新的（问一下），不然改的全丢了
      saving = true;
      const ok = await ctx.confirm({ message: opts.goneQ, confirmLabel: t('edit.saveNew') });
      saving = false;
      if (!ok || unmounted || done) return;
      target = null;
    }
    const rec = ctx.mutate(s => opts.save(s, ready, target, Date.now()));
    if (!rec) { ctx.toast(t('edit.saveFailed')); return; }
    leave();
    opts.saved(rec, { created: !target });
  }
  async function cancel() {
    if (saving || done) return;
    if (dirty() && !(await ctx.confirm({ message: t('common.discardQ'), cancelLabel: t('common.keepEditing'), confirmLabel: t('common.discard'), danger: true }))) return;
    if (unmounted || done) return;
    leave();
    ctx.back(opts.backTo);
  }
  /** 横幅上的「放弃修改」：丢掉另存的草稿，回到这条现在的样子（新建的回到空白） */
  function discard() {
    dropDraft();
    base = opts.current() || base;
    w = clone(base);
    resumed = false;
    if (banner) { banner.remove(); banner = null; }
    draw();
    focusFid('lp-title');
  }
  async function remove() {
    const r = opts.remove;
    if (!r || saving || done) return;
    if (!(await ctx.confirm({ title: r.title, message: r.message, confirmLabel: t('common.delete'), danger: true }))) return;
    if (unmounted || done) return;
    // 先离开再删（照 PickNest）：不在这一页上演一遍「不在了」；删掉以后 10 秒内能撤销，过了在「最近删除」里
    leave();
    ctx.navigate(r.to, { replace: true });
    ctx.remove(r.collection, r.id, { undoLabel: r.undoLabel });
  }

  // Esc = 取消、⌘S / ⌘回车（别的系统 Ctrl）= 保存、回车 = 下一格（面板开着时是面板自己的键）。
  // 听这一页自己（照 PickNest）：双栏时左栏的 Esc 不能连带把右栏的编辑取消了
  function onKey(e) {
    if (composing(e) || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if ((e.metaKey || e.ctrlKey) && (String(e.key).toLowerCase() === 's' || e.key === 'Enter')) { e.preventDefault(); save(); return; }
    if (e.key === 'Escape') { e.preventDefault(); cancel(); return; }
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && isLineType(e.target)) {
      e.preventDefault();
      const all = textFields(main), i = all.indexOf(e.target);
      const next = i >= 0 ? all[i + 1] : null;
      if (next) next.focus(); else e.target.blur();
    }
  }
  main.addEventListener('keydown', onKey);
  // 页面被收起（关标签页、Safari 换页）：马上存一份，之后可能直接没了
  const onPageHide = () => { if (!done) persist(); };
  window.addEventListener('pagehide', onPageHide);

  if (opts.start) opts.start(form);

  return {
    // 别的设备同步来的改动：没改过的表单换成新的样子（焦点放回同一格）；改过的不动，保存时再合（见 save）。
    // 这条在别的设备上删掉了：没改过就离开；改过的留着，保存时问要不要存成新的
    onChange() {
      if (done || unmounted || saving || isNew) return;
      const cur = opts.current();
      if (!cur) { if (!dirty()) { leave(); opts.gone(); } return; }
      if (dirty() || canon(cur) === canon(base)) return;
      const a = document.activeElement, fid = a && a.dataset && main.contains(a) ? a.dataset.fid : null;
      base = cur;
      w = clone(cur);
      draw();
      if (fid) focusFid(fid);
    },
    // 切到后台（app 在 visibilitychange → hidden 时调）：马上存，不等 0.4 秒
    flush() { if (!done) persist(); },
    cleanup() {
      unmounted = true;
      main.removeEventListener('keydown', onKey);
      window.removeEventListener('pagehide', onPageHide);
      if (!done) persist(); else dropDraft();
    },
  };
}
