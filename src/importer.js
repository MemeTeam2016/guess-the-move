// Importing your own games from PGN: reading them, and finding each game's opening name and
// where it leaves the book, the same way tools/build_data.mjs does for the collection.
import { Chess } from 'chess.js';
import { splitGames, mainLine } from './pgn.js';

const GAP = 6; // stop looking for book after this many plies in a row out of book
const LEAVE = 16; // skipping the opening always leaves at least 8 moves to guess
const SCAN_PLIES = 60; // book can't run deeper than move 30

/** A short hash of a position (the first four FEN fields), so the book tables stay small. */
export function positionHash(fen) {
  const str = fen.split(' ').slice(0, 4).join(' ');
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * What counts as theory for an imported game, from data/openings.js (built by
 * tools/build_openings.mjs): the named positions of the Lichess opening tables, and every
 * position in the book part of a collection game (whose book depth already took 488k master
 * games into account).
 */
export function buildBookIndex(data) {
  const names = data.names;
  const named = new Map(data.named.map(([h, eco, n]) => [h, { eco, name: names[n] }]));
  return { named, theory: new Set(data.theory) };
}

const clean = (s) => (s && !/^[?-]*$/.test(s.trim()) ? s.trim() : '');

/**
 * The games in a PGN text, as game objects without an id:
 * { w, b, we, be, e, y, r, res, opening, eco, bk, m, url }.
 * Games from a set-up position, with illegal moves, or with no moves are skipped and counted.
 */
export function importPgn(text, index) {
  const games = [];
  const skipped = { setup: 0, illegal: 0, empty: 0 };
  for (const { headers, movetext } of splitGames(text)) {
    const g = readGame(headers, movetext, index);
    if (typeof g === 'string') skipped[g]++;
    else games.push(g);
  }
  return { games, skipped };
}

/** One game from splitGames(), or why it can't be used: 'setup', 'illegal' or 'empty'. */
export function readGame(h, movetext, index) {
  if (h.FEN || (h.SetUp && h.SetUp !== '0')) return 'setup';
  const tokens = mainLine(movetext).map((t) => t.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O'));
  const c = new Chess();
  const sans = [];
  const keys = [];
  try {
    for (const t of tokens) {
      sans.push(c.move(t).san);
      if (sans.length <= SCAN_PLIES) keys.push(positionHash(c.fen()));
    }
  } catch (e) { return 'illegal'; }
  if (sans.length < 2) return 'empty';

  let op = null, book = 0, gap = 0;
  keys.forEach((k, i) => {
    const nm = index.named.get(k);
    if (nm) op = nm;
    if (gap > GAP) return;
    if (nm || index.theory.has(k)) { book = i + 1; gap = 0; } else gap++;
  });
  const year = /^(\d{4})/.exec(h.Date || '');
  const elo = (v) => (/^\d+$/.test(v || '') && +v > 0 ? +v : '');
  return {
    w: clean(h.White) || 'Unknown',
    b: clean(h.Black) || 'Unknown',
    we: elo(h.WhiteElo),
    be: elo(h.BlackElo),
    e: clean(h.Event),
    y: year ? +year[1] : '',
    r: clean(h.Round),
    res: /^(1-0|0-1|1\/2-1\/2)$/.test(h.Result || '') ? h.Result : '*',
    opening: op ? op.name : clean(h.Opening) || 'Unnamed opening',
    eco: op ? op.eco : clean(h.ECO),
    bk: Math.max(0, Math.min(book, sans.length - LEAVE)),
    m: sans.join(' '),
    url: /^https?:\/\//.test(h.Site || '') ? h.Site : '',
  };
}

/** The same game imported twice: same players and moves. */
export const gameKey = (g) => `${g.w}|${g.b}|${g.m}`;
