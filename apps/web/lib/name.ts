import { cleanName } from '@boomyard/core';

const SAVED = 'boomyard-name';

/** The name for online matches, from this device. Empty when there is none. */
export function savedName(): string {
  try {
    return cleanName(localStorage.getItem(SAVED));
  } catch {
    return ''; // storage can be off
  }
}
export function saveName(name: string) {
  try {
    localStorage.setItem(SAVED, cleanName(name));
  } catch {
    /* not important */
  }
}
