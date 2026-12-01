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
