/* ================= Roads: a hard stretch — bridge, detour or tunnel — and places where roads meet ================= */
const BRIDGE_BANK_M = 4; // of dry land at each end of a bridge
const HARD_GAP_M = 60; // hard places closer than this are one
const OVER_CLEAR_M = 5; // under a bridge over another road
const LEAST_COVER_M = 3; // of rock over a tunnel

/** @typedef {{from: number, to: number, kind: 'water'|'steep'}} HardStretch metres along the road */

/** Where a road goes over water or is steeper than it may be. @returns {HardStretch[]} */
function hardStretches(road) {
  const samples = roadSamples(road);
  const box = townBounds(road.pts);
  const isRiver = nearbySegments(rivers, box, mppNow());
  const hard = samples.map(({at, ground, s, grade, isHeld}, k) => {
    if (isHeld) return '';
    if (!dryGround(...at) || isRiver(...at, 0)) return 'water';
    const other = samples[Math.min(samples.length - 1, k + Math.ceil(10 / (0.7 * mppNow())))];
    const step = other.s - s;
    return step > 1 && (Math.abs(other.ground - ground) / step) * 100 > grade * 1.5 ? 'steep' : '';
  });
  const found = [];
  samples.forEach(({s}, k) => {
    if (!hard[k]) return;
    const last = found.at(-1);
    if (last && s - last.to < HARD_GAP_M) {
      last.to = s;
      if (hard[k] === 'water') last.kind = 'water';
    } else found.push({from: s, to: s, kind: hard[k]});
  });
  const end = samples.at(-1).s;
  return found
    .map(({from, to, kind}) => ({
      kind,
      from: Math.max(0, from - BRIDGE_BANK_M),
      to: Math.min(end, to + Math.max(BRIDGE_BANK_M, 0.7 * mppNow() * 2)),
    }))
    .filter(({from, to}) => to - from > 1);
}
/** The stretches between neighbouring points, for a person who knows better. */
const pointStretches = (road) =>
  (road.ctrl ? placesOf(ctrlCells(road)) : []).slice(1).map((place, k, all) => {
    const before = k ? all[k - 1] : road.pts[0];
    return {from: metresAlong(road.pts, before), to: metresAlong(road.pts, place), kind: 'points'};
  });

/**
 * @typedef {{kind: 'bridge'|'detour'|'tunnel', length: number, grade: number, moved: number, block: string, way: number[][]}} CrossingWay
 */
/** The three ways over a stretch, with what each of them costs. @returns {CrossingWay[]} */
function crossingWays(road, {from, to}) {
  const mpp = mppNow();
  const part = partOfLine(road.pts, from, to);
  const [a, b] = [part[0], part.at(-1)];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) * mpp;
  const heightAt = ([x, y]) => mapGroundAt(x - 0.5, y - 0.5);
  const grade = (Math.abs(heightAt(a) - heightAt(b)) / (length || 1)) * 100;
  const {grade: limit} = profileOf(road);
  const detour = roadOverRelief(a, b, {grade: limit, isDry: true});
  const radius = tunnelRadius(road);
  return [
    {
      ...{kind: 'bridge', way: [a, b], length, grade, moved: 0},
      block: length < 2 ? 'Слишком коротко' : '',
    },
    detour
      ? {...{kind: 'detour', way: detour, block: ''}, ...detourCost(road, detour, limit)}
      : {
          ...{kind: 'detour', way: [a, b], length: 0, grade: 0, moved: 0},
          block: 'Посуху обойти нельзя',
        },
    {
      ...{kind: 'tunnel', way: [a, b], length, grade, moved: Math.PI * radius * radius * length},
      block: tunnelBlock(a, b, radius),
    },
  ];
}
function detourCost(road, way, grade) {
  const plan = planRoadBed({width: road.width, pts: way, profile: {kind: 'level', grade, rise: 0}});
  return {length: plan.length, grade: plan.grade, moved: plan.cut + plan.fill};
}
const tunnelRadius = ({width}) => Math.max(3, width / 2 + 1.5);
/** Places inside a tunnel: their depth under the ground. */
function tunnelStations(a, b) {
  const metres = Math.hypot(b[0] - a[0], b[1] - a[1]) * mppNow();
  const count = clamp(Math.ceil(metres / 40), 2, 30);
  const heightAt = ([x, y]) =>
    elev[clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1)];
  const [low, high] = [heightAt(a), heightAt(b)];
  return Array.from({length: count + 1}, (_, k) => {
    const t = k / count;
    const at = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
    return {at, depth: heightAt(at) - lerp(low, high, t)};
  });
}
function tunnelBlock(a, b, radius) {
  const inside = tunnelStations(a, b).slice(1, -1);
  if (inside.some(({at}) => !dryGround(...at))) return 'Под водой тоннель не строится';
  const deepest = Math.max(...inside.map(({depth}) => depth));
  return deepest < radius + LEAST_COVER_M ? 'Над тоннелем не хватает земли' : '';
}

/* ---------- choosing one ---------- */

