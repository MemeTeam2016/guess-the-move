import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { createCombo } from './combo.js';
import { isMuted, setMuted, play, playMove, unlockOnFirstGesture } from './sound.js';
import { loadGames, filterGames, playerOptions, openingOptions, sideOf, pickGame } from './games.js';

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

// ---------- settings ----------
const KEY = 'guessTheMove.settings';
const RECENT_KEY = 'guessTheMove.recent';
let settings = { player: '', opening: '', side: 'white', skip: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* defaults */ }
const saveSettings = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* not important */ } };
let recent = [];
try { recent = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch (e) { recent = []; }
if (!Array.isArray(recent)) recent = [];

let games = [];
let playerCombo, openingCombo;

// ---------- home ----------
function sideChoices() {
  const list = [];
  if (settings.player) list.push({ v: 'player', label: `${shortName(settings.player)}'s moves` });
  list.push({ v: 'white', label: 'White' }, { v: 'black', label: 'Black' }, { v: 'both', label: 'Both' });
  return list;
}
const shortName = (n) => n.split(',')[0];

function renderSide() {
  const choices = sideChoices();
  if (!choices.some((c) => c.v === settings.side)) settings.side = choices[0].v;
  const seg = $('side');
  seg.textContent = '';
  for (const c of choices) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = c.label;
    b.className = c.v === settings.side ? 'on' : '';
    b.setAttribute('aria-pressed', String(c.v === settings.side));
    b.addEventListener('click', () => { settings.side = c.v; saveSettings(); renderSide(); });
    seg.append(b);
  }
}

function pool() { return filterGames(games, settings.player, settings.opening); }

function renderHome() {
  const n = pool().length;
  $('match-count').textContent = n ? `${plural(n, 'game')} to play` : 'No games match: change a filter';
  $('btn-play').disabled = n === 0;
  playerCombo.refresh();
  openingCombo.refresh();
  renderSide();
}

function setupHome() {
  const players = new Set(games.flatMap((g) => [g.w, g.b]));
  $('home-count').textContent = `${plural(games.length, 'game')} by ${plural(players.size, 'player')} from every World Championship and Candidates`;
  // forget a saved filter that no longer exists
  if (settings.player && !players.has(settings.player)) settings.player = '';
  if (settings.opening && !games.some((g) => g.okeys.includes(settings.opening))) settings.opening = '';

  playerCombo = createCombo($('combo-player'), {
    labelledBy: 'lbl-player',
    getOptions: () => playerOptions(games, settings.opening, settings.player),
    onChange: (v) => {
      settings.player = v;
      if (v && settings.side !== 'both') settings.side = 'player'; // picking a player: guess their moves
      saveSettings();
      renderHome();
    },
  });
  playerCombo.set(settings.player);
  openingCombo = createCombo($('combo-opening'), {
    labelledBy: 'lbl-opening',
    getOptions: () => openingOptions(games, settings.player, settings.opening),
    onChange: (v) => { settings.opening = v; saveSettings(); renderHome(); },
  });
  openingCombo.set(settings.opening);

  $('skip-opening').checked = !!settings.skip;
  $('skip-opening').addEventListener('change', () => { settings.skip = $('skip-opening').checked; saveSettings(); });
  $('btn-play').addEventListener('click', () => show('play'));
  renderHome();
}

// ---------- play ----------
let cg = null;
let G = null; // { game, moves: [{san, from, to}], fens: [fen after i plies], userColor: 'white'|'black'|'both', start }
let ply = 0; // moves played so far
let view = null; // ply being reviewed after the game, or null
let results = []; // per ply: 'ok' first try, 'late' after a miss or hint, 'shown', 'book', 'auto'
let tries = 0, hintLevel = 0, busy = false, done = false;
let timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

function ensureBoard() {
  if (cg) return;
  cg = Chessground($('board'), {
    coordinates: true,
    animation: { enabled: true, duration: 200 },
    highlight: { lastMove: true, check: true },
    premovable: { enabled: false },
    draggable: { showGhost: true },
    movable: { free: false, showDests: true, events: { after: onUserMove } },
    drawable: { enabled: true },
  });
}

const turnAt = (i) => (i % 2 === 0 ? 'white' : 'black');
const isUserPly = (i) => G.userColor === 'both' || turnAt(i) === G.userColor;

function dests(chess) {
  const map = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!map.has(m.from)) map.set(m.from, []);
    map.get(m.from).push(m.to);
  }
  return map;
}

