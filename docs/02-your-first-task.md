# How the tie-break works

With the same score, the fighter with fewer falls is placed higher. The rule is in `packages/core/src/match.ts`:

```ts
standings(): Fighter[] {
  return [...this.fighters].sort((a, b) => b.score - a.score || a.falls - b.falls);
}
```

- `sort` compares two fighters at a time. A negative number puts `a` first, a positive number puts `b` first.
- `b.score - a.score` puts the **bigger** score first.
- When the scores are equal, that gives 0. `||` then uses the second part.
- `a.falls - b.falls` is the other way round, so the **smaller** number of falls comes first.
- `[...this.fighters]` makes a copy, because `sort` changes the list it works on.
- The rule is in the core, so the server and every screen always agree on who won.

Try it: swap `a.falls - b.falls` to `b.falls - a.falls`, run `npm test`, and see which test catches it. Then change it back.
