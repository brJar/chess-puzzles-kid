/* Общая логика прогресса: используется и в браузере (window.ChessProgress), и на сервере (require).
 * Прогресс: решённые задачки (лучшие звёзды), попытки для рейтинга, серия, рейтинг задачек, настройки.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChessProgress = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const START_RATING = 800;
  const DEFAULT_SETTINGS = { sound: true, theme: 'default', pieceSet: 'cburnett', coords: true, soundSet: 'standard' };

  function defaults() {
    return {
      solved: {}, attempted: {}, stars: 0, streak: 0, bestStreak: 0,
      rating: START_RATING, ratingGames: 0, lastLevel: null,
      settings: Object.assign({}, DEFAULT_SETTINGS), updatedAt: 0
    };
  }

  const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const ID_RE = /^[A-Za-z0-9]{3,12}$/;

  // Приводит произвольный (в т.ч. старый v1 или присланный клиентом) объект к безопасному виду
  function normalize(p) {
    const out = defaults();
    if (!isObj(p)) return out;
    if (isObj(p.solved)) for (const k in p.solved) {
      const v = Math.round(num(p.solved[k], 0));
      if (ID_RE.test(k) && v >= 1) out.solved[k] = Math.min(v, 3);
    }
    if (isObj(p.attempted)) for (const k in p.attempted) if (ID_RE.test(k)) out.attempted[k] = 1;
    for (const k in out.solved) out.attempted[k] = 1;
    out.streak = Math.max(0, Math.round(num(p.streak, 0)));
    out.bestStreak = Math.max(out.streak, Math.round(num(p.bestStreak, 0)));
    out.rating = Math.min(3500, Math.max(100, Math.round(num(p.rating, START_RATING))));
    out.ratingGames = Math.max(0, Math.round(num(p.ratingGames, 0)));
    out.updatedAt = Math.max(0, num(p.updatedAt, 0));
    if (typeof p.lastLevel === 'string' || typeof p.lastLevel === 'number') out.lastLevel = String(p.lastLevel).slice(0, 8);
    const s = isObj(p.settings) ? p.settings : {};
    // совместимость с v1: sound лежал в корне
    const sound = typeof s.sound === 'boolean' ? s.sound : (typeof p.sound === 'boolean' ? p.sound : true);
    out.settings = {
      sound: sound,
      theme: typeof s.theme === 'string' && /^[a-z0-9-]{1,24}$/.test(s.theme) ? s.theme : DEFAULT_SETTINGS.theme,
      pieceSet: typeof s.pieceSet === 'string' && /^[a-z0-9-]{1,24}$/.test(s.pieceSet) ? s.pieceSet : DEFAULT_SETTINGS.pieceSet,
      coords: typeof s.coords === 'boolean' ? s.coords : DEFAULT_SETTINGS.coords,
      soundSet: typeof s.soundSet === 'string' && /^[a-z0-9-]{1,24}$/.test(s.soundSet) ? s.soundSet : DEFAULT_SETTINGS.soundSet
    };
    out.stars = Object.values(out.solved).reduce((a, b) => a + b, 0);
    return out;
  }

  // Слияние двух копий прогресса (телефон + аккаунт): ничего решённого не теряется
  function merge(a, b) {
    a = normalize(a); b = normalize(b);
    const newer = b.updatedAt > a.updatedAt ? b : a;
    const out = defaults();
    for (const src of [a, b]) {
      for (const k in src.solved) out.solved[k] = Math.max(out.solved[k] || 0, src.solved[k]);
      for (const k in src.attempted) out.attempted[k] = 1;
    }
    out.bestStreak = Math.max(a.bestStreak, b.bestStreak);
    out.streak = newer.streak;
    // рейтинг — из более свежей копии; при равенстве — тот, где больше рейтинговых попыток
    const rsrc = a.updatedAt === b.updatedAt ? (a.ratingGames >= b.ratingGames ? a : b) : newer;
    out.rating = rsrc.rating;
    out.ratingGames = Math.max(a.ratingGames, b.ratingGames);
    out.lastLevel = newer.lastLevel;
    out.settings = Object.assign({}, newer.settings);
    out.updatedAt = Math.max(a.updatedAt, b.updatedAt);
    out.stars = Object.values(out.solved).reduce((x, y) => x + y, 0);
    out.bestStreak = Math.max(out.bestStreak, out.streak);
    return out;
  }

  // Рейтинг задачек как на chess.com: Эло против рейтинга задачки, только первая попытка
  function ratingDelta(userRating, puzzleRating, success, games) {
    const k = games < 20 ? 40 : 24;
    const expected = 1 / (1 + Math.pow(10, (puzzleRating - userRating) / 400));
    return Math.round(k * ((success ? 1 : 0) - expected));
  }

  return { defaults, normalize, merge, ratingDelta, START_RATING, DEFAULT_SETTINGS };
});
