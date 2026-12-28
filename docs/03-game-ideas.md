# Game ideas we want to build

Chosen on 28 December 2026. The picture quality comes first, then this list from top to bottom.

## 1. Power-ups

They fall from the sky like the guns, with their own colour of light.

| Power-up | What it does (first numbers, to be tested) |
|---|---|
| Shield | Takes the next 60 damage |
| Jetpack | Hold jump to fly, with 3 seconds of fuel |
| Double damage | Your rockets hurt twice as much for 8 seconds |
| Magnet | Pulls guns that are close to you, for 12 seconds |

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
