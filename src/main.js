import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { createCombo, scrollWithin } from './combo.js';
import { isMuted, setMuted, play, playMove, unlockOnFirstGesture } from './sound.js';
import { loadGames, filterGames, playerOptions, openingOptions, openingKeys, sideOf, pickGame } from './games.js';
import { buildBookIndex, readGame, gameKey } from './importer.js';
import { splitGames } from './pgn.js';

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

// ---------- settings ----------
const KEY = 'guessTheMove.settings';
const RECENT_KEY = 'guessTheMove.recent';
let settings = { source: 'wc', player: '', opening: '', side: 'white', skip: false, timer: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* defaults */ }
const saveSettings = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* not important */ } };
let recent = [];
try { recent = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch (e) { recent = []; }
if (!Array.isArray(recent)) recent = [];

let collection = []; // the championship games
let mine = []; // games you imported (kept in this browser)
let games = []; // whichever of the two is chosen
let playerCombo, openingCombo;

// ---------- your own games ----------
const MINE_KEY = 'guessTheMove.myGames';
function loadMine() {
  try {
    const list = JSON.parse(localStorage.getItem(MINE_KEY) || '[]');
    if (Array.isArray(list)) mine = list.filter((g) => g && g.id && g.m).map((g) => ({ ...g, okeys: openingKeys(g.opening) }));
  } catch (e) { mine = []; }
}
function saveMine(list) {
  localStorage.setItem(MINE_KEY, JSON.stringify(list.map(({ okeys, ...g }) => g))); // throws when storage is full
}

// The opening tables are only needed for importing, so they load the first time you import.
let bookIndex = null;
function loadBookIndex() {
  if (bookIndex) return Promise.resolve(bookIndex);
  return new Promise((resolve, reject) => {
    const done = () => { bookIndex = buildBookIndex(window.GTM_OPENINGS); resolve(bookIndex); };
    if (window.GTM_OPENINGS) { done(); return; }
    const el = document.createElement('script');
    el.src = 'data/openings.js?v=' + OPENINGS_VERSION;
    el.onload = done;
    el.onerror = () => { el.remove(); reject(new Error('Could not load data/openings.js')); };
    document.head.append(el);
  });
}

async function addPgn(text) {
  const status = $('import-status');
  if (!text.trim()) { status.textContent = 'Paste a game in PGN first, or choose a PGN file.'; return; }
  status.textContent = 'Reading games…';
  $('btn-import').disabled = true;
  try {
    await new Promise((r) => setTimeout(r, 30)); // let the message paint before the work
    const index = await loadBookIndex();
    // a big file takes a while (chess.js checks every move), so read it in slices and say how far it got
    const parts = splitGames(text);
    const found = [];
    const skipped = { setup: 0, illegal: 0, empty: 0 };
    for (let i = 0; i < parts.length; i++) {
      const g = readGame(parts[i].headers, parts[i].movetext, index);
      if (typeof g === 'string') skipped[g]++;
      else found.push(g);
      if (i % 50 === 49) {
        status.textContent = `Reading games… ${(i + 1).toLocaleString()} of ${parts.length.toLocaleString()}`;
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    const have = new Set(mine.map(gameKey));
    let next = mine.reduce((n, g) => Math.max(n, parseInt(g.id.slice(1), 10) + 1 || 0), 0);
    const added = [];
    let dupes = 0;
    for (const g of found) {
      const k = gameKey(g);
      if (have.has(k)) { dupes++; continue; }
      have.add(k);
      added.push({ ...g, id: `m${next++}`, okeys: openingKeys(g.opening) });
    }
    try { saveMine([...mine, ...added]); } catch (e) {
      status.textContent = 'Not enough browser storage for these games: try fewer at a time.';
      return;
    }
    mine = [...mine, ...added];
    const notes = [
      dupes && `${plural(dupes, 'game')} already added`,
      skipped.illegal && `${plural(skipped.illegal, 'game')} with an illegal move`,
      skipped.setup && `${plural(skipped.setup, 'game')} from a set-up position`,
      skipped.empty && `${plural(skipped.empty, 'game')} without moves`,
    ].filter(Boolean);
    status.textContent = (added.length ? `Added ${plural(added.length, 'game')}.` : found.length ? 'No new games.' : 'No games found in that PGN.')
      + (notes.length ? ` Skipped ${notes.join(', ')}.` : '');
    if (added.length) $('pgn-text').value = '';
    applySource();
  } catch (e) {
    status.textContent = e.message;
  } finally {
    $('btn-import').disabled = false;
  }
}

function clearMine() {
  if (!mine.length || !confirm(`Remove all ${plural(mine.length, 'game')} you imported from this browser?`)) return;
  try { localStorage.removeItem(MINE_KEY); } catch (e) { /* nothing stored */ }
  mine = [];
  $('import-status').textContent = 'Removed your games.';
  applySource();
}

// Switch the game list between the championships and your games, dropping filters that don't apply.
function applySource() {
  games = settings.source === 'mine' ? mine : collection;
  const players = new Set(games.flatMap((g) => [g.w, g.b]));
  if (settings.player && !players.has(settings.player)) settings.player = '';
  if (settings.opening && !games.some((g) => g.okeys.includes(settings.opening))) settings.opening = '';
  saveSettings();
  for (const b of $('source').querySelectorAll('button')) {
    const on = b.dataset.source === settings.source;
    b.className = on ? 'on' : '';
    b.setAttribute('aria-pressed', String(on));
  }
  $('source-mine').textContent = mine.length ? `My games (${mine.length.toLocaleString()})` : 'My games';
  $('import-box').hidden = settings.source !== 'mine';
  $('btn-clear-mine').hidden = !mine.length;
  $('home-count').textContent = settings.source === 'mine'
    ? (mine.length ? `${plural(mine.length, 'game')} you imported, by ${plural(players.size, 'player')}` : 'Paste a PGN or choose a file to add your own games')
    : `${plural(collection.length, 'game')} by ${plural(players.size, 'player')} from every World Championship and Candidates`;
  playerCombo.set(settings.player);
  openingCombo.set(settings.opening);
  renderHome();
}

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
  $('match-count').textContent = n ? `${plural(n, 'game')} to play`
    : games.length ? 'No games match: change a filter' : 'No games yet: add some above';
  $('btn-play').disabled = n === 0;
  playerCombo.refresh();
  openingCombo.refresh();
  renderSide();
}

function setupHome() {
  if (settings.source !== 'mine') settings.source = 'wc';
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
  openingCombo = createCombo($('combo-opening'), {
    labelledBy: 'lbl-opening',
    getOptions: () => openingOptions(games, settings.player, settings.opening),
    onChange: (v) => { settings.opening = v; saveSettings(); renderHome(); },
  });

  for (const b of $('source').querySelectorAll('button')) {
    b.addEventListener('click', () => { settings.source = b.dataset.source; applySource(); });
  }
  $('btn-import').addEventListener('click', () => addPgn($('pgn-text').value));
  $('btn-file').addEventListener('click', () => $('pgn-file').click());
  $('pgn-file').addEventListener('change', async () => {
    const files = [...$('pgn-file').files];
    $('pgn-file').value = '';
    if (files.length) addPgn((await Promise.all(files.map((f) => f.text()))).join('\n\n'));
  });
  $('btn-clear-mine').addEventListener('click', clearMine);

  $('skip-opening').checked = !!settings.skip;
  $('skip-opening').addEventListener('change', () => { settings.skip = $('skip-opening').checked; saveSettings(); });
  $('move-timer-on').checked = !!settings.timer;
  $('move-timer-on').addEventListener('change', () => { settings.timer = $('move-timer-on').checked; saveSettings(); });
  $('btn-play').addEventListener('click', () => show('play'));
  applySource();
}

// ---------- play ----------
let cg = null;
let G = null; // { game, moves: [{san, from, to}], fens: [fen after i plies], userColor: 'white'|'black'|'both', start }
let ply = 0; // moves played so far
let view = null; // ply being reviewed after the game, or null
let results = []; // per ply: 'ok' first try, 'late' after a miss or hint, 'shown', 'book', 'auto'
let tries = 0, hintLevel = 0, busy = false, done = false;
let times = []; // per ply: ms you spent on it (move timer)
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
  stopClock();
  times = [];
  $('move-timer').hidden = !settings.timer;
  $('move-timer').textContent = '0:00';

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
    if (times[i] != null) s.title = `${clock(times[i])} on this move`;
    if ((view ?? ply) === i + 1) s.classList.add('cur');
    if (done) s.addEventListener('click', () => goTo(i + 1));
    box.append(s, ' ');
  }
  if (!upto) box.textContent = '—';
  $('position-link').href = positionUrl();
  const cur = box.querySelector('.cur');
  if (cur) scrollWithin(box, cur);
  else box.scrollTop = box.scrollHeight;
}