function sync() {
  const at = view ?? ply;
  const chess = new Chess(G.fens[at]);
  const userTurn = view === null && !done && !busy && at < G.moves.length && isUserPly(at);
  const last = at > 0 ? [G.moves[at - 1].from, G.moves[at - 1].to] : undefined;
  cg.set({
    fen: G.fens[at],
    orientation: G.userColor === 'black' ? 'black' : 'white',
    turnColor: turnAt(at),
    check: chess.inCheck(),
    lastMove: last,
    movable: { color: userTurn ? turnAt(at) : undefined, dests: userTurn ? dests(chess) : new Map() },
  });
}

function newGame() {
  clearTimers();
  ensureBoard();
  const game = pickGame(pool(), recent);
  if (!game) { show('home'); return; }
  recent = [game.id, ...recent.filter((id) => id !== game.id)].slice(0, 200);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); } catch (e) { /* not important */ }

  const chess = new Chess();
  const moves = [];
  const fens = [chess.fen()];
  for (const san of game.m.split(' ')) {
    const m = chess.move(san);
    moves.push({ san: m.san, from: m.from, to: m.to });
    fens.push(chess.fen());
  }
  const side = settings.side === 'player' ? sideOf(game, settings.player) : settings.side;
  const start = settings.skip ? game.bk : 0;
  G = { game, moves, fens, userColor: side, start };
  ply = start;
  view = null;
  results = moves.map((_, i) => (i < start ? 'book' : null));
  tries = 0; hintLevel = 0; busy = false; done = false;

  $('complete').hidden = true;
  $('lichess-link').hidden = true;
  hideX();
  cg.setAutoShapes([]);
  renderHeader();
  sync();
  cg.redrawAll();
  feedback = start > 0
    ? { text: `Skipped the opening: ${plural(Math.ceil(start / 2), 'move')} of known theory.`, cls: 'note' }
    : { text: '', cls: '' };
  advance();
}

function renderHeader() {
  const g = G.game;
  const elo = (e) => (e ? ` (${e})` : '');
  $('game-players').textContent = `${g.w}${elo(g.we)} – ${g.b}${elo(g.be)}`;
  $('game-event').textContent = [g.e, g.r && `round ${g.r}`, g.e.includes(String(g.y)) ? '' : g.y].filter(Boolean).join(' · ');
  const chip = $('play-side');
  if (G.userColor === 'both') { chip.textContent = 'You guess both sides'; chip.dataset.color = ''; }
  else {
    const who = G.userColor === 'white' ? g.w : g.b;
    chip.textContent = `You guess ${G.userColor === 'white' ? 'White' : 'Black'}: ${shortName(who)}`;
    chip.dataset.color = G.userColor;
  }
}

// feedback on the last guess (kept until the next one), and what happens now
let feedback = { text: '', cls: '' };
function say(text, cls = '') { feedback = { text, cls }; renderPanel(); }

function prompt() {
  if (done) return 'Game over';
  if (ply >= G.moves.length) return '';
  if (!isUserPly(ply)) return `${whoMoved(ply)} is thinking…`;
  const side = turnAt(ply) === 'white' ? 'White' : 'Black';
  return `${side} to move: what did ${whoMoved(ply)} play?`;
}

// The full opening name gives away moves ("Najdorf" says ...a6 is coming), so it is shown
// once the game has left the book, or straight away if you picked the opening yourself.
function renderOpening() {
  const g = G.game;
  const name = [g.eco, g.opening].filter(Boolean).join(' ');
  const reveal = done || ply >= Math.max(g.bk, 1) || settings.opening;
  const el = $('game-opening');
  el.textContent = reveal ? name : 'Opening name shown once the game leaves book';
  el.classList.toggle('hidden-name', !reveal);
}

function renderPanel() {
  if (!G) return;
  renderOpening();
  $('btn-hint').hidden = done;
  $('btn-show').hidden = done;
  $('play-status').textContent = prompt();
  const fb = $('play-feedback');
  fb.textContent = feedback.text;
  fb.className = 'feedback ' + feedback.cls;
  const guessed = results.filter((r) => r === 'ok' || r === 'late' || r === 'shown').length;
  const ok = results.filter((r) => r === 'ok').length;
  $('play-score').innerHTML = guessed
    ? `First try: <b>${ok}</b> of ${guessed} <span class="muted">· ${Math.round((100 * ok) / guessed)}%</span>`
    : '<span class="muted">First try: —</span>';
  const total = G.moves.length - G.start;
  $('play-progress-bar').style.width = `${total ? (100 * (ply - G.start)) / total : 100}%`;
  renderMoves();
}

