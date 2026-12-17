/* Реестр тем оформления: цвета доски и подсветок (CSS-переменные) и наборы фигур (pieces/<набор>/wK.svg|webp …).
 * Путь к картинке фигуры строится только через Themes.pieceUrl().
 * Выбранные тема и набор хранятся в progress.settings.theme / progress.settings.pieceSet
 * и синхронизируются с аккаунтом вместе с остальным прогрессом.
 * Набор pseudo3d («Объёмные», псевдо-3D) нарисован для этого приложения с нуля (CC0).
 * Набор clay («Пластилин»): изображение предоставлено владельцем приложения (Дмитрий Тарасенко); пешки дорисованы в том же стиле.
 * Остальные наборы фигур взяты с Lichess (lichess-org/lila, public/piece) под свободными лицензиями — см. README.
 */
(function (root) {
  'use strict';
  const hl = (rgb) => ({ '--selected': 'rgba(' + rgb + ', 0.75)', '--last': 'rgba(' + rgb + ', 0.45)' });
  const COMMON = { '--hint': '#3D8BFD', '--hint-from': 'rgba(61, 139, 253, 0.45)', '--check': 'rgba(229, 83, 75, 0.95)' };
  const board = (name, light, dark, rgb) => ({ name, vars: Object.assign({ '--light': light, '--dark': dark }, hl(rgb), COMMON) });

  const THEMES = {
    default:  board('Карамель', '#F3E3C3', '#E0A96D', '255, 214, 64'),
    green:    board('Зелёная', '#EEEED2', '#769656', '255, 255, 51'),
    brown:    board('Коричневая', '#F0D9B5', '#B58863', '255, 255, 51'),
    blue:     board('Синяя', '#DEE3E6', '#8CA2AD', '255, 255, 51'),
    grey:     board('Серая', '#D9D9D9', '#9A9A9A', '255, 235, 59'),
    purple:   board('Фиолетовая', '#E8E0F0', '#9F90B0', '255, 235, 59'),
    pink:     board('Розовая', '#FCE4EF', '#F2A7C6', '255, 235, 59')
  };
  const THEME_ORDER = ['default', 'green', 'brown', 'blue', 'grey', 'purple', 'pink'];

  const PIECE_SETS = {
    cburnett:    { name: 'Классика', folder: 'pieces/cburnett/', ext: '.svg', author: 'Colin M. Burnett', license: 'GPL-2.0+' },
    merida:      { name: 'Мерида', folder: 'pieces/merida/', ext: '.svg', author: 'Armando Hernandez Marroquin', license: 'GPL-2.0+' },
    chessnut:    { name: 'Chessnut', folder: 'pieces/chessnut/', ext: '.svg', author: 'Alexis Luengas', license: 'Apache-2.0' },
    fantasy:     { name: 'Фэнтези', folder: 'pieces/fantasy/', ext: '.svg', author: 'Maurizio Monge', license: 'MIT' },
    rhosgfx:     { name: 'Мягкие', folder: 'pieces/rhosgfx/', ext: '.svg', author: 'RhosGFX', license: 'CC0-1.0' },
    'kiwen-suwi': { name: 'Кругляши', folder: 'pieces/kiwen-suwi/', ext: '.svg', author: 'neverRare', license: 'CC-BY-4.0' },
    totoy:       { name: 'Малыши', folder: 'pieces/totoy/', ext: '.svg', author: 'Kosal Sen', license: 'CC-BY-4.0' },
    pseudo3d:    { name: 'Объёмные', folder: 'pieces/pseudo3d/', ext: '.svg', author: 'собственный набор приложения', license: 'CC0-1.0' },
    clay:        { name: 'Пластилин', folder: 'pieces/clay/', ext: '.webp', author: 'изображение предоставлено владельцем приложения (Дмитрий Тарасенко); пешки дорисованы в том же стиле', license: '' }
  };
  const SET_ORDER = ['cburnett', 'merida', 'chessnut', 'fantasy', 'rhosgfx', 'kiwen-suwi', 'totoy', 'pseudo3d', 'clay'];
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
    const root = document.documentElement;
    root.classList.toggle('no-coords', !!(settings && settings.coords === false));
    root.dataset.boardTheme = t;
    root.dataset.pieceSet = s;
    preloadSet(s);
    return current;
  }
  // Набор подгружается, когда выбран (ленивая загрузка); service worker кладёт его в кэш для офлайна
  const preloaded = {};
  function preloadSet(setId) {
    if (preloaded[setId] || typeof Image === 'undefined') return;
    preloaded[setId] = true;
    PIECES.forEach(c => { const im = new Image(); im.src = pieceUrl(c, setId); });
  }
  function setUrls(setId) { return PIECES.map(c => pieceUrl(c, setId)); }
  function allAssetUrls() {
    const out = [];
    for (const s in PIECE_SETS) PIECES.forEach(c => out.push(pieceUrl(c, s)));
    return out;
  }
  root.Themes = { THEMES, THEME_ORDER, PIECE_SETS, SET_ORDER, PIECES, pieceUrl, pieceUrlFor, apply, preloadSet, setUrls, allAssetUrls, current: () => current };
})(typeof self !== 'undefined' ? self : this);
