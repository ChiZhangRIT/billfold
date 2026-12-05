// 设置 → 备份与恢复（#/settings/data）：
//   备份：「导出备份」（一个 JSON 文件；没有令牌、没有本机设置），能把文件交给系统分享的浏览器（iPhone、iPad，Mac 上的 Safari 也行）上还有「分享备份…」（存到「文件」、隔空投送）；
//     记下这台设备上次备份的时间（billfold.local 的 lastBackupAt），下面写「上次备份：今天 / 3 天前 / 还没备份过」（backupReminder，设置首页「数据」下面也用），
//     还没备份过、30 天以上没备份时是琥珀色（core/backup.js 的 backupAge）
//   从备份恢复：选一个文件 → 读、检查（core/backup.js 的 readBackup：是不是钱夹的、是不是新版做的）→ 先确认（说里面有几张卡、几个账户、几笔福利记录、
//     是什么时候的）→ 逐条合并（ctx.mergeIn：较新的为准，备份里没有的不删）→ 说改了几条；开着同步时由 app 马上同步一次，合并的结果传到别的设备
//   从 Notion 导入（README「从 Notion 搬过来」）：说一句怎么从 Notion 导出（两张表各导出一次、解压、一起选上），「选择 CSV 文件…」可以多选 →
//     core/notion.js 的 readNotion 按表头认表、拆字 → planImport 一行行看钱夹里有没有 → 面板里逐条给人看（宽的面板）：
//     上面是要做什么的几个数（新增、补上、恢复、跳过、重复的行），下面按情况分组：可能重复的、最近删除里有的、要加的卡、要加的账户、已经有了的。
//     每一行写 Notion 里的名字、尾号、AU、已关卡，卡连上了资料库的哪张（下拉框能换：自动认出的、候选、不关联、资料库里别的卡…），
//     要人看的（认不出的格子、拆不开的条件、起算日不清楚、没写年份的日期、和 Notion 公式算的不一样的）、笔记里的建议有几条（导入后在「需要复核」里确认）、
//     已经有的能补上什么；下拉框选做法（导入 / 不导入、恢复、补上）。→「导入」：ctx.mutate(applyImport)，提示做了什么，10 秒内能撤销。
//     一个也没认出来（选错了文件、没解压）只说一句，不开面板
//   恢复前的原始数据（恢复页修过本机数据才有，下载下来排查问题用）。「最近删除」的入口在设置首页「数据」那一组里，这一页只管备份、恢复和导入
// 数据变了不整页重画（返回 onChange）：这一页上没有跟着数据变的东西，只有开着的导入面板要按现在的数据重新算（别的设备同步来了同样的记录，就不再算「要加」）。
import { h, pushFrame, download } from '../ui/dom.js';
import { t, has, listJoin } from '../i18n.js';
import { backupFileName, buildBackup, readBackup, backupAge, BackupError } from '../core/backup.js';
import { fmtFull } from '../core/dates.js';
import { readNotion, planImport, applyImport, actionOf, productOf, foundCounts } from '../core/notion.js';
import { noteHints } from '../core/review.js';
import { product } from '../core/catalog.js';
import { endingText, cardName } from '../core/cards.js';
import { sec as block, facts } from '../ui/parts.js';
import { cardFaceEl, bankTileEl } from '../ui/cardTile.js';
import { pickProduct } from '../ui/productPicker.js';

/** 这个浏览器能不能把文件交给系统的分享面板（iPhone、iPad 上存到「文件」、隔空投送要用它；Mac 上的 Safari 也能，多一条路不碍事，不特意藏） */
function canShareFiles() {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && typeof File === 'function'
      && navigator.canShare({ files: [new File(['{}'], 'billfold.json', { type: 'application/json' })] });
  } catch (e) { return false; }
}

/** 「上次备份：今天 / 3 天前 / 还没备份过」和要不要提醒（还没备份过、30 天以上：琥珀色）：设置首页「数据」下面和这一页的备份卡片里都用 */
export function backupReminder(ctx) {
  const { days, stale } = backupAge(ctx.local.lastBackupAt);
  const when = days == null ? t('set.backupNever') : days === 0 ? t('set.backupToday') : t('set.backupAgo', { n: days });
  return { text: t('set.backupLast', { when }), stale };
}