function renderMoves() {
  const box = $('play-moves');
  box.textContent = '';
  const upto = done ? G.moves.length : ply;
  for (let i = 0; i < upto; i++) {
    if (i % 2 === 0) {
      const n = document.createElement('span');
      n.className = 'num';
      n.textContent = `${i / 2 + 1}.`;
      box.append(n, ' ');
    }
    const s = document.createElement('span');
    s.className = 'mv ' + (results[i] || '');
    s.textContent = G.moves[i].san;
    if ((view ?? ply) === i + 1) s.classList.add('cur');
    if (done) s.addEventListener('click', () => goTo(i + 1));
    box.append(s, ' ');
  }
  if (!upto) box.textContent = '—';
  $('position-link').href = positionUrl();
  const cur = box.querySelector('.cur');
  if (cur) cur.scrollIntoView({ block: 'nearest' });
  else box.scrollTop = box.scrollHeight;
}

function advance() {
  renderPanel();
  if (ply >= G.moves.length) { finish(); return; }
  tries = 0; hintLevel = 0;
  cg.setAutoShapes([]);
  if (isUserPly(ply)) { sync(); return; }
  busy = true;
  sync();
  later(() => {
    const m = G.moves[ply];
    results[ply] = 'auto';
    ply++;
    busy = false;
    sync();
    playMove(m.san);
    advance();
  }, 550);
}

function onUserMove(orig, dest) {
  if (!G || busy || done || view !== null || ply >= G.moves.length) return;
  const exp = G.moves[ply];
  // castling: chessground may report king-to-rook
  const rookSq = exp.san.startsWith('O-O') ? (exp.san.startsWith('O-O-O') ? 'a' : 'h') + exp.from[1] : null;
  if (exp.from === orig && (exp.to === dest || dest === rookSq)) {
    results[ply] = tries === 0 && hintLevel === 0 ? 'ok' : 'late';
    const who = whoMoved(ply);
    ply++;
    playMove(exp.san);
    sync();
    say(results[ply - 1] === 'ok' ? `✓ ${exp.san} is right!` : `✓ ${exp.san}: that's what ${who} played.`, 'good');
    advance();
    return;
  }
  tries++;
  busy = true;
  play('wrong');
  showX(dest);
  say(`✗ ${whoMoved(ply)} played something else. Try again, or press S to see it.`, 'bad');
  later(() => { busy = false; hideX(); sync(); }, 650);
}

const whoMoved = (i) => shortName(turnAt(i) === 'white' ? G.game.w : G.game.b);

function hint() {
  if (!G || done || view !== null || busy || ply >= G.moves.length || !isUserPly(ply)) return;
  const m = G.moves[ply];
  hintLevel = Math.min(2, hintLevel + 1);
  cg.setAutoShapes(hintLevel === 1 ? [{ orig: m.from, brush: 'green' }] : [{ orig: m.from, dest: m.to, brush: 'green' }]);
  say(hintLevel === 1 ? 'Hint: the circled piece moves.' : `Hint: ${m.san}.`, 'hint');
}

function showMove() {
  if (!G || done || view !== null || busy || ply >= G.moves.length || !isUserPly(ply)) return;
  const m = G.moves[ply];
  results[ply] = 'shown';
  ply++;
  playMove(m.san);
  sync();
  cg.setAutoShapes([{ orig: m.from, dest: m.to, brush: 'red' }]);
  say(`${whoMoved(ply - 1)} played ${m.san}.`, 'bad');
  busy = true;
  later(() => { busy = false; advance(); }, 600);
}

function finish() {
  done = true;
  busy = false;
  view = null;
  cg.setAutoShapes([]);
  sync();
  const g = G.game;
  const res = g.res === '1-0' ? `${shortName(g.w)} won` : g.res === '0-1' ? `${shortName(g.b)} won` : 'Draw';
  $('complete-result').textContent = `${res} (${g.res.replace('1/2-1/2', '½–½')})`;
  const guessed = results.filter((r) => r === 'ok' || r === 'late' || r === 'shown').length;
  const ok = results.filter((r) => r === 'ok').length;
  $('complete-score').textContent = guessed ? `${ok} of ${guessed} moves on the first try (${Math.round((100 * ok) / guessed)}%)` : '';
  const late = results.filter((r) => r === 'late').length;
  const shown = results.filter((r) => r === 'shown').length;
  $('complete-sub').textContent = [late && `${late} after a miss or hint`, shown && `${shown} shown`].filter(Boolean).join(' · ');
  $('complete').hidden = false;
  $('lichess-link').hidden = false;
  $('lichess-link').href = lichessUrl();
  say('Click a move or use ← → to review the game.', '');
  setTimeout(() => $('btn-next').focus(), 50);
}

