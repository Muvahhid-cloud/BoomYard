# Boomyard

An online third-person rocket battle in the browser. Every wall you hit falls apart, new guns and power-ups fall from the sky, and bots fill the empty places.

**[Play it here](https://boomyard-eta.vercel.app)**. The free game server sleeps when nobody plays, so the first online match can take a minute to start.

![A match in Boomyard](docs/new-labels-and-cubes.png)

## What is inside

- **Online matches** for five players, with quick match and private rooms with a four-letter code
- **The server decides everything.** Browsers only send which buttons are pressed.
- **Smooth on slow internet:** your own fighter moves at once and is corrected by the server, and other players are drawn between two known positions
- **Reconnecting:** after a refresh or a lost connection you get your place back, and a bot plays meanwhile
- **One set of rules** for the server, the browser and the bots, tested without graphics
- Five fighters with four skins each, six launchers, four power-ups, and an arena that breaks block by block
- Works on phones, held sideways

## How it is built

| Folder | Job | Technology |
|---|---|---|
| `packages/core` | The rules: movement, rockets, damage, drops, bots, and the messages between browser and server | TypeScript |
| `apps/server` | The live server: rooms, connections, checks | Node.js, WebSockets |
| `apps/web` | The website | Next.js, React |
| `apps/web/game` | The game screen, which draws what the rules calculate | Three.js |

The plan, with the reasons behind it, is in [docs/01-architecture.md](docs/01-architecture.md).

## Run it

You need Node.js 24.

```text
npm install
npm run dev         starts the website (http://localhost:3100) and the game server (port 3200)
```

Checks:

```text
npm test            the rules
npm run test:server online play with fake players, bad internet and cheaters
npm run build       builds the website and the game
npm run test:web    visits the built website in Chrome and plays matches
npm run types       checks the types
npm run format      tidies the code
npm run media       makes the pixel pictures and the trailer again
```

## Put it online

1. **Game server on Render:** choose New, then Blueprint, and pick this repository. [render.yaml](render.yaml) has the settings.
2. **Website on Vercel:** import this repository, choose `apps/web` as the root directory, and add `GAME_SERVER` with the server's address, like `wss://boomyard-server.onrender.com`.
3. Put the website's address into `ORIGINS` in [render.yaml](render.yaml). Then only this website can connect.