/** Notion 导出的文件名后面那串 32 位的 id 去掉（「Credit Cards 1a2b…9f_all.csv」→「Credit Cards_all.csv」）：认不出的文件按这个列，整串 id 太长 @param {string} name */
const shortFile = name => String(name || '').replace(/\s+[0-9a-f]{32}(?=(?:_all)?\.csv$)/i, '');
/** 再去掉 _all 和 .csv：没有名字的那一行说是哪个表的第几行（「Bank Accounts 第 8 行」） @param {string} name */
const tableName = name => shortFile(name).replace(/(?:_all)?\.csv$/i, '') || String(name || '');

export function dataPage(main, params, ctx) {
  const lang = ctx.lang();
  const page = pushFrame(main, ctx, t('set.data'), { cls: 'set data' });
  const sec = (title, ...kids) => h('section.set-sec', null, h('h2.group-h', null, title), ...kids);
  const lastLine = h('p.small.data-last');
  function paintLast() { const b = backupReminder(ctx); lastLine.textContent = b.text; lastLine.classList.toggle('set-warn', b.stale); lastLine.classList.toggle('muted', !b.stale); }
  paintLast();
  // 记下这台设备上次备份的时间，就地改那一行（不整页重画：焦点、滚动都不动）
  const saved = () => { ctx.setLocal({ lastBackupAt: Date.now() }); paintLast(); };

  // 备份在点的那一下里做好（很快）：navigator.share 要在用户的点按里调用
  const file = () => ({ name: backupFileName(), text: buildBackup(ctx.state) });
  function downloadBackup() {
    const f = file();
    download(f.name, f.text, 'application/json');
    saved();
  }
  async function shareBackup() {
    const f = file();
    try { await navigator.share({ files: [new File([f.text], f.name, { type: 'application/json' })], title: f.name }); saved(); }
    catch (e) { if (!e || e.name !== 'AbortError') downloadBackup(); }    // 分享不了（不是用户自己取消的）：退回直接下载
  }

  const picker = h('input', { type: 'file', hidden: true, accept: '.json,application/json',
    onchange: (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) restoreFrom(f); } });
  async function restoreFrom(f) {
    let b;
    try { b = readBackup(await f.text()); }
    catch (e) { ctx.toast(t(e instanceof BackupError ? 'backup.err.' + e.code : 'backup.err.read'), { ms: 8000 }); return; }
    // 先说里面有什么、是哪天的：拿错了文件（别的设备很久以前的备份）在这里就看得出来
    const message = [t('backup.counts', b.counts), b.exportedAt ? t('backup.from', { time: fmtFull(b.exportedAt, lang) }) : null, t('backup.merge')].filter(Boolean).join('\n');
    if (!(await ctx.confirm({ title: t('backup.restoreQ'), message, confirmLabel: t('backup.go') }))) return;
    const { changed } = ctx.mergeIn(b.state);
    // 开着同步时合并的结果由 app 马上传（不等两秒的防抖，app.js）
    ctx.toast(changed ? t('backup.restored', { n: changed }) : t('backup.nothing'), { ms: 7000 });
  }

  // ---------- 从 Notion 导入 ----------
  /** 开着的导入面板 { refresh, close }：数据变了按现在的数据重新算（onChange），离开这一页时关掉 */
  let preview = null;
  let alive = true;
  // 两张表导出来是两个 CSV（同一张表还有「…_all.csv」）：一次选上几个
  const notionPicker = h('input', { type: 'file', hidden: true, multiple: true, accept: '.csv,text/csv',
    onchange: (e) => { const files = [...(e.target.files || [])]; e.target.value = ''; if (files.length) importFrom(files); } });
  async function importFrom(files) {
    let list;
    try { list = await Promise.all(files.map(async f => ({ name: f.name, text: await f.text() }))); }
    catch (e) { ctx.toast(t('notion.err.read'), { ms: 8000 }); return; }
    if (!alive) return;                    // 读文件的时候已经离开这一页了：不再开面板
    const parsed = readNotion(list, ctx.today());
    if (!parsed.accounts.length && !parsed.cards.length) { ctx.toast(t('notion.none'), { ms: 10000 }); return; }
    openPreview(parsed);
  }

  /** 一条要人看的（core/notion.js 的 Note）→ 一句话 @param {any} n */
  function noteText(n) {
    const field = has('notion.field.' + n.field) ? t('notion.field.' + n.field) : n.field;
    if (n.kind === 'bad') return t('notion.warn', { field, value: n.value });
    return t('imp.note.' + n.kind, { field, value: n.value });
  }
  /** 现在的选择（面板里改的）：每次开面板是新的一份 */
  let currentChoices = {};
  const choices = () => currentChoices;
  /** 卡最后连哪张资料库的卡（预览里选的 → 自动认出来的）的名字；不连 → '' @param {any} row */
  const linkedName = row => { const p = product(productOf(row, choices())); return p ? p.short || p.name : ''; };
  /** 对上的那一条（钱夹里已经有的、最近删除里的）叫什么 @param {any} row */
  function otherLabel(row) {
    const r = ctx.state.data[row.kind] && ctx.state.data[row.kind][row.other];
    if (!r) return '';
    return row.kind === 'cards' ? [cardName(r), endingText(r.ending)].filter(Boolean).join(' ') : [r.name || r.bank, endingText(r.ending)].filter(Boolean).join(' ');
  }
  /** 能补上的几项叫什么（同一类的只说一次：days、months 都是「期限」） @param {any} row */
  const fillNames = row => [...new Set(row.fills.map(f => t('imp.fill.' + f.field.replace(/^(sub|bonus)\./, ''))))];

  /**
   * 一行：卡面的小图 / 银行的方块、Notion 里的名字，下面一小行（尾号、AU、已关卡；卡连上资料库的写资料库的短名），
   * 再下面要人看的（可能重复的原因、认不出的格子、拆不开的条件、和 Notion 公式不一样的、笔记里的建议有几条、钱夹里能补上的几项、卡没连上资料库），
   * 最下面是下拉框：卡「连哪张资料库的卡」（自动认出的、候选、不关联、资料库里别的卡…），和做法（导入 / 不导入、恢复、补上）
   * @param {any} row @param {(fid?: string) => void} repaint
   */
  function rowEl(row, repaint) {
    const it = row.item, rec = it.rec, isCard = row.kind === 'cards';
    const c = choices()[row.key] || {};
    const act = actionOf(row, choices());
    const linked = isCard ? linkedName(row) : '';
    const bits = [endingText(rec.ending), isCard && rec.au ? t('card.kind.au') + (rec.auNote ? ' · ' + rec.auNote : '') : '',
      rec.status === 'closed' ? t(isCard ? 'card.status.closed' : 'acct.status.closed') : '', isCard ? '' : rec.bank];
    const sub = bits.filter(Boolean).join(' · ');
    const lines = [];
    if (row.status === 'maybe') lines.push(t('imp.maybe.' + row.why, { name: otherLabel(row) }));
    if (row.status === 'deleted') lines.push(t('imp.deletedLine', { name: otherLabel(row) }));
    if (row.status === 'same') lines.push(row.fills.length ? t('imp.fillLine', { list: listJoin(fillNames(row), lang) }) : t('imp.sameLine'));
    if (row.status === 'deleted' && row.fills.length) lines.push(t('imp.fillLine', { list: listJoin(fillNames(row), lang) }));
    if (row.status === 'new' || row.status === 'maybe' || row.status === 'deleted') {
      for (const n of it.notes) lines.push(noteText(n));
      const hn = noteHints(row.kind, rec).length;
      if (hn) lines.push(t('imp.hints', { n: hn }));
      if (isCard && act === 'add' && !product(productOf(row, choices()))) lines.push(t(it.match && it.match.cands.length ? 'imp.cands' : 'imp.custom'));
    }
    // 做法（只有一种的不画：已经有了、没什么能补的就是不导入）
    const actSel = row.actions.length > 1 ? h('select.f-in.imp-act', { 'aria-label': t('imp.actFor', { name: it.label }), dataset: { fid: 'imp-act-' + row.key },
      onchange: (e) => { currentChoices = { ...currentChoices, [row.key]: { ...c, action: e.target.value } }; repaint('imp-act-' + row.key); } },
      row.actions.map(a => h('option', { value: a, selected: a === act }, t('imp.act.' + a)))) : null;
    // 连哪张资料库的卡：加成新的卡才选（已经有的、恢复的照原来的；连错了在复核、编辑里改）
    let prodSel = null;
    if (isCard && act === 'add') {
      const auto = it.match ? it.match.id : '';
      const cur = productOf(row, choices());
      const ids = [...new Set([auto, ...(it.match ? it.match.cands.map(x => x.id) : []), cur].filter(Boolean))];
      const why = new Map((it.match ? it.match.cands : []).map(x => [x.id, x.why]));
      const opt = (id) => { const p = product(id); return h('option', { value: id, selected: id === cur },
        (p ? p.short || p.name : id) + (id === auto ? t('imp.autoTag') : why.has(id) ? t('imp.why.' + why.get(id)) : '')); };
      prodSel = h('select.f-in.imp-prod', { 'aria-label': t('imp.prodFor', { name: it.label }), dataset: { fid: 'imp-prod-' + row.key },
        onchange: async (e) => {
          let v = e.target.value;
          if (v === '__pick') {
            // 资料库里别的卡：用选卡面板（能搜）；关掉面板 = 不换
            const r = await pickProduct(ctx, { current: cur });
            if (r === null) { e.target.value = cur; return; }
            v = r;
          }
          currentChoices = { ...currentChoices, [row.key]: { ...c, product: v } };
          repaint('imp-prod-' + row.key);
        } },
        ...ids.map(opt), h('option', { value: '', selected: cur === '' }, t('imp.noLink')), h('option', { value: '__pick' }, t('imp.pickOther')));
    }
    return h('li.group-row.rec-row.imp-row' + (act === 'skip' ? '.dim' : ''), null,
      isCard ? cardFaceEl({ ...rec, product: productOf(row, choices()) }) : bankTileEl(rec.bank),
      h('span.rec-main', null,
        h('span.rec-title', null, it.label || t(isCard ? 'card.untitled' : 'acct.untitled')),
        sub || linked ? h('span.rec-sub', null, [sub, linked ? t('notion.linkedTo', { name: linked }) : ''].filter(Boolean).join(' · ')) : null,
        lines.length ? h('ul.imp-lines', null, lines.map(x => h('li.small', null, x))) : null,
        prodSel || actSel ? h('span.imp-ctrls', null, prodSel, actSel) : null));
  }

  /** 面板的内容（按现在的数据算的 plan + 现在的选择）：一句认出了什么、要做什么的几个数，再按情况分组列出每一行 @param {any} plan @param {any} parsed @param {(fid?: string) => void} repaint */
  function previewBody(plan, parsed, repaint) {
    const groups = [['maybe', 'imp.h.maybe'], ['deleted', 'imp.h.deleted'], ['newCards', 'imp.h.newCards'], ['newAccounts', 'imp.h.newAccounts'], ['same', 'imp.h.same']];
    const of = (/** @type {string} */ g) => plan.rows.filter(r => (g === 'newCards' ? r.status === 'new' && r.kind === 'cards'
      : g === 'newAccounts' ? r.status === 'new' && r.kind === 'accounts' : r.status === g));
    const counts = { add: 0, fill: 0, restore: 0, skip: 0 };
    for (const r of plan.rows) if (r.status !== 'dup') counts[actionOf(r, choices())]++;
    const dups = plan.rows.filter(r => r.status === 'dup').length;
    const num = n => h('span.num', null, String(n));
    return [
      h('p.confirm-msg#nt-lead', null, t('notion.found', foundCounts(plan))),
      block(null, facts([
        [t('imp.n.add'), num(counts.add)],
        counts.fill ? [t('imp.n.fill'), num(counts.fill)] : null,
        counts.restore ? [t('imp.n.restore'), num(counts.restore)] : null,
        [t('imp.n.skip'), num(counts.skip)],
        dups ? [t('imp.n.dup'), num(dups)] : null,
      ]), { foot: t('imp.foot') }),
      ...groups.map(([g, key]) => {
        const list = of(g);
        return list.length ? block(t(key, { n: list.length }), h('ul.group', null, list.map(r => rowEl(r, repaint))),
          { foot: g === 'same' ? t('imp.sameFoot') : g === 'maybe' ? t('imp.maybeFoot') : g === 'deleted' ? t('imp.deletedFoot') : null }) : null;
      }),
      parsed.skipped.length ? block(t('imp.h.noName', { n: parsed.skipped.length }),
        h('ul.group', null, parsed.skipped.map(x => h('li.group-row.rec-row', null, h('span.rec-main', null, h('span.rec-title', null, t('notion.row', { file: tableName(x.file), row: x.line })),
          h('span.small.muted', null, t('notion.warnName')))))), { foot: t('notion.warnFoot') }) : null,
      parsed.unknown.length ? block(t('notion.unknownH', { n: parsed.unknown.length }),
        h('ul.group', null, parsed.unknown.map(f => h('li.group-row.rec-row', null, h('span.rec-main', null, h('span.rec-title', null, shortFile(f) || '—'))))),
        { foot: t('notion.unknownFoot') }) : null,
    ].filter(Boolean);
  }
  /** 确认面板：「导入」按当时的数据再算一遍，照选择写进去；一条要做的也没有时只有「关闭」 @param {any} parsed */
  function openPreview(parsed) {
    currentChoices = {};
    const body = h('div.nt-preview');
    let open = true;
    // 关上以后不再重新算：导入自己的那次修改、关面板的那一会儿同步来的修改，都不用再画一个看不见的面板
    const ended = () => { open = false; if (preview === api) preview = null; };
    const close = () => { if (!open) return; ended(); s.close(); };
    const cancel = h('button.btn', { type: 'button', dataset: { fid: 'nt-cancel' }, onclick: close }, t('common.cancel'));
    const go = h('button.btn.primary', { type: 'button', dataset: { fid: 'nt-go' }, onclick: run }, t('notion.go'));
    const api = { refresh: () => { if (open) paint(); }, close };
    const s = ctx.sheet(body, { title: t('notion.title'), foot: [cancel, go], wide: true, onClose: ended });
    preview = api;
    // 读屏打开面板时先念认出了什么（和确认框一样：标题是名字，第一句是说明）
    if (s.el) s.el.setAttribute('aria-describedby', 'nt-lead');
    /** 改了一行的选择、数据变了：重画；fid 给了焦点回到同一个下拉框 @param {string} [fid] */
    function paint(fid) {
      const plan = planImport(ctx.state, parsed);
      const any = plan.rows.some(r => r.status !== 'dup' && actionOf(r, choices()) !== 'skip');
      body.replaceChildren(...previewBody(plan, parsed, paint));
      // 同步来了同样的记录、一条也不用做了：「导入」藏起来，焦点在它上面的话给「关闭」
      const lost = !any && document.activeElement === go;
      go.hidden = !any;
      cancel.textContent = t(any ? 'common.cancel' : 'common.close');
      if (lost) cancel.focus();
      if (fid) { const el = body.querySelector(`[data-fid="${fid}"]`); if (el) el.focus({ preventScroll: true }); }
    }
    function run() {
      // 按现在的数据再算一遍（applyImport 自己会再算）：提示里说的就是真做了的
      const ch = choices();
      const plan = planImport(ctx.state, parsed);
      const n = { added: 0, restored: 0, filled: 0 };
      for (const r of plan.rows) {
        const a = r.status === 'dup' ? 'skip' : actionOf(r, ch);
        if (a === 'add') n.added++; else if (a === 'restore') n.restored++; else if (a === 'fill' && r.fills.length) n.filled++;
      }
      close();
      if (!(n.added + n.restored + n.filled)) { ctx.toast(t('notion.nothing')); return; }
      // 提示条上说做了什么（和 applyImport 在同一份数据上算的：同一个同步的调用里，数一样）
      ctx.mutate(st => applyImport(st, parsed, ch, Date.now()), { undoLabel: t('imp.done', n) });
    }
    paint();
    // 和确认框一样焦点先给「导入」（10 秒内能撤销，不是删东西）；没有要做的给「关闭」
    (go.hidden ? cancel : go).focus();
  }

  const archive = ctx.recoveryArchive ? ctx.recoveryArchive() : null;
  page.append(...[
    sec(t('data.backupH'), h('div.card.data-card', null,
      h('p.small', null, t('backup.what')),
      lastLine,
      h('div.row', null,
        h('button.btn.primary', { type: 'button', dataset: { fid: 'dt-download' }, onclick: downloadBackup }, t('backup.download')),
        canShareFiles() ? h('button.btn', { type: 'button', dataset: { fid: 'dt-share' }, onclick: shareBackup }, t('backup.share')) : null))),
    sec(t('data.restoreH'), h('div.card.data-card', null,
      h('p.small', null, t('backup.restoreHelp')),
      h('div.row', null, h('button.btn', { type: 'button', dataset: { fid: 'dt-restore' }, onclick: () => picker.click() }, t('backup.restore'))),
      picker)),
    sec(t('notion.title'), h('div.card.data-card', null,
      h('p.small', null, t('notion.help')),
      h('p.small.muted', null, t('notion.help2')),
      h('div.row', null, h('button.btn', { type: 'button', dataset: { fid: 'dt-notion' }, onclick: () => notionPicker.click() }, t('notion.pick'))),
      notionPicker)),
    archive ? sec(t('data.archiveH'), h('div.card.data-card', null,
      h('p.small', null, t('backup.archiveHelp')),
      h('div.row', null, h('button.btn', { type: 'button', onclick: () => download('billfold-recovery-archive.json', JSON.stringify(archive, null, 2), 'application/json') }, t('backup.archive'))))) : null,
  ].filter(Boolean));      // append 会把 null 写成字「null」（h() 才跳过 null）

  return {
    onChange() { if (preview) preview.refresh(); },
    cleanup() { alive = false; if (preview) preview.close(); },
  };
}