function lichessUrl() {
  const parts = [];
  G.moves.forEach((m, i) => parts.push(i % 2 === 0 ? `${i / 2 + 1}. ${m.san}` : m.san));
  const color = G.userColor === 'black' ? '?color=black' : '';
  return `https://lichess.org/analysis/pgn/${encodeURIComponent(parts.join(' '))}${color}`;
}

// Just the position on the board, with no game moves, so Lichess can't show what comes next.
function positionUrl() {
  const fen = G.fens[view ?? ply].replace(/ /g, '_');
  const color = G.userColor === 'black' ? '?color=black' : '';
  return `https://lichess.org/analysis/standard/${fen}${color}`;
}

function goTo(i) {
  if (!done) return;
  $('complete').hidden = true;
  view = Math.max(0, Math.min(G.moves.length, i));
  sync();
  if (view > 0) playMove(G.moves[view - 1].san);
  renderMoves();
}

// ---------- wrong-move X ----------
function showX(sq) {
  const x = $('wrong-x');
  const f = sq.charCodeAt(0) - 97;
  const r = parseInt(sq[1], 10) - 1;
  const white = G.userColor !== 'black';
  x.style.left = (white ? f : 7 - f) * 12.5 + '%';
  x.style.top = (white ? 7 - r : r) * 12.5 + '%';
  x.hidden = false;
  x.classList.remove('flash');
  void x.offsetWidth;
  x.classList.add('flash');
  const board = $('board-shell');
  board.classList.remove('shake');
  void board.offsetWidth;
  board.classList.add('shake');
}
function hideX() { $('wrong-x').hidden = true; }

// ---------- views ----------
function show(v) {
  clearTimers();
  for (const name of ['home', 'play']) $(`view-${name}`).hidden = name !== v;
  document.body.dataset.view = v;
  const mute = $('sound-toggle');
  const bar = v === 'play' && document.querySelector('#view-play .bar-right');
  mute.hidden = !bar;
  if (bar && mute.parentElement !== bar) bar.append(mute);
  if (v === 'home') renderHome();
  if (v === 'play') newGame();
}

function setupSound() {
  unlockOnFirstGesture();
  const btn = $('sound-toggle');
  const paint = () => {
    const m = isMuted();
    btn.setAttribute('aria-pressed', String(m));
    btn.title = m ? 'Sound is off: click to turn move sounds on' : 'Mute move sounds';
    btn.setAttribute('aria-label', m ? 'Turn move sounds on' : 'Mute move sounds');
  };
  paint();
  btn.addEventListener('click', () => { setMuted(!isMuted()); paint(); play('move'); });
}

function setupKeys() {
  document.addEventListener('keydown', (e) => {
    if (document.body.dataset.view !== 'play' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    const k = e.key;
    if (k === 'h' || k === 'H') hint();
    else if (k === 's' || k === 'S') showMove();
    else if (k === 'n' || k === 'N') newGame();
    else if (k === 'Enter' && done && !$('complete').hidden) { e.preventDefault(); newGame(); }
    else if (done && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); goTo((view ?? G.moves.length) + (k === 'ArrowLeft' ? -1 : 1)); }
    else if (done && (k === 'ArrowUp' || k === 'Home')) { e.preventDefault(); goTo(0); }
    else if (done && (k === 'ArrowDown' || k === 'End')) { e.preventDefault(); goTo(G.moves.length); }
    else if (k === 'Backspace') { e.preventDefault(); show('home'); }
  });
}

window.addEventListener('DOMContentLoaded', () => {
  setupSound();
  setupKeys();
  try {
    games = loadGames(window.GTM_DATA);
  } catch (e) {
    $('home-count').textContent = 'Could not load the games (data/games.js).';
    return;
  }
  setupHome();
  document.querySelectorAll('[data-home]').forEach((b) => b.addEventListener('click', () => show('home')));
  $('btn-next').addEventListener('click', newGame);
  $('btn-skip').addEventListener('click', newGame);
  $('btn-review').addEventListener('click', () => goTo(G.moves.length));
  $('btn-hint').addEventListener('click', hint);
  $('btn-show').addEventListener('click', showMove);
});

