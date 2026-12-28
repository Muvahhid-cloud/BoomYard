# Boomyard: architecture plan

Status: steps 1 to 3 are done. You can play against bots inside the website. The online game has not been started.

## 1. What we are building

A pixel-style website with a third-person rocket shooter. Five players fight on a floating arena made of blocks. Rockets destroy the blocks, and new guns fall from the sky in random places.

The first online version must let people on different computers:

1. open the site and play as a guest,
2. join a match by quick match or a four-letter room code,
3. play a full match, with bots filling empty places,
4. see the result and the ranking.

Not in the first version: chat, friends list, payments, a phone app, more arenas.

## 2. Rules

- A match has 5 fighters and lasts 3 minutes. The first to 10 knockouts wins, or the best score when time ends. With the same score, fewer falls wins.
- Everyone has 100 health and a Boomer launcher that never runs out.
- A random gun drops every 4 to 7 seconds. A coloured light shows where it lands. At most 6 wait on the ground.
- A random power-up drops every 9 to 14 seconds, and at most 2 wait on the ground. Shield: takes the next 60 damage. Jetpack: hold jump to fly, with 3 seconds of fuel. Double: rockets hurt twice as much for 8 seconds. Magnet: pulls power-ups, and guns while you hold the Boomer, from 14 blocks away for 12 seconds. You can have several at once, and a knockout takes them away.
- Special guns have limited shots. After that you are back to the Boomer.
- Blocks that nothing holds up any more fall down.
- Red barrels explode when hit, can set each other off, and come back after 25 seconds.
- Hearts heal 50 health and come back after 15 seconds.
- In the last 45 seconds, or when someone is 2 knockouts from winning, the arena falls away from the edge in five steps. Each step warns 3 seconds before.
- Bots have three levels: easy, normal and hard. They press the same buttons as a person.
- There are 5 fighters with 4 skins each. Skins only change the look, never the strength.
- Your own rockets hurt you less, so rocket jumps are possible.
- Falling off the arena costs a point, unless someone pushed you in the last 5 seconds. Then they get the knockout.

## 3. The main parts

```mermaid
flowchart LR
  A[Player browsers] <-- live connection --> G[Game server]
  A -- pages --> W[Website]
  W --> D[(Database)]
  G --> D
```

| Part | Job | Technology |
|---|---|---|
| Website | Home, lobby, ranking, login | Next.js, React, TypeScript, CSS |
| Game screen | Draws the 3D world, reads the controls | Three.js |
| Game server | Runs every match, matchmaking, bots | Node.js, TypeScript, WebSockets |
| Game core | Movement, rockets, damage, drops | One shared TypeScript package with no graphics |
| Database | Players, matches, ranking | PostgreSQL |

The game core runs in both places: on the server as the truth, and in the browser so your own movement feels instant.

## 4. The most important rule: the server decides

The browser only sends controls, such as "forward, looking this way, fire". It never sends "I hit Tank" or "I have 100 health". The server moves everyone, flies the rockets, breaks the blocks, chooses the drops and counts the score. This stops most cheating.

## 5. How it stays smooth on slow internet

This is the hardest part of the project, and the best part to talk about in an interview.

| Problem | Solution |
|---|---|
| Waiting for the server makes your own movement feel late | The browser moves you at once, then corrects itself if the server disagrees (prediction) |
| Other players would jump around | They are drawn a tiny moment in the past, moving smoothly between two known positions (interpolation) |
| Sending the whole arena is too much data | Send only the blocks each explosion removed |
| Someone joins late | Send the arena once in full, then only the changes |

Starting targets, to be measured and changed if needed: the match moves 60 times a second and the server sends 20 updates a second.

Rockets help us here. They fly slowly enough to see, so small delays are much less unfair than with instant bullets.

**Measured on 29 December 2026:** with about 170 ms of uneven delay, running and jumping need no correction at all. Each player receives about 7 KB per second (29 KB before compression). Twenty full rooms use about 4% of one processor core.

How the parts work (`packages/core/src/online.ts` and `apps/server/src/room.ts`):

- Every tick, the browser numbers its controls, moves your fighter at once, and sends the controls. The server uses them in the same order and answers with the last number it used. The browser then takes the server's position and repeats only the newer controls.
- The server uses at most one control per tick on average, so sending more does not make anyone faster.
- Your rocket appears at once and flies a bit slower until it meets the real one.

