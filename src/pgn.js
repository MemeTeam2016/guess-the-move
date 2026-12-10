// Minimal PGN reader (build tools and the in-app import): headers + main-line SAN moves (comments, variations, NAGs dropped).

export function splitGames(text) {
  const games = [];
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  let headers = {}, moves = [], inMoves = false;
  const flush = () => {
    if (Object.keys(headers).length || moves.length) games.push({ headers, movetext: moves.join(' ') });
    headers = {}; moves = []; inMoves = false;
  };
  for (const line of lines) {
    const h = /^\s*\[(\w+)\s+"(.*)"\]\s*$/.exec(line);
    if (h) {
      if (inMoves) flush();
      headers[h[1]] = h[2].replace(/\\"/g, '"');
    } else if (line.trim()) {
      inMoves = true;
      moves.push(line);
    }
  }
  flush();
  return games;
}

/** Main-line SAN tokens of a movetext. */
export function mainLine(movetext) {
  let s = movetext.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  // drop (nested) variations
  let out = '', depth = 0;
  for (const ch of s) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/[?!]+$/, ''))
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(t));
}
