// How every outfit looks. The names and colours come from the core.
import { FIGHTERS, type FighterId } from '@boomyard/core';
// body, dark, trim: main colours. glow: visor and lights. face, hat, back, shoulder: which parts to wear.
export type Look = {
  body: string;
  dark: string;
  trim: string;
  glow: string;
  face: 'eyes' | 'angry' | 'slit' | 'mono' | 'glass';
  hat:
    | 'fin'
    | 'shark'
    | 'kabuto'
    | 'astro'
    | 'tank'
    | 'knight'
    | 'hardhat'
    | 'hood'
    | 'leaf'
    | 'cactus'
    | 'shroom'
    | 'horns'
    | 'crown'
    | 'ice'
    | 'bat'
    | 'pop'
    | 'prop'
    | 'bee'
    | 'chef'
    | 'robot';
  back: 'none' | 'fin' | 'swords' | 'tanks' | 'cape' | 'wings' | 'bugwings';
  shoulder: 'plate' | 'round' | 'layers' | 'spikes';
  /** Colour of a cape or wings */ cloth?: string;
  metal?: boolean;
  stripes?: boolean;
};
const s = (
  body: string,
  dark: string,
  trim: string,
  glow: string,
  face: Look['face'],
  hat: Look['hat'],
  back: Look['back'],
  shoulder: Look['shoulder'],
  more: Pick<Look, 'cloth' | 'metal' | 'stripes'> = {},
): Look => ({ body, dark, trim, glow, face, hat, back, shoulder, ...more });
const LOOKS: Record<FighterId, Look[]> = {
  finn: [
    s('#ff5a2b', '#2f2638', '#fff0d6', '#fff27a', 'eyes', 'fin', 'none', 'plate'),
    s('#4f86ad', '#1d3148', '#eef6f7', '#8ff4ff', 'angry', 'shark', 'fin', 'round'),
    s('#a3202c', '#1c1720', '#f0b429', '#ff5b3a', 'angry', 'kabuto', 'swords', 'layers'),
    s('#f1f0ea', '#59636f', '#ff7a2f', '#ffb52e', 'glass', 'astro', 'tanks', 'round'),
  ],
  tank: [
    s('#25c9c6', '#24303f', '#fff0d6', '#fff27a', 'eyes', 'tank', 'none', 'plate'),
    s('#aab4c2', '#39404f', '#e8c25a', '#7fd4ff', 'slit', 'knight', 'cape', 'layers', {
      cloth: '#2b56c8',
      metal: true,
    }),
    s('#ffc21a', '#25232b', '#f4efe2', '#ff7a1f', 'mono', 'hardhat', 'none', 'plate', { stripes: true }),
    s('#3a2f5c', '#15111f', '#7b5cff', '#b48bff', 'slit', 'hood', 'cape', 'spikes', { cloth: '#231a3d' }),
  ],
  moss: [
    s('#7fd43b', '#2b3a2b', '#fff0d6', '#fff27a', 'eyes', 'leaf', 'none', 'plate'),
    s('#3f9d57', '#23402f', '#f3e2a4', '#ffe15a', 'eyes', 'cactus', 'none', 'spikes'),
    s('#f1dfc3', '#7a4a3a', '#e23b2e', '#9dff6a', 'mono', 'shroom', 'none', 'round'),
    s('#1f8f6b', '#142a2b', '#ffb52e', '#ff6a2b', 'angry', 'horns', 'wings', 'spikes', { cloth: '#ff7a2f' }),
  ],
  duchess: [
    s('#ff5fa2', '#3a2140', '#ffc928', '#fff27a', 'eyes', 'crown', 'none', 'plate'),
    s('#a9dcf5', '#2d4f86', '#ffffff', '#6fe9ff', 'slit', 'ice', 'cape', 'spikes', { cloth: '#e8f8ff' }),
    s('#3b1d2f', '#160d16', '#d8213f', '#ff3352', 'angry', 'bat', 'cape', 'layers', { cloth: '#b3122e' }),
    s('#8a3ffc', '#241340', '#35e6d8', '#ff5fd2', 'glass', 'pop', 'none', 'round'),
  ],
  beans: [
    s('#ffcf1a', '#38301f', '#fff0d6', '#fff27a', 'eyes', 'prop', 'none', 'plate'),
    s('#ffc21a', '#231d18', '#fff3cf', '#ffffff', 'eyes', 'bee', 'bugwings', 'round', {
      stripes: true,
      cloth: '#dff6ff',
    }),
    s('#f7f3ea', '#3b3f4a', '#e2382e', '#ffd84a', 'eyes', 'chef', 'none', 'plate'),
    s('#f0b01e', '#5a3512', '#fff1b0', '#66f0ff', 'mono', 'robot', 'tanks', 'layers', { metal: true }),
  ],
};
/** The look of a skin, always one that exists */
export const lookOf = (id: FighterId, skin: number): Look => LOOKS[id][skin] ?? LOOKS[id][0];
export const colorOf = (id: string) => FIGHTERS.find((f) => f.id === id)?.color ?? '#ffffff';
