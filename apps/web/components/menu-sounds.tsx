'use client';
import { useEffect } from 'react';
import { sound } from '@/game/sound';

const PRESSABLE = 'a, button, label, summary, input, select';
const MOVES = /^(Arrow|Tab|Home|End|Page)/;

/** Small sounds for every key, click and button in the menus. During a fight it stays quiet. */
export function MenuSounds() {
  useEffect(() => {
    const listeners = new AbortController();
    const options = { signal: listeners.signal, capture: true, passive: true };
    const fighting = () => document.querySelector('.arena[data-state="playing"]') !== null;
    const pressable = (target: EventTarget | null) => (target instanceof Element ? target.closest(PRESSABLE) : null);
    let over: Element | null = null;

    const key = (e: KeyboardEvent) => {
      // a held key repeats, and keys like Ctrl do nothing alone
      if (e.repeat || fighting() || ['Control', 'Alt', 'Meta', 'Shift'].includes(e.key)) return;
      sound.start();
      if (MOVES.test(e.key)) sound.menuMove();
      else if (e.key === 'Escape') sound.menuBack();
      else if (e.key === 'Backspace' || e.key === 'Delete') sound.menuKey(-1);
      // a button also gets a click from Enter, so only one of them may sound
      else if (e.key === 'Enter' || e.key === ' ') {
        if (!pressable(document.activeElement)) sound.menuKey();
      } else sound.menuKey();
    };
    const click = (e: MouseEvent) => {
      const what = pressable(e.target);
      if (!what || fighting()) return;
      // a click on a label makes a second click on its input, and arrow keys also "click" the next choice
      if (what instanceof HTMLInputElement && what.type === 'radio' && e.detail === 0) return;
      sound.start();
      if (what.matches('.button')) sound.menuGo();
      else sound.menuPick();
    };
    const hover = (e: PointerEvent) => {
      const what = pressable(e.target);
      if (what === over) return;
      over = what;
      // browsers allow no sound before the first click or key
      if (what && e.pointerType === 'mouse' && !fighting()) sound.menuHover();
    };
    addEventListener('keydown', key, options);
    addEventListener('click', click, options);
    addEventListener('pointerover', hover, options);
    return () => listeners.abort();
  }, []);
  return null;
}
