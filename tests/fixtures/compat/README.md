# 旧版代码夹具（兼容测试用）

`tests/compat.test.mjs` 用这里的旧版整理、合并函数，实际跑「旧版 App 读、改、合并新版数据」和「新版读旧版数据」。都是纯代码（不碰 DOM、不联网），直接 import。

| 文件 | 来历 |
| --- | --- |
| `store-v1.js` | 第一版的 `src/core/store.js` |
| `store-v2-batch1.js` | 第二版第 1 批的 `src/core/store.js` |
| `store-v2-batch2.js` | 第二版第 2 批的 `src/core/store.js`（第 3 批一字不差，所以只有一份） |
| `util.js`、`hanzi.js` | 上面几版共用的 `src/core/util.js`、`src/core/hanzi.js`（那几版一直没变过） |

- 都是当时的原样，只改了注释里一处照真实记录写的开卡奖励例子（换成编的，和现在的 `src/core/store.js` 一样）；代码一个字没动
- **不要改**：它们代表的是已经存在过的旧版本。要测新的旧版本（比如以后发布了的某一版），另加一份文件，别改这几份
- 不在 `sw.js` 的 `CORE` 里，App 不用它们
