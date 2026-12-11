# Bathhouse Letters: core mechanics

## 1. Game loop
Turn-based, no clock. A turn is one action by the current player: **play**, **swap** or **pass**.
Humans stage tiles on the board (staging is UI state, never in the engine), see a live preview of the
words and score, then play. AI turns are computed in a Web Worker and shown after a short "thinking"
pause (700 ms minimum, Fast/Instant settings shorten it). The renderer only draws when something changes
(render on demand); ambient steam runs its own light loop that `isIdle()` ignores.

## 2. State (one serializable object)
```js
{
  v: 1, mode: 'play' | 'daily', seed, rng: { bag, ai },           // mulberry32 states
  board: [225] null | { l: 'A'..'Z', blank: bool, p: seat, t: move# },
  bag: ['E', '?', ...],                                             // bag[0] is drawn next; '?' = blank
  players: [{ name, kind: 'human' | 'ai', level, persona, rack: [...], score, best: {word, score} }],
  cur: seat, move: n, scoreless: n, over: false, result: null | { winners: [seat], ... },
  featured: [{ id, word, cat, shown: [letter indexes], by: null | seat, at: move }],
  log: [{ p, kind: 'play' | 'swap' | 'pass' | 'end', tiles, words: [{ w, score, bonus, themed }], score,
          full, themed, featured, n, known?: [word] }],                 // known: Featured Springs a person could work out that turn
  daily: null | { date, turns: 10 },
}
```
Racks are arrays of letters, `'?'` for a blank. A placed blank stores the letter it stands for and
`blank: true`.

## 3. Rules engine (`src/js/engine.js`, pure, no DOM)
- `createGame(opts)` → state: shuffles the 98-tile bag with `rng.bag`, picks 3 Featured Springs with
  the same stream, deals 7 tiles to each seat in seat order.
- `evaluate(state, tiles, ctx)` → `{ ok, error, words, score, full, themed, featured }` without changing
  anything. `ctx` = `{ dict, lex }`.
- `apply(state, action, ctx)` → `{ ok, error, entry }` and mutates `state` on success.
  Actions: `{ type: 'play', tiles: [{ i, l, blank }] }`, `{ type: 'swap', letters: [...] }`,
  `{ type: 'pass' }`.

### Placement legality (in this order; the first failure is the error shown)
1. 1–7 tiles, each from the player's rack (blanks need a letter A–Z), each on an empty square, no square twice.
2. All in one row or one column.
3. No gaps: every square between the first and last new tile is filled (new or existing).
4. First play of the game: covers the Display Spring (centre) and places at least 2 tiles.
   Later plays: at least one new tile touches an existing tile (orthogonally).
5. Words formed: the main word (all contiguous tiles along the line through the new tiles, ≥ 2 letters)
   and one cross word per new tile (perpendicular, ≥ 2 letters). A single new tile forms its row word
   and/or column word. At least one word must be formed.
6. Every formed word is in the dictionary. The error names the first word that isn't.

### Scoring
- Word score = Σ(letter value × letter multiplier) × word multiplier, where multipliers count only for
  squares covered by **this** play: Warm ×2 letter, Hot ×3 letter, Steam ×2 word, Boiling Spring ×3 word.
  Blanks score 0. The Display Spring and Bathhouse Row squares have no multiplier.
- Play score = Σ word scores + **Full Soak** +40 when all 7 rack tiles are played.
- **Hot Springs bonus**: each formed word that is a form in `data/thermal-words.json` adds its tier
  bonus (+10 / +18 / +30). If that word covers a Bathhouse Row square with a tile from this play,
  it earns 20 more.
- **Bathhouse Row cover**: first covering any uncovered Bathhouse Row square with any valid word (plain
  or Hot Springs, non-scoring on plain words) immediately clears +1 fogged letter on an unclaimed Featured
  Spring plaque (respecting the fog cap).
- **Featured Spring**: forming any playable form sharing the featured entry's `id` adds +30 the first time anyone
  forms it in the game (a single play that matches two unclaimed Featured Springs credits both, +60).
  Each claimed plaque is then revealed and marked with the player's name.
- The log entry keeps each word's base score and bonus separately, so the UI can show the breakdown.

