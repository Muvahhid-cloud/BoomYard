// Draws the tiny moving pictures of a knockout message: a rocket, an explosion and a fire. Every one is a row of frames.
type Paint = (frame: number, x: number, y: number) => string | null;

const FRAMES = 8;
const FIRE = ['#a8261d', '#f0471f', '#ff9a1f', '#ffd84a'];
const SMOKE = ['#4a4152', '#6d6275'];

const random = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Paints every frame next to each other and returns the picture as a CSS value */
function row(width: number, height: number, frames: number, paint: Paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width * frames;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  for (let f = 0; f < frames; f++)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const color = paint(f, x, y);
        if (!color) continue;
        c.fillStyle = color;
        c.fillRect(f * width + x, y, 1, 1);
      }
  return `url(${canvas.toDataURL()})`;
}

/** Soft spots that repeat after 16 rows, so the fire can rise forever */
function spots(x: number, y: number) {
  const at = (i: number, j: number) => random(i * 7 + (((j % 4) + 4) % 4) * 53);
  const [i, j] = [Math.floor(x / 3), Math.floor(y / 4)];
  const [fx, fy] = [x / 3 - i, y / 4 - j];
  const top = at(i, j) * (1 - fx) + at(i + 1, j) * fx;
  const bottom = at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}

const fire: Paint = (f, x, y) => {
  const up = (15 - y) / 15;
  const side = Math.abs(x - 6.5) / 7;
  const heat = 1.12 - up * 1.05 - side * side * 1.1 + (spots(x, y + f * 2) - 0.5) * 1.15 * (0.35 + up);
  if (heat < 0.2) return null;
  return FIRE[Math.min(3, Math.floor((heat - 0.2) * 4.6))];
};

const blast: Paint = (f, x, y) => {
  const [dx, dy] = [x - 11.5, y - 11.5];
  const corner = Math.round((Math.atan2(dy, dx) / Math.PI) * 6);
  const far = Math.hypot(dx, dy) + (random(corner + 40) - 0.5) * 4 + (random(x * 3 + y * 29) - 0.5) * 1.5;
  const size = [4, 7.5, 10, 11, 11.5, 11.5, 11.5, 11][f];
  const hole = [0, 0, 0, 3, 6, 8, 9.3, 10.2][f];
  if (far > size || far < hole) return null;
  if (f > 4 || (f > 2 && far > size - 2)) return SMOKE[random(x + y * 31) > 0.5 ? 1 : 0];
  return FIRE[Math.max(0, 3 - Math.floor((far / size) * 3.4 + f * 0.4))];
};

// o orange, r red, w white, d dark, y and f are the flame, which is long in one frame and short in the other
const ROCKET = ['....dd........', '.ffdoooooww...', 'fyyyoooooowrr.', '.ffdoooooww...', '....dd........'];
const ROCKET_COLORS: Record<string, string> = {
  o: '#ff8a1f',
  r: '#e0301e',
  w: '#fff3d6',
  d: '#5b5266',
  y: '#ffd84a',
  f: '#f0471f',
};
const rocket: Paint = (f, x, y) => (f === 1 && x < 2 ? null : (ROCKET_COLORS[ROCKET[y][x]] ?? null));

/** Gives the element the pictures as CSS variables. match.css moves them. */
export function drawKillScene(el: HTMLElement) {
  el.style.setProperty('--fire', row(14, 16, FRAMES, fire));
  el.style.setProperty('--blast', row(24, 24, FRAMES, blast));
  el.style.setProperty('--rocket', row(14, 5, 2, rocket));
}
