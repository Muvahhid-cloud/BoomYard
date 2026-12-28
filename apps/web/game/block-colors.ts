import * as THREE from 'three';

/** The colour of each kind of block. Kind 0 is empty, so its colour is never seen. */
export const COLORS = [
  '#000000',
  '#f0c68c', // light paving
  '#dfa56c', // dark paving
  '#f0592f', // bricks
  '#ffc628', // painted wood
  '#1fb0ab', // tiles
  '#167a7c', // dark tiles
  '#fbeed8', // stone
  '#544a66', // metal
  '#74cc3a', // leaves
  '#cf4527', // crates
].map((c) => new THREE.Color(c));
export const LEAVES = 9;
export const PAVING = [1, 2];
