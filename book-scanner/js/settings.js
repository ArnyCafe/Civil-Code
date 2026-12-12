// 使用者設定（存在 localStorage；API 金鑰只存在本機瀏覽器）
const KEY = 'book-scanner-settings';

export const LANGS = [
  { code: 'chi_tra', label: '繁體中文', cjk: true, vert: 'chi_tra_vert', iso: 'zh-Hant' },
  { code: 'chi_sim', label: '簡體中文', cjk: true, vert: null, iso: 'zh-Hans' },
  { code: 'jpn', label: '日文', cjk: true, vert: 'jpn_vert', iso: 'ja' },
  { code: 'kor', label: '韓文', cjk: true, vert: null, iso: 'ko' },
  { code: 'eng', label: '英文', cjk: false, vert: null, iso: 'en' },
  { code: 'deu', label: '德文', cjk: false, vert: null, iso: 'de' },
  { code: 'fra', label: '法文', cjk: false, vert: null, iso: 'fr' },
];
export const langInfo = (code) => LANGS.find((l) => l.code === code) || LANGS[0];

/** 可自動翻譯成中文的原文語言（需求：日中、英中、德中） */
export const TRANSLATABLE = { jpn: '日→中', eng: '英→中', deu: '德→中' };

const DEFAULTS = {
  autoCapture: true,
  layout: 'spread', // 書籍預設：雙頁併拍
  dewarp: true,
  removeFingers: true,
  mode: 'gray',
  lang: 'chi_tra',
  vertical: false,
  view: 'list', // list（表格）| grid
  sort: 'updatedAt', // updatedAt | createdAt | name
  translateProvider: 'builtin', // builtin | claude | google
  claudeKey: '',
  googleKey: '',
  targetLang: 'zh-Hant',
};

let cache = null;
export function getSettings() {
  if (!cache) {
    try { cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { cache = { ...DEFAULTS }; }
  }
  return cache;
}
export function setSettings(patch) {
  cache = { ...getSettings(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* 私密瀏覽 */ }
  return cache;
}