/** Puts another way between two places of a road; own values go to the nearest new points. */
function replaceStretch(road, {from, to}, way) {
  const end = metresOfLine(road.pts);
  const head = from > 0.01 ? partOfLine(road.pts, 0, from).slice(0, -1) : [];
  const tail = to < end - 0.01 ? partOfLine(road.pts, to, end).slice(1) : [];
  const own = road.ctrl
    ? ctrlCells(road).filter(({r, g}) => r !== undefined || g !== undefined)
    : [];
  road.pts = cleanPts([...head, ...way, ...tail], 0.01);
  delete road.isStraight;
  withPoints(road, 0.6);
  for (const {x, y, r, g} of own) {
    const near = road.ctrl
      .map((point) => ({point, away: Math.hypot(point.u * N - x, point.v * N - y)}))
      .sort((p, q) => p.away - q.away)[0].point;
    if (r !== undefined) near.r = r;
    if (g !== undefined) near.g = g;
  }
}
/** @param {HardStretch} stretch @param {CrossingWay} chosen */
function buildCrossing(road, stretch, {kind, way, block}) {
  if (block) {
    showBlock(null, {reason: block});
    return;
  }
  if (!mayEdit() || !mayChangeRecord('roads', road)) return;
  if (kind === 'tunnel' && !mayChangeLayers(['xray'])) return;
  pushUndo();
  replaceStretch(road, stretch, way);
  dropLostSpans(road);
  if (kind !== 'detour')
    road.spans = [...(road.spans || []), {kind, pts: way.map((place) => place.map(roundCell))}];
  if (kind === 'tunnel') digRoadTunnel(road, way);
  objectPreview = null;
  roadsChanged();
  if (kind === 'tunnel' && isSceneShown() && T3) drawCaves3D();
  toast(
    {
      bridge: 'Мост построен',
      detour: 'Объезд проложен. Землю под ним меняет раздел «Профиль»',
      tunnel: 'Тоннель проложен. Его маршрут появился в пещерах',
    }[kind],
  );
}
/** The bore is an ordinary route of the caves: it is seen, walked and exported as they are. */
function digRoadTunnel(road, [a, b]) {
  const toCave = (v) => +((v * 1000) / N).toFixed(4);
  const stations = tunnelStations(a, b);
  active.caves.push({
    name: `${tr('Тоннель')} ${active.caves.length + 1}`,
    radius: roundMetres(tunnelRadius(road)),
    points: stations.map(({at: [x, y], depth}, k) => ({
      ...{x: toCave(x), y: toCave(y)},
      depth: k && k < stations.length - 1 ? roundMetres(Math.max(0.1, depth - 1)) : 0,
    })),
  });
}
function dropSpan(road, span) {
  if (!mayEdit() || !mayChangeRecord('roads', road)) return;
  pushUndo();
  road.spans = road.spans.filter((one) => one !== span);
  if (!road.spans.length) delete road.spans;
  roadsChanged();
  if (span.kind === 'tunnel')
    toast('Дорога снова идёт по земле. Маршрут тоннеля остался в пещерах: удалите его там');
}

/* ---------- where roads meet ---------- */

/** @typedef {{at: number[], s: number, other: RoadRecord, kind: ''|'level'|'over'|'under'}} RoadMeeting */
const isOnSpan = ({pts, spans}, at) =>
  (spans || []).some(
    ({pts: [a, ...rest]}) => nearestOnLine([a, ...rest], at).away * mppNow() < 1,
  ) && nearestOnLine(pts, at).away * mppNow() < 2;

/** Places where a road crosses the others. @returns {RoadMeeting[]} */
function roadMeetings(road) {
  const found = [];
  const box = townBounds(road.pts);
  for (const other of roads) {
    if (other === road) continue;
    const far = townBounds(other.pts);
    if (far.x0 > box.x1 || far.x1 < box.x0 || far.y0 > box.y1 || far.y1 < box.y0) continue;
    for (let k = 1; k < road.pts.length; k++)
      for (let n = 1; n < other.pts.length; n++) {
        const at = meetingOf(road.pts[k - 1], road.pts[k], other.pts[n - 1], other.pts[n]);
        if (!at || found.some((one) => Math.hypot(one.at[0] - at[0], one.at[1] - at[1]) < 1e-3))
          continue;
        const isJoined = (road.joins || []).some(
          (one) => Math.hypot(one[0] - at[0], one[1] - at[1]) * mppNow() < 1,
        );
        const kind = isOnSpan(road, at)
          ? 'over'
          : isOnSpan(other, at)
            ? 'under'
            : isJoined
              ? 'level'
              : '';
        found.push({at, s: metresAlong(road.pts, at), other, kind});
      }
  }
  return found.sort((a, b) => a.s - b.s);
}
/** @returns {?number[]} where two stretches cross or touch */
function meetingOf(a, b, c, d) {
  const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const det = rx * sy - ry * sx;
  if (Math.abs(det) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / det;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + rx * t, a[1] + ry * t] : null;
}
/** «Перекрёсток» or «На разных уровнях» for one meeting. */
function setMeeting(road, {at, s}, isOver) {
  if (!mayEdit() || !mayChangeRecord('roads', road)) return;
  const end = metresOfLine(road.pts);
  const {grade} = profileOf(road);
  const reach = (OVER_CLEAR_M / (grade / 100)) * 1.2;
  if (isOver && Math.min(s, end - s) < 15) {
    showBlock(null, {reason: 'Дорога здесь кончается: для моста нужен подъезд с обеих сторон'});
    return;
  }
  pushUndo();
  const mpp = mppNow();
  const isHere = (place) => Math.hypot(place[0] - at[0], place[1] - at[1]) * mpp < 1;
  road.joins = (road.joins || []).filter((place) => !isHere(place));
  road.spans = (road.spans || []).filter(({pts}) => nearestOnLine(pts, at).away * mpp >= 1);
  if (isOver) {
    const pts = partOfLine(road.pts, Math.max(0, s - reach), Math.min(end, s + reach));
    road.spans.push({
      ...{kind: 'bridge', clear: OVER_CLEAR_M},
      pts: pts.map((place) => place.map(roundCell)),
    });
  } else road.joins.push(at.map(roundCell));
  for (const field of ['joins', 'spans']) if (!road[field].length) delete road[field];
  roadsChanged();
}
