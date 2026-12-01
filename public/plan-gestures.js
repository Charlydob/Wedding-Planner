// Gestos reutilizados de FastTable, revisión 3280d8d.
// Lógica pura de gestos y redimensionado (sin DOM): se prueba con node --test.
import { clamp } from './plan-geometry.js';

/** Umbral (px) entre toque y arrastre: el dedo tiembla más que el ratón. */
export const TAP_PX = { touch: 10, pen: 8, mouse: 5 };
export const isTap = (dx, dy, type = 'mouse') => Math.hypot(dx, dy) < (TAP_PX[type] ?? 5);

/** Registra un dedo nuevo. Un pointerdown primario significa que no hay otros dedos: borra punteros fantasma. */
export function touchDown(touches, e) {
  if (e.isPrimary) touches.clear();
  touches.set(e.pointerId, e);
  return touches.size;
}
export const touchUp = (touches, e) => touches.delete(e.pointerId);

const snap05 = v => Math.round(v / .05) * .05;
export const toLocal = (p, t) => {
  const a = -t.angle * Math.PI / 180, dx = p.x - t.x, dy = p.y - t.y;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
};

/**
 * Estira una mesa por un lado (axis 'w' = derecha, 'd' = abajo) con el lado opuesto fijo.
 * `dl` = desplazamiento del puntero en el eje local. Redonda y taburete mantienen w = d.
 */
export function resizeTable(t, axis, dl) {
  const size = +clamp(snap05(t[axis] + dl), .2, 20).toFixed(2), shift = (size - t[axis]) / 2, a = t.angle * Math.PI / 180;
  const u = axis === 'w' ? [Math.cos(a), Math.sin(a)] : [-Math.sin(a), Math.cos(a)];
  const out = { x: +(t.x + u[0] * shift).toFixed(3), y: +(t.y + u[1] * shift).toFixed(3), w: t.w, d: t.d };
  out[axis] = size;
  if (t.shape === 'round' || t.shape === 'stool') out.w = out.d = size;
  return out;
}

export function bbox(poly) {
  const xs = poly.map(p => p.x), ys = poly.map(p => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Escala todo el polígono desde la esquina opuesta de su caja ('00','10','11','01' = x/y máx.) hasta el puntero. */
export function scalePolygon(poly, corner, pointer, min = .5) {
  const b = bbox(poly), cx = corner[0] === '1' ? b.x1 : b.x0, cy = corner[1] === '1' ? b.y1 : b.y0;
  const ax = corner[0] === '1' ? b.x0 : b.x1, ay = corner[1] === '1' ? b.y0 : b.y1;
  const sgnx = cx >= ax ? 1 : -1, sgny = cy >= ay ? 1 : -1;
  const w = Math.max(b.x1 - b.x0, 1e-9), h = Math.max(b.y1 - b.y0, 1e-9);
  const nw = Math.max(min, (snap05(pointer.x) - ax) * sgnx), nh = Math.max(min, (snap05(pointer.y) - ay) * sgny);
  const sx = nw / w, sy = nh / h;
  return poly.map(p => ({ x: +(ax + (p.x - ax) * sx).toFixed(3), y: +(ay + (p.y - ay) * sy).toFixed(3) }));
}

/** Ancho de hueco que cabe en una pared de `len` m (deja 0,05 m a cada lado); null si ni el mínimo cabe. */
export function fitOpeningWidth(want, len, min) {
  const room = Math.floor((len - .1) * 20) / 20;
  if (room < min) return null;
  return Math.min(want, room);
}
export const MIN_OPENING = { door: .6, window: .4 };
export const CAPTURE = .8; // radio (m) para enganchar puertas y ventanas a la pared más cercana
