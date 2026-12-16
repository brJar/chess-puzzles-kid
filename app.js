// Chess puzzles app with pool + local session
const boardEl = document.getElementById('board');
const messageEl = document.getElementById('message');
const starsEl = document.getElementById('stars');
const characterEl = document.getElementById('character');

let stars = 0;
let selected = null;
let game = new Chess();
let currentIndex = 0;
let errors = 0;
let usedHint = false;
let session = { stars: 0, solved: [], current: 0 };

const PIECES = {
  'K': 'wK', 'Q': 'wQ', 'R': 'wR', 'B': 'wB', 'N': 'wN', 'P': 'wP',
  'k': 'bK', 'q': 'bQ', 'r': 'bR', 'b': 'bB', 'n': 'bN', 'p': 'bP'
};

function loadSession() {
  try {
    const saved = localStorage.getItem('chessPuzzlesSession');
    if (saved) session = JSON.parse(saved);
  } catch (e) {}
  stars = session.stars || 0;
  currentIndex = session.current || 0;
  starsEl.textContent = `⭐ ${stars}`;
}

function saveSession() {
  session.stars = stars;
  session.current = currentIndex;
  localStorage.setItem('chessPuzzlesSession', JSON.stringify(session));
}

function initBoard() {
  if (typeof Chess === 'undefined') {
    messageEl.textContent = 'Ошибка загрузки chess.js';
    console.error('Chess not defined');
    return;
  }
  boardEl.innerHTML = '';
  for (let rank = 8; rank >= 1; rank--) {
    for (let file = 0; file < 8; file++) {
      const square = document.createElement('div');
      const fileChar = String.fromCharCode(97 + file);
      const coord = fileChar + rank;
      square.className = `square ${(file + rank) % 2 === 0 ? 'dark' : 'light'}`;
      square.dataset.coord = coord;
      square.addEventListener('click', () => onSquareClick(coord));
      boardEl.appendChild(square);
    }
  }
  loadSession();
  loadPuzzle(currentIndex);
}

function loadPuzzle(index) {
  if (index >= PUZZLES.length) index = 0;
  currentIndex = index;
  const puzzle = PUZZLES[index];
  game = new Chess(puzzle.fen);
  errors = 0;
  usedHint = false;
  selected = null;
  clearHighlights();
  renderBoard();
  messageEl.textContent = puzzle.message;
  saveSession();
}

function renderBoard() {
  document.querySelectorAll('.square').forEach(sq => {
    const coord = sq.dataset.coord;
    const piece = game.get(coord);
    if (piece) {
      const code = piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
      const imgName = PIECES[code];
      sq.innerHTML = `<div class="piece" style="background-image: url('pieces/${imgName}.svg')"></div>`;
    } else {
      sq.innerHTML = '';
    }
  });
}

function onSquareClick(coord) {
  const moves = game.moves({ square: coord, verbose: true });
  const piece = game.get(coord);
  const side = game.turn();

  if (selected) {
    const move = game.move({ from: selected, to: coord, promotion: 'q' });
    if (move) {
      selected = null;
      clearHighlights();
      renderBoard();
      document.querySelector(`[data-coord="${coord}"]`).classList.add('last');
      checkResult(move);
    } else {
      const el = document.querySelector(`[data-coord="${selected}"] .piece`);
      if (el) {
        el.classList.add('bounce');
        setTimeout(() => el.classList.remove('bounce'), 400);
      }
      errors++;
      selected = null;
      clearHighlights();
    }
  } else if (piece && piece.color === side && moves.length > 0) {
    selected = coord;
    highlightSquare(coord);
    moves.forEach(m => {
      const el = document.querySelector(`[data-coord="${m.to}"]`);
      if (el) {
        el.classList.add('possible');
        if (m.captured) el.classList.add('capture');
      }
    });
  }
}

function highlightSquare(coord) {
  clearHighlights();
  const el = document.querySelector(`[data-coord="${coord}"]`);
  if (el) el.classList.add('selected');
}

function clearHighlights() {
  document.querySelectorAll('.square').forEach(s => {
    s.classList.remove('selected', 'possible', 'last', 'capture');
  });
}

function checkResult(move) {
  const puzzle = PUZZLES[currentIndex];
  if (game.in_checkmate() || move.san === puzzle.solution) {
    // Success
    let earned = 3;
    if (errors > 0) earned = 2;
    if (usedHint) earned = 1;
    stars += earned;
    starsEl.textContent = `⭐ ${stars}`;
    if (!session.solved.includes(puzzle.id)) session.solved.push(puzzle.id);
    characterEl.style.transform = 'scale(1.3) rotate(10deg)';
    messageEl.textContent = `Молодец! +${earned} ⭐`;
    setTimeout(() => {
      characterEl.style.transform = '';
      nextPuzzle();
    }, 1200);
    saveSession();
  } else if (game.in_check()) {
    messageEl.textContent = 'Шах! Продолжай...';
  } else {
    messageEl.textContent = 'Попробуй ещё раз';
    // undo wrong move for puzzles that are not multi-move
    game.undo();
    renderBoard();
    errors++;
  }
}

function nextPuzzle() {
  currentIndex = (currentIndex + 1) % PUZZLES.length;
  loadPuzzle(currentIndex);
}

document.getElementById('reset').addEventListener('click', () => {
  loadPuzzle(currentIndex);
});

document.getElementById('hint').addEventListener('click', () => {
  usedHint = true;
  const puzzle = PUZZLES[currentIndex];
  messageEl.textContent = `Подсказка: ${puzzle.solution}`;
  // try to highlight
  const moves = game.moves({ verbose: true });
  const hintMove = moves.find(m => m.san === puzzle.solution || m.san.replace('#','') === puzzle.solution.replace('#',''));
  if (hintMove) {
    clearHighlights();
    document.querySelector(`[data-coord="${hintMove.from}"]`)?.classList.add('selected');
    document.querySelector(`[data-coord="${hintMove.to}"]`)?.classList.add('possible');
  }
});

// Add next button behavior via reset for now
initBoard();