### Swaps and passes
- Swap 1–7 rack tiles while at least 7 tiles are in the bag: draw first, then the returned tiles are
  **mixed back into** the bag: it is shuffled by a stream started from `rng.bag` and the move number, which leaves `rng.bag`
  itself as it was, so a seed and the same turns still fix the whole draw sequence (and the letters a Daily's fog clears).
  Until wave 4 they went to the bottom in alphabetical order. The Daily's par still plays it that way (`swapToEnd` in
  `par.js`), so a date's par is unchanged.
- Pass: nothing changes.
- **Challenge mode** (an option in the setup, off by default; a game keeps the rule it started with, `challenge: true` in its state): a play with a word that is not in the dictionary is not refused but costs the turn, as a pass, and the lost turn is logged with the word (`challenge`). While it is on, the live preview does not check the dictionary (`evaluate` with `skipDict`) and the Help word check is off. Never in the Daily.
- A swap, a pass, or a play that scores 0 counts as scoreless.

### Drawing and ending
- After a play the player draws from `bag[0]` until 7 tiles or the bag is empty.
- The game ends when (a) a player plays out their last tile while the bag is empty, or (b) every seat has
  had 2 scoreless turns in a row (`scoreless ≥ 2 × seats`), or (c) in the Daily, after 10 turns or (a).
- End adjustment (a and b): each player loses the face value of tiles left on their rack; in (a) the
  player who went out gains the total of everyone else's. The Daily has no adjustment.
- Highest score wins; ties share the win.

### Featured Springs
3 lexicon forms per game, chosen by `rng.bag` from tier ≥ 2 forms of 4–8 letters, from 3 different
categories. Each plaque shows the category (icon + short label), the length and one letter. One more letter
clears each time another twelfth of the bag (as it stood after the deal) has been drawn, by whichever seat, so two, three and
four players see the fog lift at the same pace; in the Daily one clears each turn. First covering any uncovered Bathhouse Row square clears +1
fogged letter on an unclaimed plaque, and playing any Hot Springs word in an unclaimed plaque's category
immediately clears +1 extra fogged letter on that plaque. Fog clearing stops at `length − 2` early in the
game, and clears down to `length − 1` once `bag <= 20` tiles (or Daily Turn 6+). Any playable form sharing
the featured entry's `id` claims the plaque (+30 each; dual claims credit both). Once claimed, the whole
word shows.

## 4. Input
- **Pointer (mouse and touch):** drag a rack tile onto a square; drag a staged tile to move it or back
  to the rack; tap a rack tile then tap a square. Tapping a staged tile picks it up (teal halo): a tap on an
  empty square moves it there, a tap on another staged tile swaps the two, a tap on it again recalls it, a tap
  off the board or Escape lets it go; with a rack tile selected, a tap on a staged tile replaces it (the staged
  tile goes back to that rack slot). Feedback 2026-11-30. Drops act on
  `pointerup` (touch quirk in LESSONS). A blank asks for its letter in a small dialog; it stays on the rack
  until a letter is picked, so Cancel leaves it there.
- **A drag always ends with the tile somewhere.** A rack drag is captured on `#app` and the button it started
  on stays in the page (hidden) until the drop, because iOS WebKit aims the whole touch at that node. A drag that
  ends without a drop (a cancelled touch, lost capture, the page losing focus, a mouse released outside the
  window, a new turn, a dialog, another screen) puts the tile back in its rack slot or on its square. Extra
  fingers are ignored while a tile is held; a staged tile dropped on a taken square goes back to its own square.
- **Touch drag (after the block puzzle):** the board never zooms by itself. A dragged tile grows from its
  rack size to about a board square (1.15 squares, 32–64 px) in 120 ms and floats 1.6 squares (56–84 px)
  above the finger. It lands on the square under the tile's centre, not the finger, and that square shows
  the tile seated and translucent with a gold outline (red dashed outline when taken). The target holds
  until the tile is 0.62 of a square past that square's centre, so 25 px phone squares don't flicker, and
  a tile up to half a square outside the grid snaps to the edge square. Where the tile is decides, not the finger:
  with the finger on the rack a tile still over the grid lands on the board (short phones' bottom rows sit right
  above the rack), otherwise it reorders the rack. A missed drop flies back to its rack slot (200 ms). Tiles placed
  while the computer's tiles are still landing stay put. Pinch 1×–2.4× is optional;
  one finger pans when zoomed; auto-pan near edges while dragging when zoomed. Zoomed past 1.2× a small map of
  the board shows; a press on the map moves the view there, and its dotted grip strip drags the map anywhere on
  the board (kept in the settings; two quick taps on the grip put it back bottom-left). While a tile is in hand
  the map is see-through.
