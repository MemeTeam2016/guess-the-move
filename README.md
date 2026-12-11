# Guess the Move

Replay a game from a World Championship or a Candidates event and guess every move. Make a
move on the board and it tells you whether that is what the grandmaster played. The other
side's moves play themselves. You can also import your own games from PGN.

Everything runs in your browser: no account, no server, no tracking, and it works offline.

## Contents

- [Start it](#start-it)
- [Choose games](#choose-games)
- [Your own games](#your-own-games)
- [Play](#play)
- [Skip the opening](#skip-the-opening)
- [The games](#the-games)
- [Sound](#sound)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Develop / rebuild](#develop--rebuild)
- [Credits and licenses](#credits-and-licenses)

## Start it

**Online:** <https://memeteam2016.github.io/guess-the-move/> (GitHub Pages).

**Locally**, pick one:

- **Double-click `Open Guess the Move.cmd`**, or open **`index.html`** directly in your browser.
  The app is already built, so this is all you need.
- `npm run serve`, then go to <http://localhost:5175> (a tiny local server with no dependencies).

## Choose games

**Games** at the top switches between the **Championships** collection and **My games**, the
games you imported (see [below](#your-own-games)). Under it are two drop-downs:

- **Player**: only games of that player.
- **Opening**: only games in that opening. The list is a tree: pick a whole opening
  ("Sicilian Defense"), a variation ("Sicilian Defense: Najdorf Variation") or a sub-variation.

Click a drop-down to see the list, or type to search it: every word you type must appear in the
name, in any order, and accents don't matter (`najdorf`, `sic naj` and `grunfeld` all work).
↑ ↓ and **Enter** pick from the keyboard. You always end up with an option from the list:
leaving the box without picking keeps the previous choice. Each option shows how many games
it has, counting the other filter, so options with no games under the other filter are hidden.

**You guess** chooses whose moves you guess: **White**, **Black** or **Both**. With a player
chosen there is also **<Player>'s moves**, picked for you, which follows that player whichever
colour they had. The board is turned to the side you guess.

**Play** starts a random game that matches. Recently played games are skipped until you've
played every game that matches. Your filters are remembered.

## Your own games

Choose **My games**, then paste one or more games in PGN and press **Add games**, or press
**Choose PGN file…** to read `.pgn` files (several at once is fine). Exports from Lichess,
Chess.com and most chess programs work: comments, clock times, variations and annotations are
ignored and only the main line is kept. Everything works the same as for the championship
games: the Player and Opening filters, whose moves you guess, and skipping the opening.

- The games are kept in this browser only (local storage), never uploaded. **Remove all**
  deletes them.
- Games that are already there (same players and moves) aren't added twice. Games from a set-up
  position (a `FEN` header) and games with an illegal move are skipped, and the import says how
  many.
- The opening is named from the Lichess opening tables, or from the game's own `Opening` header
  if no named position is reached. Where the opening ends is found as for the collection (below),
  using the named positions and every book position of the collection games. The 490,000 master
  games aren't in the browser, so book can end a move or two earlier than it would for a
  collection game.
- A large file takes a while (about 10 seconds per thousand games); the import shows how far it got.

## Play

- Drag or click a piece to guess. A right guess plays the move (✓ in green); a wrong one shows a
  red ✗ on the square, buzzes, and puts the piece back so you can try again.
- **Hint** circles the piece that moves; press it again for an arrow.
- **Show move** plays the game move for you.
- **Move timer** (tick it on the home screen) starts a clock each time it's your move and stops
  it when you find the move or press Show move, so you see how long you spent on each one. The
  time is shown after each move and on each move in the list (hover it), and the game-over card
  gives your total and average time per move.
- **First try** counts the moves you got right on the first attempt with no hint. In the move list,
  green moves were right first time, amber ones after a miss or a hint, red ones were shown.
- At the end you get the result and your score. **Review** steps through the whole game
  (click a move, or ← →), and **Open game in Lichess analysis** opens it there.
- **Analyse this position on Lichess** (any time, during the game or in review) opens only the
  position on the board, with none of the game's moves, so it doesn't give away what comes next.
- The opening's name is shown once the game has left book, so it doesn't give away the moves
  (or straight away if you chose the opening yourself).

## Skip the opening

Tick **Skip the opening** to start each game where it leaves known theory: the book moves are
played instantly (shown faded in the move list) and you guess from the first move out of book.

Where book ends is worked out for every game when the data is built (`tools/build_data.mjs`).
Going through the game, a position counts as book if it is

- a named position in the [Lichess opening tables](https://github.com/lichess-org/chess-openings)
  (matched by position, so transpositions count), or
- a position reached in at least **5 other strong games**: the other games in this collection
  plus about 490,000 classical games between strong players (2019–2026) from the
  [Lichess broadcast database](https://database.lichess.org/#broadcasts).

The opening ends at the last book position, as long as the game hasn't spent more than 6
plies out of book before it. At least 8 moves are always left to guess. The average game skips
about 8½ moves. Because the database is modern, a novelty from an old match that later became
main-line theory is counted as book.

## The games

4,882 games longer than 20 moves (at least 41 plies), unfinished games removed:

- **Every World Championship match**, 1886–2024, including the 1948 and 2007 match tournaments,
  the PCA (1993, 1995) and FIDE (1993, 1996) title matches of the split, the FIDE knockout
  championships 1998–2004 and San Luis 2005, plus the finished games of the
  **2026 Gukesh–Sindarov match** (games 1–12; the match is still being played).
- **Every Candidates event**: the tournaments (1950–1962, 1985, 2002, 2013–2026) and the
  Candidates matches (1965–1994, PCA 1994, 1998, Elista 2007, the 2009 challenger match, Kazan 2011).
  Rapid and blitz tiebreak games are included.

Player names are merged across sources (so "Anand, V" and "Anand, Viswanathan" are one player).

## Sound

The same sounds as the Opening Trainer: a snappy thunk for a move, a heavier slam for a capture
and a short soft buzz for a wrong guess. The small grey speaker in the top right mutes them
(remembered). The sounds are made by the browser on the fly (no sound files).

## Keyboard shortcuts

| Keys | |
|---|---|
| **H** | Hint (press again for the arrow) |
| **S** | Show the move |
| **N** | Next game (**Enter** on the game-over card) |
| **←** / **→**, **↑** / **↓** (**Home** / **End**) | After the game: step through it, jump to the start / end |
| **Backspace** | Back to the home screen |

## Develop / rebuild

```
npm install
npm run build      # src/ -> dist/app.js, dist/app.css and index.html
npm test           # checks the game data, the filters and the PGN import
npm run serve      # http://localhost:5175
```

Rebuilding the games (`data/games.js`):

```
bash tools/fetch_pgns.sh                       # downloads the PGNs into tools/raw/
node tools/build_data.mjs [classical.tsv]
node tools/build_openings.mjs                  # then npm run build
```

`npm run data` runs both build steps. `tools/build_openings.mjs` writes `data/openings.js`, the
tables used for imported games (hashes of the named opening positions and of every book position
in `data/games.js`). The app loads it only when you import.

`classical.tsv` is the classical master database used for book depth (one game per line, SAN
moves in the last tab-separated column), built by the
[Opening Trainer](https://github.com/MemeTeam2016/openings)'s `tools/fetch_broadcasts.py`. It
defaults to `../openings-data/classical.tsv`; without it, book depth uses the named openings and
this collection only. Event names are in `tools/events.mjs`, player-name fixes in `tools/names.mjs`.

## Credits and licenses

- **[chessground](https://github.com/lichess-org/chessground)** 9.2.1, the Lichess board UI,
  © Thibault Duplessis and contributors, **GPL-3.0-or-later**, with the Lichess "brown" board.
  License: [`licenses/chessground-GPL-3.0.txt`](licenses/chessground-GPL-3.0.txt)
- **cburnett piece set** (in chessground's `chessground.cburnett.css`), by Colin M.L. Burnett, **GPLv2+**.
- **[chess.js](https://github.com/jhlywa/chess.js)** 1.4.0, © Jeff Hlywa, **BSD-2-Clause**.
  License: [`licenses/chess.js-BSD-2-Clause.txt`](licenses/chess.js-BSD-2-Clause.txt)
- **Lichess opening names** ([lichess-org/chess-openings](https://github.com/lichess-org/chess-openings),
  `tools/openings/*.tsv`), **CC0-1.0**.
- **Games**: World Championships and Candidates to 2024 from [PGN Mentor](https://www.pgnmentor.com/files.html);
  Candidates 2026 and World Championship 2026 from the [Lichess broadcasts](https://lichess.org/broadcast)
  (CC BY-SA 4.0). Only the moves and basic headers are kept.
- **[esbuild](https://github.com/evanw/esbuild)** (MIT), build time only.

Because the built bundle contains GPL-3.0 code, this app as a whole is distributed under
**GPL-3.0-or-later**.
