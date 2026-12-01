// Geometría de FastTable, revisión 3280d8d. Reutilización autorizada para Wedding Planner.
export const length = w => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
export const same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < .001;
export const normalizeAngle = a => ((Math.round(a) % 360) + 360) % 360;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function pointInRing({ x, y }, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function projectPoint(p, wall) {
  const dx = wall.end.x - wall.start.x, dy = wall.end.y - wall.start.y, sq = dx * dx + dy * dy;
  const t = sq ? clamp(((p.x - wall.start.x) * dx + (p.y - wall.start.y) * dy) / sq, 0, 1) : 0;
  return { t, dist: Math.hypot(p.x - wall.start.x - dx * t, p.y - wall.start.y - dy * t) };
}

/** Encaja a rejilla y, si hay uno a menos de 18 cm, a un extremo de pared. */
export function snapPoint(point, walls, { grid = .05, vertices = true, exclude = [] } = {}) {
  const r = v => +(Math.round(v / grid) * grid).toFixed(4); // sin ruido de coma flotante en lo guardado
  const snapped = { x: r(point.x), y: r(point.y) };
  if (!vertices) return snapped;
  const ignored = new Set(exclude);
  let best = null, bestDist = .18;
  for (const w of walls) for (const k of ['start', 'end']) {
    if (ignored.has(w.id + ':' + k)) continue;
    const d = Math.hypot(w[k].x - point.x, w[k].y - point.y);
    if (d < bestDist) { best = w[k]; bestDist = d; }
  }
  return best ? { ...best } : snapped;
}

export const rectPolygon = (a, b) => [{ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }, { x: Math.max(a.x, b.x), y: Math.min(a.y, b.y) },
  { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) }, { x: Math.min(a.x, b.x), y: Math.max(a.y, b.y) }];

export function ringArea(r) {
  let s = 0;
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}
export const ringCentroid = r => ({ x: r.reduce((s, p) => s + p.x, 0) / r.length, y: r.reduce((s, p) => s + p.y, 0) / r.length });

/** Zona (la última dibujada gana) que contiene el punto; si ninguna, la de centro más cercano. */
export function zoneAt(zones, p) {
  const poly = zones.filter(z => z.polygon);
  const inside = [...poly].reverse().find(z => pointInRing(p, z.polygon));
  if (inside) return inside;
  const dist = z => { const c = ringCentroid(z.polygon); return Math.hypot(c.x - p.x, c.y - p.y); };
  return [...poly].sort((a, b) => dist(a) - dist(b))[0];
}
