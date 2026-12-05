// 卡面和银行小方块上的字（ui/cardTile.js）：认得出的银行用品牌色 + 名字字样（各种写法都认得，Citizens 不当成 Citi），
// 字号按字样的长短缩放；认不出的照旧写首字母、颜色按名字算；小卡面左上角写发卡行的字样，大卡面不另外写。银行名、卡都是编的或者常见的大银行
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bankBrand, bankInitials, bankTileEl, cardFaceEl, productFaceEl, markPx } from '../src/ui/cardTile.js';
import { useCatalog, product } from '../src/core/catalog.js';
import { find, installDom } from './helpers/dom.mjs';
import { demoCatalog } from './fixtures/demo.mjs';

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));

test('银行名 → 名字字样：大小写、标点、后面跟别的词都认得；Citizens 不是 Citi，TDECU 不是 TD；认不出的 → null', () => {
  const mark = b => (bankBrand(b) || { mark: null }).mark;
  assert.deepEqual(['Chase', 'chase bank', 'JPMorgan Chase Bank, N.A.', 'American Express National Bank', 'AmEx'].map(mark), ['CHASE', 'CHASE', 'CHASE', 'AMEX', 'AMEX']);
  assert.deepEqual(['U.S. Bank', 'US Bank', 'Bank of America, N.A.', 'BofA', 'Wells Fargo', 'Capital One 360'].map(mark), ['us bank', 'us bank', 'BofA', 'BofA', 'WELLS\nFARGO', 'Capital\nOne']);
  assert.deepEqual(['Citibank', 'Citi', 'Citizens Bank', 'Apple / Goldman Sachs', 'Goldman Sachs', 'Ally Bank', 'TD Bank'].map(mark), ['citi', 'citi', 'Citizens', 'Apple', 'Goldman\nSachs', 'ally', 'TD']);
  assert.deepEqual(['TDECU', 'River Bank', 'Maple Credit Union', '', '中信银行'].map(mark), [null, null, null, null, null]);
});

test('认不出的银行照旧写首字母：一个词的写首字母（短的整个写），两个词取首字母，中文取头一个字，空的写 ?', () => {
  assert.deepEqual(['River Bank', 'Maple Credit Union', 'USAA', '中信银行', '', 'Zed'].map(bankInitials), ['R', 'MC', 'USAA', '中', '?', 'Zed']);
});

test('字号按最长的一行缩放：短的不超过上限，太长的不小于下限', () => {
  assert.equal(markPx('CHASE', 32, 12, 6.5), 9);
  assert.equal(markPx('CHASE', 46, 17, 6.5), 13.5);
  assert.equal(markPx('TD', 32, 12, 6.5), 12, '短的到上限为止');
  assert.equal(markPx('WELLS\nFARGO', 32, 12, 6.5), 8.5, '两行按长的那一行');
  assert.equal(markPx('DISCOVER', 32, 12, 6.5), 6.5, '太长的不小于下限');
});

test('银行小方块：认得出的品牌色 + 字样（字的颜色、字号写在 CSS 变量里），认不出的首字母 + 按名字算的颜色；都是装饰', () => {
  const dom = installDom();
  try {
    const chase = bankTileEl('Chase');
    assert.deepEqual([chase.textContent, cls(chase, 'bmark'), cls(chase, 'btile-sm'), chase.style['--tile'], chase.style['--tile-ink'], chase.style['--mark'], chase.attrs['aria-hidden']],
      ['CHASE', true, true, '#117aca', '#fff', '9px', 'true']);
    assert.equal(bankTileEl('Chase', { size: 'lg' }).style['--mark'], '13.5px', '大方块的字大一些');
    const wf = bankTileEl('Wells Fargo');
    assert.deepEqual([wf.textContent, wf.style['--tile'], wf.style['--tile-ink']], ['WELLS\nFARGO', '#d71e28', '#ffcd41'], '红底黄字，两行');
    const river = bankTileEl('River Bank');
    assert.deepEqual([river.textContent, cls(river, 'bmark'), river.style['--mark']], ['R', false, undefined]);
    assert.match(river.style['--tile'], /^#[0-9a-f]{6}$/);
    assert.equal(bankTileEl('River Bank').style['--tile'], river.style['--tile'], '同一个名字颜色一样');
  } finally { dom.restore(); }
});

test('小卡面左上角写发卡行的字样（资料库的卡按发卡行，自己填的按写的发卡行，认不出的不写）；大卡面不另外写', () => {
  const dom = installDom();
  useCatalog(demoCatalog);
  try {
    const markOf = el => { const m = byCls(el, 'cface-mark'); return m ? m.textContent : null; };
    assert.equal(markOf(cardFaceEl({ product: 'chase-freedom-flex' })), 'CHASE');
    assert.equal(markOf(cardFaceEl({ product: 'wf-active-cash' })), 'WELLS FARGO', '卡面上一行写');
    assert.equal(markOf(cardFaceEl({ product: '', issuer: 'Barclays' })), 'BARCLAYS');
    assert.equal(markOf(cardFaceEl({ product: '', issuer: 'Northwind Bank' })), null);
    assert.equal(markOf(productFaceEl(product('citi-double-cash'))), 'citi');
    const mini = cardFaceEl({ product: 'chase-freedom-flex' });
    assert.ok(mini.style['--mark'], '字号写在 CSS 变量里');
    assert.ok(byCls(mini, 'cface-chip'), '芯片照样画');
    assert.equal(markOf(cardFaceEl({ product: 'chase-freedom-flex' }, { size: 'hero' })), null, '大卡面上面一行已经写着发卡行');
  } finally { useCatalog(null); dom.restore(); }
});
