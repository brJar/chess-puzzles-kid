/* Шахматные задачки — логика в стиле chess.com Puzzles, адаптированная для ребёнка 6–7 лет.
 * Формат задачек Lichess: fen — позиция ДО хода соперника, moves[0] — ход соперника,
 * moves[1], moves[3]… — ходы решающего, moves[2], moves[4]… — автоматические ответы соперника.
 */
(function () {
  'use strict';

  const STORE_KEY = 'chessKidsProgress.v1';
  const FILES = 'abcdefgh';
  const PIECE_CODE = { w: { k: 'wK', q: 'wQ', r: 'wR', b: 'wB', n: 'wN', p: 'wP' },
                       b: { k: 'bK', q: 'bQ', r: 'bR', b: 'bB', n: 'bN', p: 'bP' } };

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');
  const wrapEl = $('board-wrap');

  // ---------- Прогресс ----------
  const defaultProgress = () => ({ solved: {}, stars: 0, streak: 0, bestStreak: 0, sound: true, lastLevel: 1 });
  let progress = defaultProgress();

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) progress = Object.assign(defaultProgress(), JSON.parse(raw));
      if (!progress.solved || typeof progress.solved !== 'object') progress.solved = {};
    } catch (e) { progress = defaultProgress(); }
  }
  function saveProgress() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); } catch (e) {}
  }

  // ---------- Звук (WebAudio, без файлов) ----------
  let audioCtx = null;
  function tone(freq, dur, type, gain, delay) {
    if (!progress.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t0 = audioCtx.currentTime + (delay || 0);
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.2, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) {}
  }
  const sounds = {
    move: () => tone(420, 0.09, 'triangle', 0.18),
    capture: () => { tone(300, 0.08, 'square', 0.12); tone(200, 0.12, 'square', 0.1, 0.05); },
    wrong: () => { tone(220, 0.18, 'sine', 0.15); tone(180, 0.22, 'sine', 0.15, 0.12); },
    success: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.2, i * 0.11)); },
    hint: () => tone(880, 0.12, 'sine', 0.12),
    levelUp: () => { [659, 784, 988, 1318].forEach((f, i) => tone(f, 0.25, 'sine', 0.2, i * 0.12)); }
  };

  // ---------- Уровни ----------
  const byLevel = {};
  PUZZLES.forEach(p => { (byLevel[p.level] = byLevel[p.level] || []).push(p); });

  function levelSolvedCount(lvl) {
    return (byLevel[lvl] || []).filter(p => progress.solved[p.id]).length;
  }
  function levelStars(lvl) {
    return (byLevel[lvl] || []).reduce((s, p) => s + (progress.solved[p.id] || 0), 0);
  }
  // Уровень открыт, если предыдущий пройден минимум на 60% (как открытие уровней по порядку)
  function isUnlocked(lvl) {
    if (lvl <= 1) return true;
    const prev = byLevel[lvl - 1] || [];
    if (!prev.length) return true;
    return levelSolvedCount(lvl - 1) >= Math.ceil(prev.length * 0.6);
  }

  // ---------- Состояние задачки ----------
  let game = null;
  let puzzle = null;
  let level = 1;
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
        d.style.backgroundImage = "url('pieces/" + PIECE_CODE[p.color][p.type] + ".svg')";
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
    const list = byLevel[level] || [];
    const el = $('progress-dots');
    el.innerHTML = '';
    list.forEach(p => {
      const i = document.createElement('i');
      if (progress.solved[p.id]) i.className = 'done';
      if (puzzle && p.id === puzzle.id) i.className += ' cur';
      el.appendChild(i);
    });
  }

  function updateHeader() {
    const info = LEVELS.find(l => l.id === level);
    $('level-title').textContent = info ? info.name : '';
    $('streak').textContent = '🔥 ' + progress.streak;
    $('puzzle-stars').textContent = '⭐ ' + progress.stars;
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

  function startPuzzle(p) {
    clearTimers();
    puzzle = p;
    level = p.level;
    progress.lastLevel = level;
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
        (m.captured ? sounds.capture : sounds.move)();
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
    (mv.captured ? sounds.capture : sounds.move)();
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
      (m.captured ? sounds.capture : sounds.move)();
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
    if (!counted) { counted = true; progress.streak = 0; saveProgress(); }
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
    const wasUnlocked = LEVELS.map(l => isUnlocked(l.id));
    if (earned > prev) {
      progress.stars += earned - prev;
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
    const unlockedNow = LEVELS.filter((l, i) => isUnlocked(l.id) && !wasUnlocked[i]);
    if (unlockedNow.length) {
      sounds.levelUp();
      later(() => setBanner('Открыт новый уровень: ' + unlockedNow[0].name + ' 🎉', 'good', ''), 900);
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
      img.src = 'pieces/' + PIECE_CODE[playerColor][t] + '.svg';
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
        (m.captured ? sounds.capture : sounds.move)();
        ply++;
        renderBoard();
        later(step, 650);
      });
    };
    later(step, 400);
  });

  function nextPuzzle() {
    const list = byLevel[level] || [];
    const idx = list.findIndex(p => p.id === puzzle.id);
    // следующая нерешённая в этом уровне, иначе следующая по порядку
    for (let k = 1; k <= list.length; k++) {
      const p = list[(idx + k) % list.length];
      if (!progress.solved[p.id]) { startPuzzle(p); return; }
    }
    // уровень пройден полностью — следующий открытый уровень или экран уровней
    const next = LEVELS.find(l => l.id === level + 1);
    if (next && isUnlocked(next.id)) {
      const nl = byLevel[next.id] || [];
      const p = nl.find(x => !progress.solved[x.id]) || nl[0];
      if (p) { startPuzzle(p); return; }
    }
    const p = list[(idx + 1) % list.length];
    if (p && list.every(x => progress.solved[x.id]) && !next) { showLevels(); return; }
    startPuzzle(p);
  }
  $('btn-next').addEventListener('click', nextPuzzle);

  $('btn-back').addEventListener('click', showLevels);

  // ---------- Экран уровней ----------
  function renderLevels() {
    const box = $('levels');
    box.innerHTML = '';
    LEVELS.forEach(l => {
      const list = byLevel[l.id] || [];
      const done = levelSolvedCount(l.id);
      const unlocked = isUnlocked(l.id);
      const btn = document.createElement('button');
      btn.className = 'level-card' + (unlocked ? '' : ' locked');
      btn.dataset.level = l.id;
      const icon = l.piece ? '<img src="pieces/' + l.piece + '.svg" alt="">' : '<span class="emoji">' + (l.emoji || '⭐') + '</span>';
      btn.innerHTML =
        '<span class="lvl-icon">' + (unlocked ? icon : '<span class="emoji">🔒</span>') + '</span>' +
        '<span class="lvl-info"><span class="lvl-name">' + l.id + '. ' + l.name + '</span>' +
        '<div class="lvl-sub">' + (unlocked ? done + ' из ' + list.length : 'Реши задачки прошлого уровня') + '</div>' +
        '<div class="bar"><i style="width:' + (list.length ? Math.round(done / list.length * 100) : 0) + '%"></i></div></span>' +
        '<span class="lvl-stars">⭐ ' + levelStars(l.id) + '</span>';
      btn.addEventListener('click', () => {
        if (!unlocked) { sounds.wrong(); return; }
        const p = list.find(x => !progress.solved[x.id]) || list[0];
        if (!p) return;
        showPuzzleScreen();
        startPuzzle(p);
      });
      box.appendChild(btn);
    });
    $('total-stars').textContent = '⭐ ' + progress.stars;
    $('best-streak').textContent = '🔥 ' + progress.bestStreak;
    $('btn-sound').textContent = progress.sound ? '🔊' : '🔇';
  }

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

  $('btn-sound').addEventListener('click', () => {
    progress.sound = !progress.sound;
    saveProgress();
    renderLevels();
    if (progress.sound) sounds.hint();
  });
  $('btn-reset-progress').addEventListener('click', () => {
    if (confirm('Сбросить все звёзды и прогресс?')) {
      const sound = progress.sound;
      progress = defaultProgress();
      progress.sound = sound;
      saveProgress();
      renderLevels();
    }
  });

  // ---------- Старт ----------
  loadProgress();
  if (typeof Chess === 'undefined' || !PUZZLES.length) {
    $('levels').textContent = 'Ошибка загрузки';
  } else {
    renderLevels();
  }

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  // для автотестов
  window.__app = {
    state: () => ({ phase, ply, level, mistakes, hintStage, usedHint, sawSolution, playerColor, flipped, id: puzzle && puzzle.id, fen: game && game.fen(), expected: puzzle && puzzle.moves[ply] }),
    progress: () => progress
  };
})();