- **Phone layout:** the board takes the height the other rows leave, measured at run time, less a 52 px strip kept
  for the Steam ledger (on short screens the board gives way down to 180 px first; where not even that fits, as at 320×480, it keeps
  240 px and the page scrolls); a ledger with under 110 px is one strip (newest plays beside the All button). Feedback
  2026-11-30: the ledger had been squeezed to 24 px at 390×640.
- **Keyboard:** arrow keys move a board cursor; letters place rack tiles at the cursor and advance it;
  Space flips direction (→ / ↓); Backspace recalls the last staged tile; Enter plays; Esc closes the score
  breakdown if it is open, else lets go of a picked-up staged tile, else recalls all;
  S swap, P pass, H hint, ? help, M menu. Every button is reachable with Tab.

## 5. Rendering
- **Layers:** (1) WebGL canvas: the board slab on a bathhouse counter, placed and staged tiles as one
  `InstancedMesh` of the Blender tile with a letter atlas; (2) 2D overlay canvas: cursor, previews,
  snapped drop ghost, steam; (3) DOM: rack, HUD, dialogs.
- **2D fallback:** the same board texture drawn flat with tile sprites, used when WebGL is missing,
  with `?gl=0`, on software GL, or when the frame watchdog sees slow frames (Barons `probe()`).
- The board texture (`render2d.js`) is drawn once per theme/size: marble, terrazzo border, brass
  inlay grid, stained-glass premium medallions with a label and a pattern each, Bathhouse Row medallions.

## 6. AI (`movegen.js`, `ai.js`, run in a Web Worker)
- Move generation: Appel–Jacobson on the DAWG. Anchors = empty squares next to tiles (centre on an
  empty board). Cross-checks = 26-bit masks of letters legal in the perpendicular word, with the
  perpendicular score cached. LeftPart walks prefixes up to the anchor's free left extent, ExtendRight
  completes words; down moves use the same code on the transposed board.
