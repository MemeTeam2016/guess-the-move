// Builds data/games.js from the PGNs in tools/raw/ (World Championships and Candidates).
//
//   node tools/build_data.mjs [path/to/classical.tsv]
//
// For every game it keeps the main line, the players (names cleaned up so one player has
// one name), the event, the opening name and the "book" depth: the ply where the opening
// ends, used by "Skip the opening".
//
// Opening names come from the Lichess opening tables (tools/openings/*.tsv, CC0), matched by
// position so transpositions count. Book depth is the last position of the game's opening
// phase that is either a named opening position or was reached in at least BOOK_MIN other
// strong games: the other games in this collection plus, if given, a large database of
// classical master games (one game per line, SAN moves in the last tab-separated column).
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { splitGames, mainLine } from './pgnread.mjs';
import { EVENTS } from './events.mjs';
import { canonicalName, resolveName } from './names.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const MIN_PLIES = 41; // "longer than 20 moves": at least move 21 was played
const BOOK_MIN = 5; // a position counts as theory once this many other games reached it
const SCAN_PLIES = 60; // book can't run deeper than move 30
const GAP = 6; // stop looking for book after this many plies in a row out of book
const LEAVE = 16; // always leave at least 8 moves to guess

const key = (fen) => fen.split(' ').slice(0, 4).join(' ');

// ---- named openings ----
const named = new Map(); // position key -> { eco, name }
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(here, 'openings', `${f}.tsv`), 'utf8').split(/\r?\n/).slice(1);
  for (const row of rows) {
    if (!row.trim()) continue;
    const [eco, name, pgn] = row.split('\t');
    const c = new Chess();
    for (const san of mainLine(pgn)) c.move(san);
    const k = key(c.fen());
    if (!named.has(k)) named.set(k, { eco, name });
  }
}
console.log(`named opening positions: ${named.size}`);

// ---- games ----
const games = [];
const seen = new Set();
const skipped = { short: 0, unfinished: 0, illegal: 0, fen: 0, dupe: 0 };
const files = readdirSync(join(here, 'raw')).filter((f) => f.endsWith('.pgn')).sort();
for (const file of files) {
  const id = file.replace(/\.pgn$/, '');
  const ev = EVENTS[id];
  if (!ev) throw new Error(`no event label for ${file} in tools/events.mjs`);
  for (const g of splitGames(readFileSync(join(here, 'raw', file), 'utf8'))) {
    const h = g.headers;
    if (h.FEN || (h.SetUp && h.SetUp !== '0')) { skipped.fen++; continue; }
    if (!/^(1-0|0-1|1\/2-1\/2)$/.test(h.Result || '')) { skipped.unfinished++; continue; }
    const c = new Chess();
    const sans = [];
    try {
      for (const t of mainLine(g.movetext)) sans.push(c.move(t.replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O')).san);
    } catch (e) { skipped.illegal++; continue; }
    if (sans.length < MIN_PLIES) { skipped.short++; continue; }
    const w = canonicalName(h.White), b = canonicalName(h.Black);
    const moves = sans.join(' ');
    const dk = [w, b, moves].join('|');
    if (seen.has(dk)) { skipped.dupe++; continue; }
    seen.add(dk);
    const year = +(h.Date || '').slice(0, 4) || ev.year;
    games.push({
      w, b,
      we: +h.WhiteElo || 0, be: +h.BlackElo || 0,
      e: ev.label, y: year, r: cleanRound(h.Round), res: h.Result,
      m: moves, url: h.GameURL || '',
    });
  }
}
console.log(`games kept: ${games.length}`, skipped);

function cleanRound(r) {
  if (!r || r === '?' || r === '-') return '';
  return r.replace(/\.1$/, ''); // Lichess match rounds look like "5.1"
}

// ---- positions of each game (first SCAN_PLIES plies) ----
for (const g of games) {
  const c = new Chess();
  g.keys = [];
  for (const san of g.m.split(' ').slice(0, SCAN_PLIES)) { c.move(san); g.keys.push(key(c.fen())); }
}

// count, per position, how many games of this collection reach it
const own = new Map();
for (const g of games) for (const k of new Set(g.keys)) own.set(k, (own.get(k) || 0) + 1);

// ...and how many games of the master database reach it
const master = new Map();
const tsv = process.argv[2] || join(root, '..', 'openings-data', 'classical.tsv');
if (existsSync(tsv)) {
  const ourMoves = new Set(games.map((g) => g.m));
  const text = readFileSync(tsv, 'utf8');
  let n = 0, used = 0, start = 0;
  const t0 = Date.now();
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    const line = text.slice(start, end);
    start = end + 1;
    const moves = line.slice(line.lastIndexOf('\t') + 1).trim();
    if (!moves) continue;
    n++;
    if (ourMoves.has(moves)) continue; // the same game, relayed by Lichess: don't count it twice
    const c = new Chess();
    const sans = moves.split(' ');
    const reached = new Set();
    for (let i = 0; i < sans.length && i < SCAN_PLIES; i++) {
      try { c.move(sans[i]); } catch (e) { break; }
      const k = key(c.fen());
      if (!own.has(k)) break; // left every game of ours: nothing more to count
      reached.add(k);
    }
    if (reached.size) used++;
    for (const k of reached) master.set(k, (master.get(k) || 0) + 1);
    if (n % 50000 === 0) console.log(`  master db: ${n} games, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  console.log(`master database: ${n} games read, ${used} share positions with ours`);
} else {
  console.log(`(no master database at ${tsv}: book depth uses this collection and named openings only)`);
}

// ---- opening name and book depth ----
const openingIds = new Map();
const openings = [];
let bookTotal = 0;
for (const g of games) {
  let op = null, book = 0, gap = 0;
  g.keys.forEach((k, i) => {
    const nm = named.get(k);
    if (nm) op = nm;
    if (gap > GAP) return;
    const count = (own.get(k) || 1) - 1 + (master.get(k) || 0);
    if (nm || count >= BOOK_MIN) { book = i + 1; gap = 0; } else gap++;
  });
  const plies = g.m.split(' ').length;
  g.bk = Math.max(0, Math.min(book, plies - LEAVE));
  bookTotal += g.bk;
  const label = op ? op.name : 'Unnamed opening';
  if (!openingIds.has(label)) { openingIds.set(label, openings.length); openings.push(label); }
  g.o = openingIds.get(label);
  g.eco = op ? op.eco : '';
  delete g.keys;
}
console.log(`average book depth: ${(bookTotal / games.length / 2).toFixed(1)} moves; ${openings.length} opening names`);

// newest first in the file; the app picks games at random anyway
games.sort((a, b) => b.y - a.y || a.e.localeCompare(b.e) || (parseFloat(a.r) || 0) - (parseFloat(b.r) || 0));
for (const g of games) { g.w = resolveName(g.w); g.b = resolveName(g.b); }
const out = {
  built: new Date().toISOString().slice(0, 10),
  openings,
  games: games.map((g) => [g.w, g.b, g.we, g.be, g.e, g.y, g.r, g.res, g.o, g.eco, g.bk, g.m, g.url]),
};
writeFileSync(join(root, 'data', 'games.js'),
  '// Generated by tools/build_data.mjs. Games: PGN Mentor and the Lichess broadcasts; see README.\n' +
  'window.GTM_DATA = ' + JSON.stringify(out) + ';\n');
const players = new Set(games.flatMap((g) => [g.w, g.b]));
console.log(`wrote data/games.js: ${games.length} games, ${players.size} players`);
