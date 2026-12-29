# Game ideas we want to build

Chosen on 28 December 2026. The picture quality comes first, then this list from top to bottom.

## 1. Power-ups (done)

They fall from the sky like the guns, with their own colour of light.

| Power-up | What it does |
|---|---|
| Shield | Takes the next 60 damage |
| Jetpack | Hold jump to fly, with 3 seconds of fuel |
| Double damage | Your rockets hurt twice as much for 8 seconds |
| Magnet | Pulls guns that are close to you, for 12 seconds |

## Arenas, rooms and menu sounds (done)

| Arena | What is special |
|---|---|
| The Yard | The first one |
| Frost Keep | Slippery ice |
| Fire Mountain | Lava between the middle and the ring around it |
| Sky Islands | Gaps to jump over, and planks high in the air |
| Moon Base | Half the gravity |
| Lost Temple | A pyramid to climb, with a way through it |
| Neon City | Roofs with planks between them |
| Pirate Bay | Two ships next to an island |

- The plans are in `packages/core/src/arenas.ts`, and the looks are in `apps/web/game/themes.ts`.
- You pick the arena for bot matches and private rooms. Quick matches use a random one.
- The maker of a private room chooses the bots: none, easy, normal or hard. Without bots, the match waits for a friend.
- Private rooms have their own page, `/private`. The sound is always on.
- `npm run film` films the trailer in the Yard, one picture at a time, so it is smooth on every computer.

## 2. Things to use in the arena

- **Jump pads** throw you high in a fixed direction.
- **Teleports** come in pairs. Rockets can go through them too.
- **Moving platforms** go between two places and carry whoever stands on them.

## 3. Emotes and victory dances

- Press a key to dance, laugh or wave. Shooting or moving stops it.
- The winner dances on the podium.
- Emotes never change the fight. Others see them in online matches too.

## 4. Game modes

| Mode | How you win |
|---|---|
| Everyone alone | The mode we have now: first to 10 knockouts |
| Team battle | 2 against 2. Knockouts count for the team, and you cannot hurt your partner |
| King of the hill | Hold the middle alone to score one point each second |
| Crown | Carry the crown to score. Everyone hunts you, and it drops when you are knocked out |

## How we build them

- All rules go into `packages/core` with tests, so they also work online later.
- Bots must understand every new thing: take power-ups, use pads, hold the hill, chase the crown.
- Team battle needs 4 fighters, and today a match always has 5. The core must allow both.
