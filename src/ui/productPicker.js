// 选卡面板：添加信用卡时一打开就弹，编辑页「资料库里的卡」那一行点了也弹。
// 最上面搜索框（英文名、短名、中文叫法、发卡行，大小写、简繁都不管：core/catalog.js 的 searchProducts），打字就筛；输入法还在选字时不筛（不然拼音字母会先筛一遍）。
// 下面按发卡行分组（组名是资料库里发卡行的名字），每一行：卡面的小图、短名、全名（小字）、年费，现在连着的那张打勾。
// 「资料库里没有，自己填」：没搜的时候在最上面；搜的时候放在结果后面（回车、↓ 先到搜出来的卡），一张没搜到时只剩它和一句「没找到」。
// 键盘：焦点一直在搜索框里（接着打字照样筛），↑↓ 挑一行（aria-activedescendant），回车选挑中的那行，没挑时选第一个搜出来的；Esc、✕、点遮罩 = 关掉。
// pickProduct(ctx, { current }) → Promise：选了 → 资料库的 id；「自己填」→ ''；关掉 → null。
// current：现在连着的 id（打勾）；'' = 已经是自己填的（「自己填」那一行打勾）；null = 还没选过（都不打勾）
import { h, icon } from './dom.js';
import { t } from '../i18n.js';
import { composing } from './form.js';
import { productFaceEl } from './cardTile.js';
import { searchProducts, issuer } from '../core/catalog.js';
import { fmtUsd } from '../core/money.js';

let seq = 0;

/** @param {any} ctx @param {{ current?: string | null }} [opts] @returns {Promise<string | null>} */
export function pickProduct(ctx, { current = null } = {}) {
  return new Promise(resolve => {
    const uid = 'pp' + (++seq);
    /** @type {string | null} */
    let result = null;
    /** @type {{ id: string, el: any }[]} 现在列出来的每一行（DOM 的顺序，↑↓ 按它走） */
    let opts = [];
    let active = -1;
    const input = h('input.pp-search', { type: 'search', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'true', 'aria-controls': uid + '-list',
      'aria-label': t('edit.pick.search'), placeholder: t('edit.pick.search'), autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false',
      enterkeyhint: 'search', dataset: { fid: 'pp-search' },
      oninput: (e) => { if (!composing(e)) filtered(); }, oncompositionend: () => filtered(), onkeydown: (e) => onKey(e) });
    const empty = h('p.pp-empty', { role: 'status', hidden: true });
    const list = h('ul.pp-list', { id: uid + '-list', role: 'listbox', 'aria-label': t('edit.sec.product') });
    // 搜索框吸在面板顶上（.pp-head 是 sticky）：往下翻到 Wells Fargo 也能接着搜
    const box = h('div.pp', null, h('div.pp-head', null, icon('search', { cls: 'pp-ic' }), input), empty, list);
    const api = ctx.sheet(box, { title: t('edit.pick.title'), cls: 'pp-sheet', onClose: () => resolve(result) });

    function pick(id) { result = id; api.close(); }
    /** 打了字：重新筛，结果从头看（翻到 Wells Fargo 再搜，不能停在半截的空白里） */
    function filtered() { draw(); if (api.body) api.body.scrollTop = 0; }

    /** 一行（li[role=option]）：点了就选。id 是 '' 的是「自己填」 */
    function option(p) {
      const id = p ? p.id : '';
      const on = current != null && id === current;
      const el = h('li.group-row.pp-opt' + (p ? '' : '.pp-none'), { id: `${uid}-o${opts.length}`, role: 'option', 'aria-selected': 'false', dataset: { id },
        onclick: () => pick(id) },
      p ? productFaceEl(p, { size: 'mini' }) : h('span.pp-none-ic', { 'aria-hidden': 'true' }, icon('pencil')),
      h('span.pp-text', null,
        h('span.pp-name', null, p ? p.short || p.name : t('edit.prod.none')),
        h('span.pp-full', null, p ? p.name : t('edit.pick.noneSub'))),
      p ? h('span.pp-fee.num', null, p.fee == null ? t('card.feePendingShort') : p.fee > 0 ? fmtUsd(p.fee) : t('card.feeNoneShort')) : null,
      on ? icon('check', { cls: 'pp-check', label: t('edit.pick.current') }) : null);
      opts.push({ id, el });
      return el;
    }

    /** 搜索框里的字（还没打过字时有的浏览器给 undefined） */
    const query = () => String(input.value || '').trim();

    function draw() {
      const q = query();
      const found = searchProducts(q);
      opts = [];
      active = -1;
      input.removeAttribute('aria-activedescendant');
      // 按发卡行分组：顺序照资料库（按发卡行的名字、卡的短名排好的），组按第一次出现的位置
      /** @type {Map<string, any[]>} */
      const groups = new Map();
      for (const p of found) { if (!groups.has(p.issuer)) groups.set(p.issuer, []); /** @type {any[]} */ (groups.get(p.issuer)).push(p); }
      const none = () => h('li.pp-sec', { role: 'presentation' }, h('ul.group.pp-group', { role: 'presentation' }, option(null)));
      const secs = [...groups].map(([key, items]) => {
        const iss = issuer(key), hid = `${uid}-g-${key}`;
        return h('li.pp-sec', { role: 'presentation' },
          h('div.group-h.pp-sec-h', { id: hid }, iss ? iss.name : key),
          h('ul.group.pp-group', { role: 'group', 'aria-labelledby': hid }, items.map(p => option(p))));
      });
      // 「自己填」：没搜时最上面；搜的时候在结果后面（opts 的顺序要和看到的一样，所以按顺序建）
      const kids = q ? [...secs, none()] : [none(), ...secs];
      if (!q) { const own = opts.pop(); if (own) opts.unshift(own); }
      list.replaceChildren(...kids);
      empty.hidden = !(q && !found.length);
      empty.textContent = empty.hidden ? '' : t('edit.pick.empty', { q });
    }

    function setActive(i) {
      const old = opts[active];
      if (old) { old.el.classList.remove('on'); old.el.setAttribute('aria-selected', 'false'); }
      active = i;
      const o = opts[active];
      if (!o) { input.removeAttribute('aria-activedescendant'); return; }
      o.el.classList.add('on');
      o.el.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', o.el.id);
      if (o.el.scrollIntoView) o.el.scrollIntoView({ block: 'nearest' });
    }

    function onKey(e) {
      if (composing(e)) return;        // 输入法选字时的回车、方向键是选字的
      if (e.key === 'ArrowDown' && opts.length) { e.preventDefault(); setActive(Math.min(opts.length - 1, active + 1)); }
      else if (e.key === 'ArrowUp' && opts.length) { e.preventDefault(); setActive(Math.max(-1, active - 1)); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        // 挑了一行就选它；没挑：搜了的选第一个搜出来的卡（不选「自己填」），没搜不做什么
        const o = active >= 0 ? opts[active] : query() ? opts.find(x => x.id) : null;
        if (o) pick(o.id);
      }
    }

    draw();
    input.focus();
    // 已经连着一张卡：那一行滚到中间（换一张时不用从头翻）
    const cur = current ? opts.find(o => o.id === current) : null;
    if (cur && cur.el.scrollIntoView) cur.el.scrollIntoView({ block: 'center' });
  });
}
