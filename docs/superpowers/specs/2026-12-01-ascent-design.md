# Ascent: memorization game for StudyHub (design, 2026-12-01, approved by Vlad)

Look mockup: `ascent-mockup.html` in this folder (approved look = mix of B and C).

## Intent
Vlad wants something to open on his phone instead of scrolling: a game, played during breaks, that drills the things he has to memorize (MATH 100 derivatives, CHEM 103 polyatomic ions, later Winter 2027 courses). It has to be fun and pull him back. Graphics are the main reason he'll play ("as important to me as content"), so the look is not optional polish.

## Goals
- Rote recall gets fixed in memory through quick, fun rounds he chooses to start.
- Flashy and rewarding: a mix of mockup B (mission-control telemetry) and C (combo pop, sparks, shake, milestone flash).
- Separate mode per subject, each with its own deck, best score and scene.
- First version (the rocket, MATH 100) on his phone before the MATH 100 final on Dec 9.
- Cards stay fresh without his effort: a weekly task adds new memorization items.

## Non-goals
- Not a concept teacher; only drills facts that have one clear answer.
- Does not count toward the streak, give supply drops, or feed the planner (v1).
- No typing, no sound effects.

## Anti-goals
- Random-payout gambling: rewards come from correct, fast recall, never luck.
- Guessing pays off: speed must not outscore accuracy.
- Choppy or cartoonish art.
- Cards on material not taught yet, or with wrong answers.
- Anything that needs upkeep from Vlad.

## Approach (chosen)
One game engine plus swappable scene packs. Rules, scoring, effects and cards are shared; a pack brings the vehicle, backdrop layers, milestones, palette and facts. Rocket pack (MATH 100) first; CHEM 103 pack later. Art: hybrid, real NASA/public-domain imagery as backdrop layers, rocket and effects drawn live in code.

## How a game plays
- Entry from Today: homepage clip dissolves into the launch pad; he presses Begin ascent. Mode picker (Math / Chem) before the pad, last mode preselected.
- Each correct answer lifts the rocket to a new height, where it hovers until the next card. Faster correct answers climb higher; combos multiply the climb.
- Wrong: engine stalls, combo breaks, card comes back soon. Two wrong in a row: crash, back to the last milestone passed.
- Milestones are real distances with a one-line fact.
- Session ends on Save best & land; best per mode kept; next game starts at the pad.
- 6 s per card; timeout = wrong.

## Look (B + C)
- B: altitude/velocity readouts, altitude tape, trajectory arc, faint grid.
- C: popping combo counter, ring burst and sparks on correct, floating "+N km", light shake, milestone flash.
- Short vibration on correct. Reduced motion: no shake or flash.

## Cards
- Multiple choice, 4 options; distractors are classic confusions.
- After a miss, a one-line WHY under the right answer.
- Leitner boxes per card; missed cards return within 3-5 cards; only taught topics.
- MATH 100 scope: trig and inverse-trig derivatives; exponential and log derivatives; product/quotient/chain rules; common limits. CHEM 103: polyatomic ions.

## Data
- Todoist task "StudyHub Memory Deck (do not complete)", lines `COURSE | SET | FRONT | ANSWER | WRONG1 | WRONG2 | WRONG3 | WHY | TAUGHT`; plus a checked seed file in the repo.
- sync.mjs writes hub/deck; app saves controls/state.recall (boxes, best per mode).
- Weekly cloud task "Memory deck refresh", Friday evening after the weekly check-in; alert only when new cards arrive.

## Constraints
- Never touches graded work. Runs inside the existing PWA, phone first, PC layout too. Free tier; small images. Deadline Dec 9 morning.

## Finished, 2026-12-27
- Why it went quiet (read from the rules, Vlad has not said): a clean run reached Mars in about 15 to 25 cards, and height stops there, so the best could never move again. A flight ended with nothing to show for it, and cards had no memory of days.
- The flight has no end (Vlad, Dec 27: "the game should go forever: different galaxies and stuff"). `worldAt(i, seed)` in core.js: the drawn worlds to Mars, ten real places on to Messier 87, then uncharted worlds made from the flight's seed. deepsky.js computes their pictures on the phone (spirals, rings, collisions, quasars, black holes, nebulae); about one in six is a rare find. The record is distance.
- Chance (Vlad, same message: as addictive as possible, casino effect; this replaces the old "never luck" anti-goal). A surge follows about 3 in 10 right answers, only on due or new cards, and multiplies the climb by 2, 3, 5 or warps two worlds ahead. At every third world from the Moon he can bet the next card: right jumps to the next world, wrong falls back one.
- Left out on purpose: faked near misses, daily-streak pressure, and surges on resting cards. The reel only spins when it pays.
- Every flight ends in a report with the missed cards and their answers.
- Boxes carry a time: rest is about 1, 3 and 10 days (box 2, 3, 4), and a right answer moves a card up only after its rest. Picks: 62% due, 33% new, 5% resting. Today and the picker show how many are due.
- One mode per subject (`MODES` in core.js), this term's courses first, last term's kept as review. Mode ids are save keys: don't rename them.
- 22 basic integrals (MATH 101; taught in MATH 100), each checked by differentiating with sympy.
- Moon, Mars and Earth are pictures rendered from public maps by tools/ascent-planets.py; the drawn ones remain as fallback. This replaces the planned backdrop photos.
- Checks: `npm test`, `node tools/ascent-check.mjs`.
- Not built: a Chem scene of its own, and the weekly refresh task.

## Ignite, 2026-12-27

Vlad asked for the best balance of addictive, fun and effective, and approved this: recall comes before the options.

- A card opens with the question only. **Ignite** means "I have it": the four options show for 3 to 5 s (longer when they are long). Sooner pays more (x1.7 down to x0.9). A right answer can set off a surge; a wrong one falls by .05 of progress, never below the last world reached.
- **Show options**, or running out of fuel, shows them without igniting: a small climb (x0.35), no surge, and the card does not move up a box, because picking from four is not recalling.
- A card never seen before has no clock until he ignites. Bet cards can only be ignited or waited out.
- Next, once he likes the feel: mastered cards answered by building the formula from tiles.
- The rocket is a Blender model (`tools/ascent-rocket.py`), path-traced in 32 turn steps and three lights that `vehicle.js` mixes by height and thrust; until the sheets load, `vehicle.js` lights a simpler hull itself. The streak turns the flame blue. `sound.js` makes the engine and cues on the device; a button mutes it and the choice is kept. A phone that drops under about 43 frames a second gets a simpler flame.

## One look, 2026-12-27

Vlad: the planets were so realistic they looked fake, and the buttons did not seem to belong to the game.

- `tone(q)` in `rocket.js` gives each place one colour. It drives the haze round the world, the grade over the picture, the light on the rocket and `--tone` on the console, so they change together.
- Planet pictures go through `graded()`: a little soft, dark side sunk into the scene, haze on the lit edge.
- `lens()` in `game.js` is the one camera: bloom, colour, lifted blacks, vignette and grain over sky, rocket and flame alike. Slow phones skip the bloom and the grain.
- The buttons share the style of the flight readouts, on Vlad's word ("I really liked the design of the stats ... translate that design to all of the other buttons"): a small spaced capital label (`data-l`), a big narrow white value, a warm accent, no boxes. A thin rule marks where to press; under the main button it is the fuel.
- The question, bet and report lie on the darkened scene, with no panel.
- The left column has status, altitude, velocity, next world and the trajectory (removed once, brought back at his request). Its lower part gives way to messages and tall cards.
