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

function fitOpenings(walls, openings) {
  const next = [];
  for (const o of openings) {
    const wall = walls.find(w => w.id === o.wall);
    if (!wall) return { error: "El acceso ha perdido su pared." };
    const margin = o.w / (2 * length(wall));
    if (margin > .5) return { error: "La pared es demasiado corta para el acceso." };
    next.push({ ...o, t: clamp(o.t, margin, 1 - margin) });
  }
  return { openings: next };
}

/** Mueve/ajusta una pared y los extremos unidos a ella como una sola edición atómica. */
export function editWallGeometry(floor, wallId, change) {
  const wall = floor.walls.find(w => w.id === wallId);
  if (!wall) return { error: "Pared inexistente." };
  const oldStart = { ...wall.start }, oldEnd = { ...wall.end };
  let ns = oldStart, ne = oldEnd;
  if (change.kind === 'move') {
    ns = { x: oldStart.x + change.delta.x, y: oldStart.y + change.delta.y };
    ne = { x: oldEnd.x + change.delta.x, y: oldEnd.y + change.delta.y };
  } else if (change.kind === 'start') ns = { ...change.point };
  else if (change.kind === 'end') ne = { ...change.point };
  else if (change.kind === 'length') {
    const cur = length(wall);
    if (!Number.isFinite(change.length) || change.length < .1 || !cur) return { error: "La longitud mínima es 0,10 m." };
    ne = { x: oldStart.x + (oldEnd.x - oldStart.x) * change.length / cur, y: oldStart.y + (oldEnd.y - oldStart.y) * change.length / cur };
  } else return { error: "Cambio de pared desconocido." };
  for (const p of [ns, ne]) if (Math.abs(p.x) > 100 || Math.abs(p.y) > 100) return { error: "La pared queda fuera del plano." };
  const mv = p => same(p, oldStart) ? ns : same(p, oldEnd) ? ne : p;
  const walls = floor.walls.map(w => ({ ...w, start: mv(w.start), end: mv(w.end) }));
  const short = walls.find(w => length(w) < .09999);
  if (short) return { error: short.id === wallId ? "Conserva al menos 0,10 m de pared." : "El cambio colapsaría otra pared conectada." };
  const dup = walls.find((c, i) => walls.slice(0, i).some(o => (same(c.start, o.start) && same(c.end, o.end)) || (same(c.start, o.end) && same(c.end, o.start))));
  if (dup) return { error: "Ya existe una pared en esa posición." };
  const fitted = fitOpenings(walls, floor.openings);
  return fitted.error ? fitted : { walls, openings: fitted.openings };
}

export const zoneKinds={interior:'Interior',garden:'Jardín',terrace:'Terraza',cocktail:'Cóctel',bar:'Barra',dance:'Pista de baile',ceremony:'Ceremonia',children:'Zona infantil'};
export const zoneColors={interior:'#e9dfd3',garden:'#dbe3cf',terrace:'#e5d6c6',cocktail:'#eddcd1',bar:'#e7d3c6',dance:'#ded3e1',ceremony:'#e9ddd5',children:'#e7e1c4'};
export function wallEnds(item){
  if(item.start&&item.end) return {id:item.id,start:item.start,end:item.end};
  const angle=item.angle*Math.PI/180,dx=Math.cos(angle)*item.width/100,dy=Math.sin(angle)*item.width/100;
  return {id:item.id,start:{x:item.x/50-dx,y:item.y/50-dy},end:{x:item.x/50+dx,y:item.y/50+dy}};
}
export function setWallEnds(item,{start,end}){
  const width=length({start,end})*50;
  Object.assign(item,{start,end,x:(start.x+end.x)*25,y:(start.y+end.y)*25,width,angle:normalizeAngle(Math.atan2(end.y-start.y,end.x-start.x)*180/Math.PI)});
}
export function wallJunctions(items){
  const endpoints=[];
  for(const item of items.filter(item=>item.type==='wall')){
    const segment=wallEnds(item);
    for(const point of [segment.start,segment.end]){
      const joint=endpoints.find(value=>same(value,point));
      if(joint){joint.count++;joint.diameter=Math.max(joint.diameter,item.height/50);}
      else endpoints.push({...point,count:1,diameter:item.height/50});
    }
  }
  return endpoints.filter(point=>point.count>=2);
}