function advance() {
  renderPanel();
  if (ply >= G.moves.length) { finish(); return; }
  tries = 0; hintLevel = 0;
  cg.setAutoShapes([]);
  if (isUserPly(ply)) { sync(); startClock(); return; }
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
    const took = stopClock();
    const who = whoMoved(ply);
    ply++;
    playMove(exp.san);
    sync();
    say((results[ply - 1] === 'ok' ? `✓ ${exp.san} is right!` : `✓ ${exp.san}: that's what ${who} played.`) + took, 'good');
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

// ---------- move timer ----------
// Counts up from when it becomes your move until you find it (or press Show move).
let clockStart = null, clockTick = null;
const clock = (ms) => {
  const s = Math.floor(ms / 1000);
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
function startClock() {
  if (!settings.timer || clockStart !== null) return;
  clockStart = performance.now();
  const el = $('move-timer');
  el.classList.remove('stopped');
  const paint = () => { el.textContent = clock(performance.now() - clockStart); };
  paint();
  clockTick = setInterval(paint, 250);
}
/** Stops the clock and records the time for this ply; returns " · 0:12" for the feedback line. */
function stopClock() {
  clearInterval(clockTick);
  clockTick = null;
  if (clockStart === null) return '';
  const ms = performance.now() - clockStart;
  clockStart = null;
  times[ply] = ms;
  const el = $('move-timer');
  el.textContent = clock(ms);
  el.classList.add('stopped');
  return ` (${clock(ms)})`;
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
  const took = stopClock();
  ply++;
  playMove(m.san);
  sync();
  cg.setAutoShapes([{ orig: m.from, dest: m.to, brush: 'red' }]);
  say(`${whoMoved(ply - 1)} played ${m.san}${took}.`, 'bad');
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
  const res = g.res === '1-0' ? `${shortName(g.w)} won` : g.res === '0-1' ? `${shortName(g.b)} won` : g.res === '1/2-1/2' ? 'Draw' : 'No result';
  $('complete-result').textContent = g.res === '*' ? res : `${res} (${g.res.replace('1/2-1/2', '½–½')})`;
  const guessed = results.filter((r) => r === 'ok' || r === 'late' || r === 'shown').length;
  const ok = results.filter((r) => r === 'ok').length;
  $('complete-score').textContent = guessed ? `${ok} of ${guessed} moves on the first try (${Math.round((100 * ok) / guessed)}%)` : '';
  const late = results.filter((r) => r === 'late').length;
  const shown = results.filter((r) => r === 'shown').length;
  const timed = times.filter((t) => t != null);
  const total = timed.reduce((a, b) => a + b, 0);
  $('complete-sub').textContent = [
    late && `${late} after a miss or hint`,
    shown && `${shown} shown`,
    timed.length && `${clock(total)} in all, ${clock(total / timed.length)} a move`,
  ].filter(Boolean).join(' · ');
  $('complete').hidden = false;
  $('lichess-link').hidden = false;
  $('lichess-link').href = lichessUrl();
  say('Click a move or use ← → to review the game.', '');
  setTimeout(() => $('btn-next').focus({ preventScroll: true }), 50);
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
  stopClock();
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
    collection = loadGames(window.GTM_DATA);
  } catch (e) {
    $('home-count').textContent = 'Could not load the games (data/games.js).';
    return;
  }
  loadMine();
  setupHome();
  document.querySelectorAll('[data-home]').forEach((b) => b.addEventListener('click', () => show('home')));
  $('btn-next').addEventListener('click', newGame);
  $('btn-skip').addEventListener('click', newGame);
  $('btn-review').addEventListener('click', () => goTo(G.moves.length));
  $('btn-hint').addEventListener('click', hint);
  $('btn-show').addEventListener('click', showMove);
});

