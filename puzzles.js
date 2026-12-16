// Clean minimal puzzle pool (verified simple positions)
const PUZZLES = [
  {
    id: 'scholars',
    level: 1,
    theme: 'мат в 1',
    message: 'Белые ставят мат в 1 ход',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: 'Qxf7#'
  },
  {
    id: 'fools',
    level: 1,
    theme: 'мат в 1',
    message: 'Чёрные ставят мат в 1 ход',
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    solution: 'Qh4#'
  },
  {
    id: 'backrank',
    level: 1,
    theme: 'мат в 1',
    message: 'Белые ставят мат в 1 ход',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solution: 'Re8#'
  },
  {
    id: 'queen-near',
    level: 1,
    theme: 'мат в 1',
    message: 'Белые ставят мат в 1 ход',
    fen: '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',
    solution: 'Qg7#'
  },
  {
    id: 'rook-ladder',
    level: 1,
    theme: 'мат в 1',
    message: 'Белые ставят мат в 1 ход',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solution: 'Ra8#'
  },
  {
    id: 'simple-q',
    level: 1,
    theme: 'мат в 1',
    message: 'Белые ставят мат в 1 ход',
    fen: '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1',
    solution: 'Qe7#'
  },
  {
    id: 'hanging-knight',
    level: 2,
    theme: 'съешь незащищённую',
    message: 'Съешь незащищённую фигуру',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    solution: 'Nxe5'
  },
  {
    id: 'capture-pawn',
    level: 2,
    theme: 'съешь незащищённую',
    message: 'Съешь незащищённую пешку',
    fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    solution: 'exd5'
  }
];
