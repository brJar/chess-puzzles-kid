/* Реестр тем оформления (доска, подсветки, набор фигур).
 * Сейчас есть одна тема — "default" (текущий вид). Чтобы добавить новую: добавьте запись в THEMES
 * и/или папку pieces/<набор>/ с файлами wK.svg … bP.svg и запись в PIECE_SETS.
 * Выбранные тема и набор хранятся в progress.settings.theme / progress.settings.pieceSet
 * и синхронизируются с аккаунтом вместе с остальным прогрессом.
 */
(function (root) {
  'use strict';
  const THEMES = {
    default: {
      name: 'Карамель',
      vars: {
        '--light': '#F3E3C3', '--dark': '#E0A96D',
        '--selected': 'rgba(255, 214, 64, 0.75)', '--last': 'rgba(255, 214, 64, 0.45)',
        '--hint': '#3D8BFD', '--hint-from': 'rgba(61, 139, 253, 0.45)', '--check': 'rgba(229, 83, 75, 0.95)'
      }
    }
  };
  const PIECE_SETS = {
    cburnett: { name: 'Классика (Lichess cburnett)', folder: 'pieces/cburnett/', ext: '.svg' }
  };
  const PIECES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];
  let current = { theme: 'default', pieceSet: 'cburnett' };

  // Единственное место, где строится путь к картинке фигуры. code: 'wK', 'bQ', …
  function pieceUrl(code, setId) {
    const set = PIECE_SETS[setId || current.pieceSet] || PIECE_SETS.cburnett;
    return set.folder + code + set.ext;
  }
  // Путь к картинке фигуры по цвету ('w'|'b') и типу chess.js ('k','q','r','b','n','p')
  function pieceUrlFor(color, type) { return pieceUrl(color + type.toUpperCase()); }

  function apply(settings) {
    const t = THEMES[settings && settings.theme] ? settings.theme : 'default';
    const s = PIECE_SETS[settings && settings.pieceSet] ? settings.pieceSet : 'cburnett';
    current = { theme: t, pieceSet: s };
    const st = document.documentElement.style;
    const vars = THEMES[t].vars;
    for (const k in vars) st.setProperty(k, vars[k]);
    return current;
  }
  function allAssetUrls() {
    const out = [];
    for (const s in PIECE_SETS) PIECES.forEach(c => out.push(pieceUrl(c, s)));
    return out;
  }
  root.Themes = { THEMES, PIECE_SETS, PIECES, pieceUrl, pieceUrlFor, apply, allAssetUrls, current: () => current };
})(typeof self !== 'undefined' ? self : this);
