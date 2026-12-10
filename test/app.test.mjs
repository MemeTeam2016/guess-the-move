// node test/app.test.mjs: checks the game data and the filter / drop-down logic.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { openingKeys, loadGames, filterGames, playerOptions, openingOptions, sideOf, pickGame } from '../src/games.js';
import { matches } from '../src/combo.js';
import { mainLine, splitGames } from '../tools/pgnread.mjs';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

const src = readFileSync(new URL('../data/games.js', import.meta.url), 'utf8');
const window = {};
new Function('window', src)(window);
const data = window.GTM_DATA;
const games = loadGames(data);

test('data loads', () => {
  assert.ok(games.length > 4000, `only ${games.length} games`);
  assert.ok(data.openings.length > 100);
});

test('every game is legal, finished and longer than 20 moves', () => {
  for (const g of games) {
    const c = new Chess();
    const sans = g.m.split(' ');
    assert.ok(sans.length >= 41, `${g.w}-${g.b} ${g.e}: ${sans.length} plies`);
    for (const s of sans) c.move(s);
    assert.match(g.res, /^(1-0|0-1|1\/2-1\/2)$/);
    assert.ok(g.bk >= 0 && g.bk <= sans.length - 16, `book ${g.bk} of ${sans.length}`);
  }
});

test('every World Championship match and Candidates is there', () => {
  const events = new Set(games.map((g) => g.e));
  for (const y of [1886, 1894, 1910, 1921, 1927, 1935, 1951, 1972, 1984, 1990, 2000, 2008, 2013, 2018, 2021, 2023, 2024, 2026]) {
    assert.ok([...events].some((e) => e.startsWith(`World Championship ${y}`)), `WC ${y}`);
  }
  for (const y of [1950, 1953, 1959, 1965, 1974, 1985, 1990, 2011, 2013, 2016, 2022, 2024, 2026]) {
    assert.ok([...events].some((e) => e.startsWith(`Candidates ${y}`) || e.startsWith(`Candidates matches ${y}`)), `Candidates ${y}`);
  }
  assert.equal(games.filter((g) => g.e === 'World Championship 1972: Fischer–Spassky').length, 20); // game 2 was a forfeit
});

test('player names are merged', () => {
  const names = new Set(games.flatMap((g) => [g.w, g.b]));
  for (const n of ['Anand, Viswanathan', 'Korchnoi, Viktor', 'Carlsen, Magnus', 'Gukesh D', 'Ding Liren', 'Nepomniachtchi, Ian']) assert.ok(names.has(n), n);
  for (const n of ['Anand,V', 'Kortschnoj, Viktor', 'Gukesh,D', 'Ding, Liren', 'Carlsen,M']) assert.ok(!names.has(n), n);
});

test('opening keys', () => {
  assert.deepEqual(openingKeys('Sicilian Defense: Najdorf Variation, English Attack'),
    ['Sicilian Defense', 'Sicilian Defense: Najdorf Variation', 'Sicilian Defense: Najdorf Variation, English Attack']);
  assert.deepEqual(openingKeys('Slav Defense'), ['Slav Defense']);
});

test('filters', () => {
  const carlsen = filterGames(games, 'Carlsen, Magnus', '');
  assert.ok(carlsen.length > 50 && carlsen.every((g) => g.w === 'Carlsen, Magnus' || g.b === 'Carlsen, Magnus'));
  const sic = filterGames(games, '', 'Sicilian Defense');
  assert.ok(sic.length > 200 && sic.every((g) => g.opening.startsWith('Sicilian Defense')));
  const both = filterGames(games, 'Kasparov, Gary', 'Sicilian Defense');
  assert.ok(both.length > 10 && both.length < sic.length);
});

test('drop-down options follow the other filter', () => {
  const ops = openingOptions(games, 'Steinitz, William', '');
  assert.equal(ops[0].value, '');
  assert.ok(!ops.some((o) => o.value.startsWith('Grünfeld')), 'Steinitz never played the Grünfeld');
  assert.ok(ops.every((o) => o.count > 0));
  const players = playerOptions(games, 'Sicilian Defense: Najdorf Variation', '');
  assert.ok(players.some((o) => o.value === 'Fischer, Robert James'));
  assert.ok(!players.some((o) => o.value === 'Zukertort, Johannes Hermann'));
  // the chosen value stays in the list even with no games
  assert.ok(playerOptions(games, 'Sicilian Defense: Najdorf Variation', 'Zukertort, Johannes Hermann').some((o) => o.value === 'Zukertort, Johannes Hermann'));
  // family before its variations
  const i = ops.findIndex((o) => o.value === "Queen's Gambit Declined");
  assert.ok(i > 0 && ops[i + 1].value.startsWith("Queen's Gambit Declined:"));
});

test('search matching', () => {
  assert.ok(matches('Sicilian Defense: Najdorf Variation', 'najdorf'));
  assert.ok(matches('Sicilian Defense: Najdorf Variation', 'sic naj'));
  assert.ok(matches('Grünfeld Defense', 'grunfeld'));
  assert.ok(!matches('French Defense', 'najdorf'));
  assert.ok(matches('Carlsen, Magnus', 'magnus carlsen'));
});

test('side of a player, random pick avoids repeats', () => {
  const g = games.find((x) => x.b === 'Fischer, Robert James');
  assert.equal(sideOf(g, 'Fischer, Robert James'), 'black');
  const pool = games.slice(0, 5);
  const recent = [pool[0].id, pool[1].id, pool[2].id, pool[3].id];
  for (let k = 0; k < 20; k++) assert.equal(pickGame(pool, recent).id, pool[4].id);
  assert.equal(pickGame([pool[0]], [pool[0].id]).id, pool[0].id);
  assert.equal(pickGame([], []), null);
});

test('PGN reader drops comments, variations and NAGs', () => {
  const [g] = splitGames('[White "A"]\n[Black "B"]\n\n1. e4 {best} e5 (1... c5 2. Nf3) 2. Nf3!? $1 Nc6 1-0\n');
  assert.equal(g.headers.White, 'A');
  assert.deepEqual(mainLine(g.movetext), ['e4', 'e5', 'Nf3', 'Nc6']);
});

console.log(`\n${passed} tests passed`);
