// The game collection: loading, filtering and the options of the two drop-downs.

/**
 * The opening groups a game belongs to, broadest first:
 * "Sicilian Defense", "Sicilian Defense: Najdorf Variation",
 * "Sicilian Defense: Najdorf Variation, English Attack".
 */
export function openingKeys(name) {
  if (!name) return [];
  const keys = [];
  const colon = name.indexOf(':');
  if (colon < 0) return [name];
  keys.push(name.slice(0, colon));
  const parts = name.slice(colon + 1).split(',');
  let k = name.slice(0, colon) + ':' + parts[0];
  keys.push(k);
  for (const p of parts.slice(1)) { k += ',' + p; keys.push(k); }
  return [...new Set(keys)];
}

/** data/games.js -> [{ id, w, b, we, be, e, y, r, res, opening, eco, bk, m, url, okeys }] */
export function loadGames(data) {
  if (!data || !Array.isArray(data.games)) throw new Error('no game data');
  return data.games.map((a, id) => {
    const [w, b, we, be, e, y, r, res, o, eco, bk, m, url] = a;
    const opening = data.openings[o] || '';
    return { id, w, b, we, be, e, y, r, res, opening, eco, bk, m, url, okeys: openingKeys(opening) };
  });
}

export function filterGames(games, player, opening) {
  return games.filter((g) =>
    (!player || g.w === player || g.b === player) && (!opening || g.okeys.includes(opening)));
}

const byName = (a, b) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' });

/** Players with at least one game under the opening filter (the chosen player is always kept). */
export function playerOptions(games, opening, chosen) {
  const counts = new Map();
  for (const g of filterGames(games, '', opening)) {
    counts.set(g.w, (counts.get(g.w) || 0) + 1);
    counts.set(g.b, (counts.get(g.b) || 0) + 1);
  }
  if (chosen && !counts.has(chosen)) counts.set(chosen, 0);
  const total = filterGames(games, '', opening).length;
  const list = [...counts].map(([name, count]) => ({ value: name, label: name, count })).sort(byName);
  return [{ value: '', label: 'Any player', count: total, cls: 'any' }, ...list];
}

/** Opening groups with at least one game under the player filter, in alphabetical (tree) order. */
export function openingOptions(games, player, chosen) {
  const counts = new Map();
  const pool = filterGames(games, player, '');
  for (const g of pool) for (const k of g.okeys) counts.set(k, (counts.get(k) || 0) + 1);
  if (chosen && !counts.has(chosen)) counts.set(chosen, 0);
  const list = [...counts].map(([k, count]) => {
    const depth = k.includes(':') ? 1 + (k.split(':')[1].match(/,/g) || []).length : 0;
    return { value: k, label: k, count, cls: `lvl${Math.min(depth, 2)}` };
  });
  // "Sicilian Defense" before "Sicilian Defense: …", and ':' / ',' sort before letters
  list.sort((a, b) => a.label.replace(/[:,]/g, '\u0001').localeCompare(b.label.replace(/[:,]/g, '\u0001'), 'en', { sensitivity: 'base' }));
  return [{ value: '', label: 'Any opening', count: pool.length, cls: 'any' }, ...list];
}

/** The colour a player had in a game. */
export const sideOf = (g, player) => (g.b === player ? 'black' : 'white');

/** A random game from the pool, avoiding recently played ones while there are others. */
export function pickGame(pool, recent = [], rand = Math.random) {
  if (!pool.length) return null;
  const inPool = new Set(pool.map((g) => g.id));
  const mine = recent.filter((id) => inPool.has(id)); // newest first
  const skip = new Set(mine.slice(0, pool.length - 1));
  const fresh = pool.filter((g) => !skip.has(g.id));
  const from = fresh.length ? fresh : pool;
  return from[Math.floor(rand() * from.length)];
}