- Every move is scored with the engine's own `score` function (bonuses included).
- Levels (five since 2026-11-27, owner decision OQ-POST-REL-01: the old levels were all too hard). Each computer seat starts at its
  character's usual level, which can be changed in the setup sheet or in Settings during a game (from the next computer turn); a game
  is recorded against the easiest level the opponent played in it (`lvlLow`). `tools/dev/ladder.mjs` measures the ladder: points a turn
  Beginner 7.8, Easy 11.6, Medium 18.7, Hard 33.1, Expert 36.9 (before: Easy 19.3, Medium 32.8, Hard 37.0).
  - **Beginner:** everyday SCOWL common words plus 25 everyday two-letter words (`EASY_TWO` in `ai.js`), never a word over four letters
    (`wordMax` 4, main and cross words); ignores the rack it keeps and Hot Springs bonus foresight (`bonusWeight` 0); always picks at random
    from the 60th–100th percentile of its 30 best plays (`slip` 1, `pick: [0.6, 1]`).
  - **Easy:** the same words and limit. It plays its best-scoring play except most turns (`slip` 0.85), when it picks at random
    from the 15th–55th percentile of its 30 best plays (`pick: [0.15, 0.55]` in `ai.js`).
  - **Medium:** the same words; four letters at most, except a longer play that puts a new tile on a word multiplier (Steam or Boiling
    Spring) or on a Bathhouse Row square under a Hot Springs word and beats its best short play by `LONG_GAIN` (10) points, and never
    on two of its turns running (`longFor: 'premium'`). It maximises score + 0.65 × leave value, but on about half its turns
    (`ease: [0.55, 2, 10]`) settles for one of its 2nd–10th best plays.
  - **Hard:** no length limit; common words plus every word of 2–4 letters (`freeLen` 5); maximises score + leave value (about the old
    Medium's strength).
  - **Expert** (the old Hard): the whole dictionary; maximises score + leave value − 4 per empty Boiling Spring (and 1.5 per empty Steam square), and
    0.75 per empty Bathhouse Row square, its play leaves within reach (`DEFENSE` in `ai.js`); with the bag empty in a 2-player game it looks one reply ahead (the
    opponent's rack is known by then).
  - The Daily's par keeps the tiers it was set with (`PAR_LEVELS`: Hollis at the old Medium, Julian at the old Hard), so the par of every date is unchanged.
- Featured Springs (`deducibleFeatured` in `lexicon.js`): Medium, Hard, Expert, the Spring Guide and the review count a plaque's +30 only once
  anyone could work it out: at most `READABLE_FOG` (2) letters hidden, and the category, length and clear letters leaving one lexicon
  entry. Beginner, Easy and the Daily's par never count it. Hidden words are not sent to the worker. A hidden one is still paid when a word happens to match it.
  Expert's one-reply look-ahead leaves out a plaque its own play claims. The review uses the log's `known`, written turn by turn.
- Leave values (`leave-table.js`) are fitted by `tools/selfplay.mjs`.
- Medium, Hard and Expert count plays within `TIE_WINDOW` (1.5) equity points of their best as tied and draw one of them with `rng.ai`, so
  two opponents of one level do not always answer a position alike. Before wave 4 only plays with exactly equal equity were tied, and the one with the lowest key was taken.
  The Daily's par (`par.js`) passes `exact: true` and keeps that old order, so a date's par is unchanged.
- Determinism: no wall-clock cutoffs; a node budget caps the search. A seed gives the same game every time: ties are drawn from the
  seeded `rng.ai`, and equal draws break by a fixed key.

## 7. RNG
mulberry32, two streams stored in the state: `rng.bag` (bag order, featured picks) and `rng.ai`
(Beginner's and Easy's percentile pick, Medium's settling, and the draw among tied plays for Medium, Hard and Expert). The Daily seed is a hash of the local date `YYYY-MM-DD`.

## 8. Saves (`localStorage`, every call in try/catch; the game works without storage)
| Key | Contents |
|---|---|
| `hs-letters-save-v1` | the engine state of the game in progress, written after every action |
| `hs-letters-settings-v1` | sound, volume, motion, text size, theme, 3D, AI speed, last setup |
| `hs-letters-register-v1` | Bathhouse Register: `{ [form]: { first, count, best } }` |
| `hs-letters-daily-v1` | `{ [date]: { score, words } , streak, lastDate }` |

## 9. `window.__game` hooks
| Method | Does |
|---|---|
| `seed(n)` | seeds the next `newGame` |
| `getState()` | `{ scene, dialog, game, staged, settings, view, aiThinking, ready }` |
| `setState(s)` | loads `{ game, scene?, staged? }` and redraws |
| `isIdle()` | false while the dictionary loads, tiles fly, a dialog animates, the camera eases, art loads, or the AI thinks |
| `scene(name)` | `title`, `setup`, `game`, `help`, `settings`, `register`, `about`, `over`, `daily` |
| `newGame(opts)` | `{ mode, seats: [{ kind, level, persona, name }], seed, date }` |
| `act('stage', [{i, l, blank}])` / `act('recall')` | stage tiles as a player would / recall all |
| `act('play')` / `act('swap', letters)` / `act('pass')` | perform the action for the current human |
| `act('ai')` | run the AI turn now (resolves when applied) |
| `act('autoplay', n)` | play up to n turns with every seat as AI |
| `act('eval', tiles)` | the engine's evaluation of a placement |
| `act('cell', i)` / `act('screen', i)` | screen point of a square / square under a screen point |
| `act('moves', limit)` | the AI's ranked move list for the current rack |
| `act('freezeFx', t)` | freeze ambient steam at time t (screenshots) |
| `act('open', name, arg)` / `act('close')` | dialogs: `pause`, `swap`, `blank`, `fact` (form), `score` |
| `backGuard(opts)` | the Android Back guard: `{ android, armed, onEntry, live, arms, caught }`; `{ android: true/false }` turns the Android behaviour (guard and edge insets, `html.android`) on or off, `{ arm: true }` arms it now if a game is live |
