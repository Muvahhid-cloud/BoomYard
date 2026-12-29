import * as THREE from 'three';

/** The colour of each kind of block in this arena. Kind 0 is empty, so its colour is never seen. */
export const COLORS = Array.from({ length: 11 }, () => new THREE.Color('#000000'));
export const LEAVES = 9;
export const PAVING = [1, 2];
