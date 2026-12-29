import { cleanArena, type ArenaChoice } from '@boomyard/core';

const SAVED = 'boomyard-arena';

/** The arena this player picked last time, on this device */
export function savedArena(): ArenaChoice {
  try {
    return cleanArena(localStorage.getItem(SAVED));
  } catch {
    return 'random'; // storage can be off
  }
}
export function saveArena(arena: ArenaChoice) {
  try {
    localStorage.setItem(SAVED, arena);
  } catch {
    /* not important */
  }
}
