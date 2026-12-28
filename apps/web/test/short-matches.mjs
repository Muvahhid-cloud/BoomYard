// The real game server, but a match takes only a few seconds
import { RULES } from '@boomyard/core';

RULES.matchTime = 6;
await import('../../server/src/main.ts');
