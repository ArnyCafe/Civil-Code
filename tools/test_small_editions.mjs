// 小六法／勞動小六法（v228/m38）邏輯測試：node tools/test_small_editions.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// 1. 勞動選擇：載入 js/labor-laws.js 本體，對 data/index.json 實算
const win = {};
vm.runInNewContext(read('js/labor-laws.js'), { window: win });
const idx = JSON.parse(read('data/index.json'));
const labor = idx.laws.filter((l) => win.SixLawsLabor.isLaborLaw(l));
assert.ok(labor.length >= 300, `勞動法規應全放，實算 ${labor.length}`);
assert.ok(labor.some((l) => l.id === 'labor_std') && labor.some((l) => l.id === 'labor_inc'));
assert.ok(!labor.some((l) => l.id === 'civil'), '民法不應進勞動小六法清單');
console.log('labor laws:', labor.length);

// 2. 五色定版：hlColors 只回 HL_FIXED，無第六自訂色選項 UI
const m = read('m/m.js');
assert.match(m, /function hlColors\(\) \{ return HL_FIXED\.slice\(\); \}/);
for (const [id, label] of [['orange','定義'],['green','爭點'],['pink','實務見解'],['yellow','重點'],['grassorange','分類']])
  assert.ok(m.includes(`palOf('${id}')`) && m.includes(`label: '${label}'`), `${id}=${label}`);
assert.ok(!m.includes('data-hl-custom'), '第六自訂色設定 UI 應移除');
assert.ok(m.includes('舊第六色'), '舊第六色保留說明');
assert.match(read('m/m.css'), /mark\.hl-grassorange/);
assert.match(read('m/m.css'), /mark\.hl-purple/, '舊色 CSS 保留');

// 3. 內容邊界開關與勞動隱藏整部
for (const k of ['showForeign','showReason','showJudgments','hiddenLaws','audios','MediaRecorder','syncDesktopU','sixlaws_mobile_v1'])
  assert.ok(m.includes(k), k);
assert.match(m, /xsOnly = !showJudgments\(\)/, '小六法判解只留憲釋');

// 4. /ml/ 殼可獨立安裝：manifest、圖示、SW、共用程式引用存在
const man = JSON.parse(read('ml/manifest.json'));
assert.equal(man.short_name, '勞動小六法');
assert.ok(man.icons.some((i) => i.sizes === '512x512' && i.type === 'image/png'));
for (const f of ['ml/index.html','ml/icon.svg','ml/icon-192.png','ml/icon-512.png','ml/sw.js','ml/manifest.json'])
  assert.ok(fs.existsSync(new URL('../' + f, import.meta.url)), f);
const mlHtml = read('ml/index.html');
assert.ok(mlHtml.includes("window.__EDITION__ = 'labor-small'"));
assert.ok(mlHtml.includes('../m/m.js') && mlHtml.includes('../m/m.css'), '共用小六法程式');
assert.ok(read('ml/icon.svg').includes('>勞<'), '勞字圖示');
assert.ok(read('js/edition-switch.js').includes("root + 'ml/'"), '上方切換含勞小');

// 5. 版號 v228/m38
assert.ok(read('index.html').includes('v228') && read('labor/index.html').includes('v228'));
assert.ok(read('sw.js').includes('six-laws-shell-v228'));
assert.ok(m.includes("const BUILD = 'm38'"));
console.log('ALL PASS');

// 6. edition-switch 模式判別（DOM stub）：/ml/ → small-labor、/m/ → small
for (const [path, expect] of [['/Civil-Code/ml/', 'small-labor'], ['/Civil-Code/m/', 'small'], ['/Civil-Code/labor/', 'labor'], ['/Civil-Code/', 'big']]) {
  const w = { __EDITION__: undefined };
  const doc = { readyState: 'complete', querySelectorAll: () => [], getElementById: () => null, createElement: () => ({}) , head: { appendChild() {} }, body: { appendChild() {} } };
  vm.runInNewContext(read('js/edition-switch.js'), { window: w, location: { pathname: path, hash: '' }, document: doc, sessionStorage: { getItem: () => null } });
  assert.equal(w.SixLawsEditionSwitch.current, expect, path);
}
console.log('edition-switch PASS');
