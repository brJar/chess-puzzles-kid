/* Шахматные задачки — логика в стиле chess.com Puzzles, адаптированная для ребёнка 6–7 лет.
 * Формат задачек Lichess: fen — позиция ДО хода соперника, moves[0] — ход соперника,
 * moves[1], moves[3]… — ходы решающего, moves[2], moves[4]… — автоматические ответы соперника.
 */
(function () {
  'use strict';

  const STORE_KEY = 'chessKidsProgress.v1';
  const FILES = 'abcdefgh';
  const CP = window.ChessProgress;
  const API = 'api/';
  const AUTH_KEY = 'chessKidsAuth.v1';

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');
  const wrapEl = $('board-wrap');

  // ---------- Прогресс ----------
  // Прогресс хранится в телефоне (localStorage) и, если выполнен вход, синхронизируется с аккаунтом.
  const defaultProgress = () => CP.defaults();
  let progress = defaultProgress();

  // Применяет оформление (тема доски, набор фигур, координаты) и перерисовывает доску, если набор сменился
  let appliedSet = null;
  function applySettings() {
    Themes.apply(progress.settings);
    const set = Themes.current().pieceSet;
    if (appliedSet !== null && appliedSet !== set && game && !$('screen-puzzle').classList.contains('hidden')) renderBoard();
    appliedSet = set;
    if (typeof preloadSounds === 'function') preloadSounds();
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      progress = CP.normalize(raw ? JSON.parse(raw) : null);
    } catch (e) { progress = defaultProgress(); }
    applySettings();
  }
  function storeLocal() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); } catch (e) {}
  }
  function saveProgress() {
    progress.stars = Object.values(progress.solved).reduce((a, b) => a + b, 0);
    progress.updatedAt = Date.now();
    storeLocal();
    Sync.schedule();
  }

  // ---------- Аккаунт и синхронизация ----------
  const Sync = (function () {
    let auth = null;          // { token, name }
    let timer = null, busy = false, dirty = false, seq = 0;
    try { auth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch (e) { auth = null; }
    try { dirty = localStorage.getItem(AUTH_KEY + '.dirty') === '1'; } catch (e) {}
    function setDirty(v) { if (v) seq++; dirty = v; try { localStorage.setItem(AUTH_KEY + '.dirty', v ? '1' : '0'); } catch (e) {} }
    async function call(method, path, body) {
      const headers = { 'Content-Type': 'application/json' };
      if (auth && auth.token) headers.Authorization = 'Bearer ' + auth.token;
      const r = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
      let data = {};
      try { data = await r.json(); } catch (e) {}
      return { status: r.status, data };
    }
    function adopt(serverProgress) {
      const merged = CP.merge(progress, serverProgress);
      progress = merged;
      storeLocal();
      applySettings();
    }
    async function push() {
      if (!auth || busy) return;
      busy = true;
      const mySeq = seq;
      try {
        const r = await call('PUT', 'progress', { progress });
        // если во время отправки прогресс снова изменился — оставляем «не сохранено» и отправляем ещё раз
        if (r.status === 200) { adopt(r.data.progress); if (mySeq === seq) setDirty(false); else { clearTimeout(timer); timer = setTimeout(push, 500); } }
        else if (r.status === 401) { logout(true); }
      } catch (e) { /* нет сети — попробуем позже */ }
      finally { busy = false; onChange(); }
    }
    function schedule() {
      if (!auth) return;
      setDirty(true);
      clearTimeout(timer);
      timer = setTimeout(push, 800);
    }
    async function pull() {
      if (!auth) return;
      try {
        const r = await call('GET', 'progress');
        if (r.status === 200) {
          adopt(r.data.progress);
          auth.name = r.data.name || auth.name;
          if (dirty || JSON.stringify(CP.normalize(r.data.progress).solved) !== JSON.stringify(progress.solved)) await push();
        } else if (r.status === 401) logout(true);
      } catch (e) {}
      onChange();
    }
    async function login(action, name, password) {
      const r = await call('POST', 'auth', { action, name, password, progress });
      if (r.status !== 200) return { ok: false, error: r.data.error || 'server', status: r.status, retryAfter: r.data.retryAfter };
      auth = { token: r.data.token, name: r.data.name };
      try { localStorage.setItem(AUTH_KEY, JSON.stringify(auth)); } catch (e) {}
      adopt(r.data.progress);
      setDirty(false);
      onChange();
      return { ok: true };
    }
    function logout(expired) {
      auth = null;
      try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
      setDirty(false);
      if (!expired) {
        // при выходе прогресс аккаунта не остаётся на общем устройстве
        progress = defaultProgress();
        storeLocal();
        applySettings();
      }
      onChange();
    }
    let onChange = () => {};
    window.addEventListener('online', () => { if (dirty) push(); });
    return {
      schedule, pull, push, login, logout,
      user: () => auth && auth.name, isDirty: () => dirty,
      onChange: (fn) => { onChange = fn; }
    };
  })();

  // ---------- Звук: настоящие шахматные звуки Lichess (mp3), набор выбирается в настройках ----------
  const SOUND_SETS = {
    standard: { name: 'Стандарт' },
    piano: { name: 'Пианино' },
    nes: { name: '8 бит' },
    sfx: { name: 'Эффекты' }
  };
  const SOUND_ORDER = ['standard', 'piano', 'nes', 'sfx'];
  const SOUND_FILES = ['Move', 'Capture', 'Check', 'Error', 'Confirmation', 'Victory', 'Checkmate'];
  const soundCache = {};
  const soundLog = [];   // для автотестов: какие звуки запускались
  function soundSetId() {
    const id = progress.settings.soundSet;
    return SOUND_SETS[id] ? id : 'standard';
  }
  function soundUrl(file, set) { return 'sound/' + (set || soundSetId()) + '/' + file + '.mp3'; }
  function getAudio(file, set) {
    const url = soundUrl(file, set);
    if (!soundCache[url]) { const a = new Audio(url); a.preload = 'auto'; soundCache[url] = a; }
    return soundCache[url];
  }
  function preloadSounds(set) { SOUND_FILES.forEach(f => { try { getAudio(f, set); } catch (e) {} }); }
  function playSound(file) {
    if (!progress.settings.sound) return;
    soundLog.push(soundSetId() + '/' + file);
    if (soundLog.length > 50) soundLog.shift();
    try {
      const base = getAudio(file);
      const a = base.cloneNode();
      a.volume = 0.9;
      const pr = a.play();
      if (pr && pr.catch) pr.catch(() => {});
    } catch (e) {}
  }
  const sounds = {
    move: () => playSound('Move'),
    capture: () => playSound('Capture'),
    check: () => playSound('Check'),
    mate: () => playSound('Checkmate'),
    wrong: () => playSound('Error'),
    success: () => playSound('Victory'),
    hint: () => playSound('Confirmation'),
    levelUp: () => playSound('Confirmation')
  };
  // звук сделанного хода: взятие — Capture, шах — Check, иначе Move (как на Lichess)
  function moveSound(m) {
    if (game.in_check()) { if (game.in_checkmate()) sounds.mate(); else sounds.check(); }
    else if (m && m.captured) sounds.capture();
    else sounds.move();
  }


  // ---------- Уровни ----------
  const byLevel = {};
  PUZZLES.forEach(p => { (byLevel[String(p.level)] = byLevel[String(p.level)] || []).push(p); });
  const RATED = 'rated';   // режим «по рейтингу», как основной режим Puzzles на chess.com
  const levelInfo = (id) => LEVELS.find(l => String(l.id) === String(id));

  function levelSolvedCount(lvl) {
    return (byLevel[lvl] || []).filter(p => progress.solved[p.id]).length;
  }
  function levelStars(lvl) {
    return (byLevel[lvl] || []).reduce((s, p) => s + (progress.solved[p.id] || 0), 0);
  }

  // ---------- Состояние задачки ----------
  let game = null;
  let puzzle = null;
  let level = 'b1';         // id уровня (строка) или RATED
  let rated = false;       // попытка уже учтена в рейтинге
  let lastDelta = null;
  let ply = 0;             // индекс следующего ожидаемого хода в puzzle.moves
  let playerColor = 'w';
  let flipped = false;
  let selected = null;
  let phase = 'idle';      // idle | anim | play | solved | failed | viewing
  let mistakes = 0;
  let hintStage = 0;
  let usedHint = false;
  let sawSolution = false;
  let counted = false;     // результат этой попытки уже учтён в серии
  let lastMove = null;
  let hintSquares = null;
  let timers = [];

  function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); return t; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  // ---------- Доска ----------
  function squareOrder() {
    const out = [];
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const file = flipped ? 7 - f : f;
        const rank = flipped ? r : 7 - r;
        out.push(FILES[file] + (rank + 1));
      }
    }
    return out;
  }

  function buildBoard() {
    boardEl.innerHTML = '';
    squareOrder().forEach((coord, i) => {
      const sq = document.createElement('div');
      const file = coord.charCodeAt(0) - 97;
      const rank = parseInt(coord[1], 10);
      sq.className = 'square ' + ((file + rank) % 2 === 1 ? 'dark' : 'light');
      sq.dataset.coord = coord;
      const col = i % 8, row = Math.floor(i / 8);
      if (row === 7) { const c = document.createElement('span'); c.className = 'coord file'; c.textContent = coord[0]; sq.appendChild(c); }
      if (col === 0) { const c = document.createElement('span'); c.className = 'coord rank'; c.textContent = coord[1]; sq.appendChild(c); }
      boardEl.appendChild(sq);
    });
  }

  function sqEl(coord) { return boardEl.querySelector('[data-coord="' + coord + '"]'); }

  function renderBoard() {
    boardEl.querySelectorAll('.square').forEach(sq => {
      const coord = sq.dataset.coord;
      const old = sq.querySelector('.piece');
      if (old) old.remove();
      sq.classList.remove('selected', 'possible', 'capture', 'last', 'check', 'hint-from', 'hint-to');
      const p = game.get(coord);
      if (p) {
        const d = document.createElement('div');
        d.className = 'piece';
        d.style.backgroundImage = "url('" + Themes.pieceUrlFor(p.color, p.type) + "')";
        sq.appendChild(d);
      }
    });
    if (lastMove) {
      [lastMove.from, lastMove.to].forEach(c => { const e = sqEl(c); if (e) e.classList.add('last'); });
    }
    // до вступительного хода соперника шах стоит его королю — не подсвечиваем,
    // чтобы задачка не выглядела так, будто шах уже поставлен в начале
    if (game.in_check() && ply >= 1) {
      const turn = game.turn();
      boardEl.querySelectorAll('.square').forEach(sq => {
        const p = game.get(sq.dataset.coord);
        if (p && p.type === 'k' && p.color === turn) sq.classList.add('check');
      });
    }
    if (selected) {
      const e = sqEl(selected); if (e) e.classList.add('selected');
      game.moves({ square: selected, verbose: true }).forEach(m => {
        const t = sqEl(m.to);
        if (t) { t.classList.add('possible'); if (m.captured || m.flags.indexOf('e') >= 0) t.classList.add('capture'); }
      });
    }
    if (hintSquares) {
      if (hintSquares.from) { const e = sqEl(hintSquares.from); if (e) e.classList.add('hint-from'); }
      if (hintSquares.to) { const e = sqEl(hintSquares.to); if (e) e.classList.add('hint-to'); }
    }
  }

  function flyPiece(move, done) {
    const fromEl = sqEl(move.from), toEl = sqEl(move.to);
    const pieceEl = fromEl && fromEl.querySelector('.piece');
    if (!fromEl || !toEl || !pieceEl) { done(); return; }
    const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect(), w = wrapEl.getBoundingClientRect();
    const fly = document.createElement('div');
    fly.id = 'fly';
    fly.style.backgroundImage = pieceEl.style.backgroundImage;
    fly.style.width = (a.width * 0.92) + 'px';
    fly.style.height = (a.height * 0.92) + 'px';
    fly.style.left = (a.left - w.left + a.width * 0.04) + 'px';
    fly.style.top = (a.top - w.top + a.height * 0.04) + 'px';
    wrapEl.appendChild(fly);
    pieceEl.style.visibility = 'hidden';
    requestAnimationFrame(() => {
      fly.style.transform = 'translate(' + (b.left - a.left) + 'px,' + (b.top - a.top) + 'px)';
    });
    later(() => { fly.remove(); done(); }, 300);
  }

  // ---------- Баннер ----------
  function setBanner(text, kind, icon) {
    $('banner-text').textContent = text;
    $('banner').className = 'banner' + (kind ? ' ' + kind : '');
    $('feedback').textContent = icon || '';
    $('feedback').className = 'feedback' + (kind ? ' ' + kind : '');
    $('turn-dot').className = 'turn-dot ' + playerColor;
    $('turn-dot').style.visibility = kind ? 'hidden' : 'visible';
  }
  function turnText() { return playerColor === 'w' ? 'Ход белых' : 'Ход чёрных'; }
  function goalText() {
    const g = puzzle.goal;
    if (g === 'capture') return 'Съешь фигуру!';
    if (g === 'check') return 'Поставь шах!';
    if (g === 'mate1') return 'Мат в 1 ход!';
    if (g === 'mate2') return 'Мат в 2 хода!';
    return 'Найди лучший ход!';
  }

  function renderDots() {
    const list = level === RATED ? [] : (byLevel[level] || []);
    const el = $('progress-dots');
    el.innerHTML = '';
    el.classList.toggle('count', list.length > 20);
    if (list.length > 20) {
      // в больших наборах вместо точек — счётчик решённых
      const done = list.filter(p => progress.solved[p.id]).length;
      el.textContent = 'Решено ' + done + ' из ' + list.length;
      return;
    }
    list.forEach(p => {
      const i = document.createElement('i');
      if (progress.solved[p.id]) i.className = 'done';
      if (puzzle && p.id === puzzle.id) i.className += ' cur';
      el.appendChild(i);
    });
  }

  function updateHeader() {
    const info = levelInfo(level);
    $('level-title').textContent = level === RATED ? 'По рейтингу' : (info ? info.name : '');
    $('puzzle-rating').textContent = '📈 ' + progress.rating;
    $('streak').textContent = '🔥 ' + progress.streak;
  }

  function showControls(opts) {
    $('btn-hint').classList.toggle('hidden', !opts.hint);
    $('btn-retry').classList.toggle('hidden', !opts.retry);
    $('btn-solution').classList.toggle('hidden', !opts.solution);
    $('btn-next').classList.toggle('hidden', !opts.next);
  }

  // ---------- Запуск задачки ----------
  function uciMove(u) {
    const m = { from: u.slice(0, 2), to: u.slice(2, 4) };
    if (u.length > 4) m.promotion = u[4];
    return m;
  }

  function startPuzzle(p, mode) {
    clearTimers();
    puzzle = p;
    level = mode || String(p.level);
    progress.lastLevel = level;
    rated = !!progress.attempted[p.id];   // рейтинг меняется только за первую попытку
    lastDelta = null;
    $('rating-delta').textContent = '';
    $('rating-delta').className = 'delta';
    game = new Chess(p.fen);
    ply = 0;
    selected = null;
    mistakes = 0;
    hintStage = 0;
    usedHint = false;
    sawSolution = false;
    counted = false;
    lastMove = null;
    hintSquares = null;
    playerColor = p.fen.split(' ')[1] === 'w' ? 'b' : 'w';
    flipped = playerColor === 'b';
    buildBoard();
    renderBoard();
    updateHeader();
    renderDots();
    showControls({ hint: false });
    phase = 'anim';
    setBanner('Смотри на соперника…');
    later(() => {
      const m = game.move(uciMove(p.moves[0]));
      flyPiece(m, () => {
        lastMove = m;
        moveSound(m);
        ply = 1;
        renderBoard();
        phase = 'play';
        setBanner(turnText() + ' · ' + goalText());
        showControls({ hint: true });
      });
    }, 500);
  }

  function expected() { return puzzle.moves[ply]; }

  function isAcceptable(mv) {
    const u = mv.from + mv.to + (mv.promotion || '');
    if (u === expected()) return true;
    const goal = puzzle.goal;
    const isLastPlayerMove = ply >= puzzle.moves.length - 1;
    if (goal === 'mate1' || (goal === 'mate2' && isLastPlayerMove) || isLastPlayerMove) {
      if (game.in_checkmate()) return true;
    }
    if (goal === 'check' && game.in_check()) return true;
    if (goal === 'capture') {
      // любая другая «бесплатная» фигура тоже засчитывается, если решение — взятие
      return false;
    }
    return false;
  }

  function tryPlayerMove(from, to, promotion) {
    if (phase !== 'play') return;
    const mv = game.move({ from: from, to: to, promotion: promotion || 'q' });
    if (!mv) return false;
    selected = null;
    hintSquares = null;
    lastMove = mv;
    moveSound(mv);
    renderBoard();
    if (isAcceptable(mv)) {
      ply++;
      hintStage = 0;
      if (ply >= puzzle.moves.length || game.game_over()) {
        onSolved();
      } else {
        phase = 'anim';
        setBanner('Верно!', 'good', '✔');
        later(opponentReply, 550);
      }
    } else {
      onWrong(mv);
    }
    return true;
  }

  function opponentReply() {
    const m = game.move(uciMove(puzzle.moves[ply]));
    if (!m) { phase = 'play'; return; }
    flyPiece(m, () => {
      lastMove = m;
      moveSound(m);
      ply++;
      renderBoard();
      phase = 'play';
      hintStage = 0;
      setBanner(turnText() + ' · Продолжай!');
    });
  }

  function onWrong(mv) {
    mistakes++;
    sounds.wrong();
    phase = 'failed';
    rateAttempt(false);
    if (!counted) { counted = true; progress.streak = 0; }
    saveProgress();
    setBanner('Попробуй ещё раз', 'bad', '✘');
    later(() => {
      game.undo();
      lastMove = ply > 1 ? lastFromHistory() : lastMoveFromSetup();
      renderBoard();
      // после мягкого отката можно сразу пробовать снова
      if (phase === 'failed') {
        phase = 'play';
        showControls({ hint: true, retry: false, solution: mistakes >= 2 });
      }
    }, 650);
    showControls({ hint: true, retry: true, solution: mistakes >= 2 });
    updateHeader();
  }

  function lastMoveFromSetup() {
    // подсветка вступительного хода соперника
    const u = puzzle.moves[0];
    return { from: u.slice(0, 2), to: u.slice(2, 4) };
  }
  function lastFromHistory() {
    const u = puzzle.moves[ply - 1];
    return { from: u.slice(0, 2), to: u.slice(2, 4) };
  }

  // Рейтинг задачек (как на chess.com): первая попытка решена без ошибок, подсказок и решения — плюс, иначе минус
  function rateAttempt(success) {
    if (rated) return;
    rated = true;
    progress.attempted[puzzle.id] = 1;
    lastDelta = CP.ratingDelta(progress.rating, puzzle.rating, success, progress.ratingGames);
    progress.rating = Math.max(100, progress.rating + lastDelta);
    progress.ratingGames++;
    updateHeader();
    showDelta(lastDelta);
  }
  function showDelta(d) {
    const el = $('rating-delta');
    el.textContent = (d > 0 ? '+' : '') + d;
    el.className = 'delta ' + (d >= 0 ? 'up' : 'down');
  }

  function starsEarned() {
    if (sawSolution) return 0;
    if (usedHint) return 1;
    if (mistakes === 0) return 3;
    if (mistakes === 1) return 2;
    return 1;
  }

  function onSolved() {
    phase = 'solved';
    const earned = starsEarned();
    const prev = progress.solved[puzzle.id] || 0;
    rateAttempt(!sawSolution && !usedHint && mistakes === 0);
    if (earned > prev) {
      progress.solved[puzzle.id] = earned;
    } else if (!progress.solved[puzzle.id] && earned === 0 && sawSolution) {
      // решение показано — задачка остаётся нерешённой, чтобы можно было решить самой
    }
    if (!counted) {
      counted = true;
      if (!sawSolution && mistakes === 0) {
        progress.streak++;
        if (progress.streak > progress.bestStreak) progress.bestStreak = progress.streak;
      } else if (mistakes > 0 || sawSolution) {
        progress.streak = 0;
      }
    }
    saveProgress();
    updateHeader();
    renderDots();
    if (sawSolution) {
      setBanner('Вот решение', '', '');
    } else {
      sounds.success();
      confetti();
      setBanner('Молодец! ' + '⭐'.repeat(Math.max(earned, 1)), 'good', '✔');
    }
    showControls({ next: true, retry: sawSolution });
  }

  function confetti() {
    const box = document.createElement('div');
    box.id = 'confetti';
    const colors = ['#F28BB1', '#FFD640', '#5BB85B', '#3D8BFD', '#E0A96D'];
    for (let i = 0; i < 28; i++) {
      const c = document.createElement('i');
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = (Math.random() * 0.3) + 's';
      box.appendChild(c);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 2000);
  }

  // ---------- Ввод ----------
  function onSquareTap(coord) {
    if (phase !== 'play') return;
    const piece = game.get(coord);
    if (selected) {
      if (coord === selected) { selected = null; renderBoard(); return; }
      if (piece && piece.color === game.turn()) {
        selected = coord; hintSquares = null; renderBoard(); return;
      }
      const moving = game.get(selected);
      if (moving && moving.type === 'p' && (coord[1] === '8' || coord[1] === '1') &&
          game.moves({ square: selected, verbose: true }).some(m => m.to === coord && m.promotion)) {
        askPromotion(selected, coord);
        return;
      }
      const from = selected;
      const ok = tryPlayerMove(from, coord);
      if (ok === false) {
        // недопустимый ход — мягко, без штрафа
        selected = null;
        const e = sqEl(from); const pe = e && e.querySelector('.piece');
        if (pe) { pe.classList.add('shake'); setTimeout(() => pe.classList.remove('shake'), 420); }
        renderBoard();
      }
      return;
    }
    if (piece && piece.color === game.turn() && game.moves({ square: coord }).length) {
      selected = coord;
      renderBoard();
    }
  }

  function askPromotion(from, to) {
    const box = $('promo');
    box.innerHTML = '';
    ['q', 'r', 'b', 'n'].forEach(t => {
      const b = document.createElement('button');
      const img = document.createElement('img');
      img.src = Themes.pieceUrlFor(playerColor, t);
      img.alt = t;
      b.appendChild(img);
      b.dataset.promo = t;
      b.addEventListener('click', () => {
        box.classList.add('hidden');
        tryPlayerMove(from, to, t);
      });
      box.appendChild(b);
    });
    box.classList.remove('hidden');
  }

  boardEl.addEventListener('click', (e) => {
    const sq = e.target.closest('.square');
    if (sq) onSquareTap(sq.dataset.coord);
  });

  // ---------- Кнопки ----------
  $('btn-hint').addEventListener('click', () => {
    if (phase === 'failed') { retry(); }
    if (phase !== 'play') return;
    usedHint = true;
    if (!rated) { rateAttempt(false); saveProgress(); }
    sounds.hint();
    const u = expected();
    if (hintStage === 0) {
      hintSquares = { from: u.slice(0, 2) };
      hintStage = 1;
    } else {
      hintSquares = { from: u.slice(0, 2), to: u.slice(2, 4) };
    }
    selected = null;
    renderBoard();
  });

  function retry() {
    // после показа решения «Ещё раз» начинает задачку сначала
    if (phase === 'solved' && sawSolution) { startPuzzle(puzzle); return; }
    clearTimers();
    // вернуть позицию к началу хода игрока (после вступительного хода и ответов соперника)
    game = new Chess(puzzle.fen);
    for (let i = 0; i < ply; i++) game.move(uciMove(puzzle.moves[i]));
    // если ошибочный ход ещё на доске (до отката) — история уже без него, т.к. откат через 650мс
    selected = null;
    hintSquares = null;
    $('promo').classList.add('hidden');
    lastMove = ply >= 1 ? lastFromHistory() : null;
    renderBoard();
    phase = 'play';
    setBanner(turnText() + ' · ' + goalText());
    showControls({ hint: true, solution: mistakes >= 2 });
  }
  $('btn-retry').addEventListener('click', retry);

  $('btn-solution').addEventListener('click', () => {
    if (!(phase === 'play' || phase === 'failed')) return;
    clearTimers();
    sawSolution = true;
    rateAttempt(false);
    game = new Chess(puzzle.fen);
    for (let i = 0; i < ply || i < 1; i++) game.move(uciMove(puzzle.moves[i]));
    if (ply < 1) ply = 1;
    lastMove = lastFromHistory();
    selected = null; hintSquares = null;
    renderBoard();
    phase = 'viewing';
    showControls({});
    setBanner('Смотри решение…');
    const step = () => {
      if (ply >= puzzle.moves.length) { onSolved(); return; }
      const m = game.move(uciMove(puzzle.moves[ply]));
      flyPiece(m, () => {
        lastMove = m;
        moveSound(m);
        ply++;
        renderBoard();
        later(step, 650);
      });
    };
    later(step, 400);
  });

  // Режим «по рейтингу»: нерешённая задачка ближе всего к рейтингу игрока (из всех уровней сложности)
  function pickRated(excludeId) {
    const pool = PUZZLES.filter(p => typeof p.level === 'string' && !progress.attempted[p.id] && !progress.solved[p.id] && p.id !== excludeId);
    const src = pool.length ? pool : PUZZLES.filter(p => !progress.solved[p.id] && p.id !== excludeId);
    const all = src.length ? src : PUZZLES.filter(p => p.id !== excludeId);
    all.sort((a, b) => Math.abs(a.rating - progress.rating) - Math.abs(b.rating - progress.rating));
    const near = all.slice(0, 6);
    return near[Math.floor(Math.random() * near.length)];
  }

  function nextPuzzle() {
    if (level === RATED) { startPuzzle(pickRated(puzzle && puzzle.id), RATED); return; }
    const list = byLevel[level] || [];
    const idx = list.findIndex(p => p.id === puzzle.id);
    // следующая нерешённая в этом уровне, иначе следующая по порядку
    for (let k = 1; k <= list.length; k++) {
      const p = list[(idx + k) % list.length];
      if (!progress.solved[p.id]) { startPuzzle(p); return; }
    }
    startPuzzle(list[(idx + 1) % list.length]);
  }
  $('btn-next').addEventListener('click', nextPuzzle);

  $('btn-back').addEventListener('click', showLevels);

  // ---------- Экран уровней ----------
  function levelCard(l) {
    const id = String(l.id);
    const list = byLevel[id] || [];
    const done = levelSolvedCount(id);
    const btn = document.createElement('button');
    btn.className = 'level-card';
    btn.dataset.level = id;
    btn.innerHTML =
      '<span class="lvl-icon"><img src="' + Themes.pieceUrl(l.piece) + '" alt=""></span>' +
      '<span class="lvl-info"><span class="lvl-name"></span>' +
      '<div class="lvl-sub"></div>' +
      '<div class="bar"><i style="width:' + (list.length ? Math.round(done / list.length * 100) : 0) + '%"></i></div></span>' +
      '<span class="lvl-stars">⭐ ' + levelStars(id) + '</span>';
    btn.querySelector('.lvl-name').textContent = l.name;
    const sub = btn.querySelector('.lvl-sub');
    sub.textContent = done + ' из ' + list.length + ' · ';
    const rng = document.createElement('span');
    rng.className = 'nowrap';
    rng.textContent = 'рейтинг ' + l.range;
    sub.appendChild(rng);
    btn.addEventListener('click', () => {
      const p = list.find(x => !progress.solved[x.id]) || list[0];
      if (!p) return;
      showPuzzleScreen();
      startPuzzle(p);
    });
    return btn;
  }
  function renderLevels() {
    const box = $('levels');
    box.innerHTML = '';
    const ratedBtn = document.createElement('button');
    ratedBtn.className = 'level-card rated-card';
    ratedBtn.dataset.level = RATED;
    ratedBtn.innerHTML = '<span class="lvl-icon"><span class="emoji">📈</span></span>' +
      '<span class="lvl-info"><span class="lvl-name">Задачки по рейтингу</span>' +
      '<div class="lvl-sub">Мой рейтинг: <b id="my-rating"></b> · задачки под мой уровень</div></span>';
    ratedBtn.querySelector('#my-rating').textContent = progress.rating;
    ratedBtn.addEventListener('click', () => { showPuzzleScreen(); startPuzzle(pickRated(), RATED); });
    box.appendChild(ratedBtn);
    const groups = [['difficulty', 'Выбери сложность'], ['themes', 'Темы для начинающих']];
    groups.forEach(([g, title]) => {
      const h = document.createElement('h2');
      h.className = 'group-title';
      h.textContent = title;
      box.appendChild(h);
      LEVELS.filter(l => l.group === g).forEach(l => box.appendChild(levelCard(l)));
    });
    $('total-stars').textContent = '⭐ ' + progress.stars;
    $('best-streak').textContent = '🔥 ' + progress.bestStreak;
    $('btn-sound').textContent = progress.settings.sound ? '🔊' : '🔇';
    renderAccount();
  }

  function renderAccount() {
    const name = Sync.user();
    $('btn-account').textContent = name ? '👤 ' + name : '👤 Войти';
    $('btn-reset-progress').classList.toggle('hidden', !!name);
    $('sync-note').textContent = name ? (Sync.isDirty() ? 'Сохраню в аккаунт, когда будет интернет' : 'Прогресс сохранён в аккаунте') : 'Войди, чтобы прогресс сохранялся на всех устройствах';
  }

  // ---------- Окно входа / регистрации ----------
  let authMode = 'login';
  const AUTH_ERRORS = {
    bad_name: 'Имя: 2–24 буквы или цифры',
    bad_password: 'Пароль: не меньше 6 символов',
    name_taken: 'Такое имя уже занято — придумай другое',
    wrong_credentials: 'Неверное имя или пароль',
    locked: 'Слишком много попыток. Подожди 5 минут',
    server: 'Не получилось. Проверь интернет и попробуй ещё раз'
  };
  function openAuth() {
    const name = Sync.user();
    $('auth-form').classList.toggle('hidden', !!name);
    $('auth-user').classList.toggle('hidden', !name);
    $('auth-user-name').textContent = name || '';
    $('auth-error').textContent = '';
    setAuthMode(authMode);
    $('auth').classList.remove('hidden');
  }
  function setAuthMode(m) {
    authMode = m;
    $('tab-login').classList.toggle('active', m === 'login');
    $('tab-signup').classList.toggle('active', m === 'signup');
    $('auth-submit').textContent = m === 'login' ? 'Войти' : 'Создать аккаунт';
    $('auth-password').setAttribute('autocomplete', m === 'login' ? 'current-password' : 'new-password');
    $('auth-error').textContent = '';
  }
  $('btn-account').addEventListener('click', openAuth);
  $('auth-close').addEventListener('click', () => $('auth').classList.add('hidden'));
  $('tab-login').addEventListener('click', () => setAuthMode('login'));
  $('tab-signup').addEventListener('click', () => setAuthMode('signup'));
  $('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('auth-name').value.trim();
    const pass = $('auth-password').value;
    if (name.length < 2) { $('auth-error').textContent = AUTH_ERRORS.bad_name; return; }
    if (pass.length < 6) { $('auth-error').textContent = AUTH_ERRORS.bad_password; return; }
    $('auth-submit').disabled = true;
    $('auth-error').textContent = '';
    let r;
    try { r = await Sync.login(authMode, name, pass); } catch (err) { r = { ok: false, error: 'server' }; }
    $('auth-submit').disabled = false;
    if (!r.ok) { $('auth-error').textContent = AUTH_ERRORS[r.error] || AUTH_ERRORS.server; return; }
    $('auth-password').value = '';
    $('auth').classList.add('hidden');
    renderLevels();
  });
  $('btn-logout').addEventListener('click', () => {
    if (!confirm('Выйти из аккаунта? Прогресс останется в аккаунте.')) return;
    Sync.logout();
    $('auth').classList.add('hidden');
    renderLevels();
  });
  Sync.onChange(() => {
    if (!$('screen-levels').classList.contains('hidden')) renderLevels();
    else { renderAccount(); updateHeader(); }
  });

  function showPuzzleScreen() {
    $('screen-levels').classList.add('hidden');
    $('screen-puzzle').classList.remove('hidden');
  }
  function showLevels() {
    clearTimers();
    phase = 'idle';
    $('screen-puzzle').classList.add('hidden');
    $('screen-levels').classList.remove('hidden');
    renderLevels();
  }

  // ---------- Экран настроек (доска и фигуры) ----------
  function buildPreview() {
    const b = $('preview-board');
    if (b.childElementCount) return;
    // маленькая позиция для предпросмотра: по 6 фигур каждого цвета
    const layout = { a8: 'bR', d8: 'bQ', g8: 'bK', b7: 'bP', e7: 'bB', f6: 'bN', c3: 'wN', d2: 'wP', f2: 'wB', a1: 'wR', d1: 'wQ', g1: 'wK' };
    for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) {
      const coord = FILES[f] + (r + 1);
      const sq = document.createElement('div');
      sq.className = 'square ' + ((f + r + 1) % 2 === 1 ? 'dark' : 'light');
      sq.dataset.coord = coord;
      if (r === 0) { const c = document.createElement('span'); c.className = 'coord file'; c.textContent = coord[0]; sq.appendChild(c); }
      if (f === 0) { const c = document.createElement('span'); c.className = 'coord rank'; c.textContent = coord[1]; sq.appendChild(c); }
      if (layout[coord]) { const d = document.createElement('div'); d.className = 'piece'; d.dataset.piece = layout[coord]; sq.appendChild(d); }
      b.appendChild(sq);
    }
  }
  function renderSettings() {
    buildPreview();
    const st = progress.settings;
    $('preview-board').querySelectorAll('.piece').forEach(d => { d.style.backgroundImage = "url('" + Themes.pieceUrl(d.dataset.piece) + "')"; });
    const tl = $('theme-list');
    tl.innerHTML = '';
    Themes.THEME_ORDER.forEach(id => {
      const t = Themes.THEMES[id];
      const btn = document.createElement('button');
      btn.className = 'theme-opt' + (st.theme === id || (!Themes.THEMES[st.theme] && id === 'default') ? ' active' : '');
      btn.dataset.theme = id;
      btn.setAttribute('aria-pressed', btn.classList.contains('active') ? 'true' : 'false');
      const sw = document.createElement('span');
      sw.className = 'swatch';
      for (let i = 0; i < 4; i++) { const c = document.createElement('i'); c.style.background = i % 3 === 0 ? t.vars['--light'] : t.vars['--dark']; sw.appendChild(c); }
      const nm = document.createElement('span');
      nm.className = 'opt-name';
      nm.textContent = t.name;
      btn.appendChild(sw); btn.appendChild(nm);
      btn.addEventListener('click', () => { progress.settings.theme = id; saveProgress(); applySettings(); renderSettings(); });
      tl.appendChild(btn);
    });
    const sl = $('set-list');
    sl.innerHTML = '';
    Themes.SET_ORDER.forEach(id => {
      const set = Themes.PIECE_SETS[id];
      const btn = document.createElement('button');
      btn.className = 'set-opt' + (Themes.current().pieceSet === id ? ' active' : '');
      btn.dataset.set = id;
      btn.setAttribute('aria-pressed', btn.classList.contains('active') ? 'true' : 'false');
      const pv = document.createElement('span');
      pv.className = 'set-preview';
      ['wN', 'bQ'].forEach(code => { const im = document.createElement('img'); im.src = Themes.pieceUrl(code, id); im.alt = ''; im.loading = 'lazy'; pv.appendChild(im); });
      const nm = document.createElement('span');
      nm.className = 'opt-name';
      nm.textContent = set.name;
      btn.appendChild(pv); btn.appendChild(nm);
      btn.addEventListener('click', () => { progress.settings.pieceSet = id; saveProgress(); applySettings(); renderSettings(); });
      sl.appendChild(btn);
    });
    $('set-coords').checked = st.coords !== false;
    $('set-sound').checked = !!st.sound;
    const sl2 = $('sound-set-list');
    sl2.innerHTML = '';
    SOUND_ORDER.forEach(id => {
      const btn = document.createElement('button');
      btn.className = 'sound-opt' + (soundSetId() === id ? ' active' : '');
      btn.dataset.sound = id;
      btn.setAttribute('aria-pressed', soundSetId() === id ? 'true' : 'false');
      btn.innerHTML = '<span class="snd-ico">🔊</span><span class="opt-name"></span>';
      btn.querySelector('.opt-name').textContent = SOUND_SETS[id].name;
      btn.disabled = !st.sound;
      btn.addEventListener('click', () => {
        progress.settings.soundSet = id;
        saveProgress();
        preloadSounds(id);
        playSound('Move');   // послушать выбранный набор
        renderSettings();
      });
      sl2.appendChild(btn);
    });
    const cl = $('credits-list');
    if (!cl.childElementCount) {
    const lh = document.createElement('li'); lh.textContent = 'Фигуры:'; cl.appendChild(lh);
    Themes.SET_ORDER.forEach(id => {
      const set = Themes.PIECE_SETS[id];
      const li = document.createElement('li');
      li.textContent = set.name + ' — ' + set.author + (set.license ? ', ' + set.license : '');
      cl.appendChild(li);
    });
    const sh = document.createElement('li'); sh.textContent = 'Звуки: Lichess (lichess-org/lila), AGPL-3.0+; наборы «Пианино», «8 бит», «Эффекты» — Enigmahack'; cl.appendChild(sh);
    }
  }
  function showSettings() {
    $('screen-levels').classList.add('hidden');
    $('screen-settings').classList.remove('hidden');
    renderSettings();
    window.scrollTo(0, 0);
  }
  $('btn-settings').addEventListener('click', showSettings);
  $('settings-back').addEventListener('click', () => {
    $('screen-settings').classList.add('hidden');
    $('screen-levels').classList.remove('hidden');
    renderLevels();
  });
  $('set-coords').addEventListener('change', (e) => { progress.settings.coords = e.target.checked; saveProgress(); applySettings(); });
  $('set-sound').addEventListener('change', (e) => { progress.settings.sound = e.target.checked; saveProgress(); renderLevels(); });

  $('btn-sound').addEventListener('click', () => {
    progress.settings.sound = !progress.settings.sound;
    saveProgress();
    renderLevels();
    if (progress.settings.sound) sounds.hint();
  });
  $('btn-reset-progress').addEventListener('click', () => {
    if (confirm('Сбросить все звёзды и прогресс на этом телефоне?')) {
      const settings = progress.settings;
      progress = defaultProgress();
      progress.settings = settings;
      saveProgress();
      renderLevels();
    }
  });

  // ---------- Старт ----------
  loadProgress();
  preloadSounds();
  if (typeof Chess === 'undefined' || !PUZZLES.length) {
    $('levels').textContent = 'Ошибка загрузки';
  } else {
    renderLevels();
    Sync.pull();
  }

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  // для автотестов
  window.__app = {
    sounds: () => soundLog.slice(),
    sync: Sync,
    state: () => ({ phase, ply, level, rated, lastDelta, rating: progress.rating, mistakes, hintStage, usedHint, sawSolution, playerColor, flipped, id: puzzle && puzzle.id, fen: game && game.fen(), expected: puzzle && puzzle.moves[ply] }),
    progress: () => progress
  };
})();
