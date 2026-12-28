# Boomyard

A third-person rocket battle in the browser, with a pixel-style website. Everything you hit falls apart.

- `packages/core`: the rules of the game, in TypeScript, with no graphics
- `apps/web`: the website (Next.js and React)
- `prototype`: the game screen (Three.js), which draws what the core calculates
- `docs`: the plan

```text
npm install         once, before anything else
npm run dev         opens the website at http://localhost:3100
npm test            checks the rules
npm run build       builds the game and the website
npm run test:web    visits the built website in Chrome
npm run types       checks the types
```