## 6. Live messages

| From browser to server | Meaning |
|---|---|
| `join` | Quick match, a new private room, or a room code. A secret token gives an old place back |
| `input` | Numbered controls: move, look, jump, dash, fire |

| From server to browser | Meaning |
|---|---|
| `welcome` | Your fighter, the arena, everyone in the match. Also sent when a new match starts |
| `snap` | 20 times a second: positions, health, what happened, and the last control number it used |
| `roster` | Somebody joined or left |
| `problem` | Why you cannot play: unknown code, full room, old version |

Every message is checked before use. Impossible values, too many messages and too many connections are rejected.

**Rooms:** five places. Bots fight in the empty ones, and a person who joins takes over a bot. When a connection is lost, a bot plays for you and your place waits for 60 seconds. If your fighter is already taken, you get a free one. After a match, the next one starts by itself 12 seconds later.

## 7. Accounts and database

| Table | Main columns |
|---|---|
| `players` | name, password hash, points, wins, matches |
| `sessions` | hash of the login token, player, end date |
| `matches` | id, number of people, end time |
| `match_players` | match, player, fighter, place, knockouts, falls, points change |
| `attempts` | counts logins, against guessing passwords |
| `own_key` | the private key of the website |

**How points get into the database**

1. You log in on the website. Before a match, it gives your browser a signed ticket with your name, good for two minutes.
2. The game server checks the signature, so nobody can play as somebody else.
3. After a quick match, the game server sends the places to the website, also signed.
4. The website saves the match and all points in one transaction. The same result can arrive twice, but it counts only once.

Only the website can reach the database. Each server signs with its own private key (Ed25519) and shows its public key at `/key` and `/api/key`. A public key can check signatures but not make them, so there is no shared secret to copy or to lose.

**Points:** everybody starts with 1200. The places bring +16, +8, +2, -6 and -12, and every signed-in player behind you brings 4 more. Private rooms do not count, because friends could let each other win. You must play at least half of the match yourself.

**Safety**

- Passwords are saved with scrypt, which is slow on purpose. Login tokens are saved only as hashes.
- The login cookie cannot be read by scripts, and too many wrong tries are stopped.
- We save no email. That means less personal data, but a lost password cannot be reset.
- Everybody can delete their account, with all of its matches.

## 8. Folders

```text
apps/web/app          pages: home, lobby, ranking and match
apps/web/components   parts used by several pages
apps/web/game         the game screen: camera, controls, fighters, effects, sound
apps/server           live game server: rooms, connections, checks
packages/core         movement, rockets, damage, drops, bots
docs                  this plan and later decisions
```

## 9. Steps

Extra ideas for the game itself are in [03-game-ideas.md](03-game-ideas.md).

Each step ends with something that works and is saved to GitHub.

| # | Step | Done when |
|---|---|---|
| 1 | Game core, taken out of the preview (done) | Tests cover damage, drops, gun ammo and score, without any graphics |
| 2 | Website (done) | Home, lobby and ranking work on phone and desktop |
| 3 | Game in the website, against bots (done) | It plays like the preview, inside the real website |
| 4 | Live server and room codes (done) | Two browsers move and fight in the same arena |
| 5 | Smooth online play (done) | It still feels good with 150 ms of added delay |
| 6 | Quick match, bots in empty places, reconnecting (done) | A page refresh does not end your match |
| 7 | Login, saved matches, ranking (built) | Points stay after a restart |
| 8 | Put it online (done) | A public link works from two different networks |

## 10. Testing

- **Core:** automatic tests, with fixed random numbers so every run is the same.
- **Server:** fake players join, fight, cheat, disconnect and return.
- **Website:** a real browser opens every page and plays, on phone and desktop sizes.
- **Phones:** the lobby works upright, and matches are played sideways with a thumb on each side.
- All tests run on GitHub after every change.

## 11. Risks

| Risk | What we do |
|---|---|
| Online movement is much harder than a turn-based game | Get two players walking first (step 4), then make it smooth (step 5) |
| Weak laptops and phones | The game already lowers its picture quality when it runs slowly. Test on real devices early. |
| Nobody online | Bots fill the empty places |
| Hosting cost | A live server must stay awake. Compare prices before step 8. |

## 12. Decisions to approve

1. The look and feel of the preview.
2. Five players in each match, with bots filling empty places.
3. The name Boomyard.
