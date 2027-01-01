/* ================= Areas: a range of heights on the map and in 3D, and numbers about an area ================= */
// The range is a part of the area and not a volume: on the 2D map the ground inside it that lies between the two heights is
// hatched, and in 3D walls stand along the outline from the lower height to the upper one.

const RANGE_PICTURE = 512; // pixels of one picture at most
/** @type {WeakMap<object, {key: string, image: HTMLCanvasElement, box: number[]}>} */
const rangePictures = new WeakMap();

const areasWithRange = (viewId) => recordsLeftIn('zones', viewId).filter(({range}) => range);

/* ---------- on the 2D map ---------- */

/** A hatch over the cells of the right height, within the box of the area. */
function rangePicture(area) {
  const {x0, y0, x1, y1} = areaShape(area);
  const box = [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0))];
  box.push(Math.min(N, Math.ceil(x1)) - box[0], Math.min(N, Math.ceil(y1)) - box[1]);
  const colour = ruleValue(area, 'colour');
  const key = [editVer, N, ...box, ...area.range, colour].join();
  const known = rangePictures.get(area);
  if (known?.key === key) return known;
  const [left, top, width, height] = box;
  if (width <= 0 || height <= 0) return null;
  const scale = Math.min(4, RANGE_PICTURE / Math.max(width, height));
  const image = document.createElement('canvas');
  image.width = Math.max(1, Math.round(width * scale));
  image.height = Math.max(1, Math.round(height * scale));
  paintRange(image, {left, top, width, height}, area.range, hex(colour));
  const picture = {key, image, box};
  rangePictures.set(area, picture);
  return picture;
}
function paintRange(image, {left, top, width, height}, [from, to], [red, green, blue]) {
  const context = image.getContext('2d');
  const pixels = context.createImageData(image.width, image.height);
  const {data} = pixels;
  for (let y = 0; y < image.height; y++) {
    const row = Math.min(N - 1, top + Math.floor((y * height) / image.height)) * N;
    for (let x = 0; x < image.width; x++) {
      const h = elev[row + Math.min(N - 1, left + Math.floor((x * width) / image.width))];
      if (h < from || h > to) continue;
      const at = (y * image.width + x) * 4;
      data[at] = red;
      data[at + 1] = green;
      data[at + 2] = blue;
      data[at + 3] = (x + y) % 8 < 3 ? 190 : 70;
    }
  }
  context.putImageData(pixels, 0, 0);
}

function drawAreaRanges() {
  // a picture for a file shows the map and not this aid
  if (hasFixedLayers || !isLayerShown('zonesOn', 'map')) return;
  for (const area of areasWithRange('map')) {
    const picture = rangePicture(area);
    if (!picture) continue;
    const [left, top, width, height] = picture.box;
    ctx.save();
    ctx.beginPath();
    for (const ring of ringsOfShape(area)) {
      ring.forEach((point, k) => ctx[k ? 'lineTo' : 'moveTo'](...toScreen(...point)));
      ctx.closePath();
    }
    ctx.clip('evenodd');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(picture.image, ...toScreen(left, top), width * cam.zoom, height * cam.zoom);
    ctx.restore();
  }
}

/* ---------- in 3D ---------- */

/** @type {?{group: object, scene: object, key: string}} */
let ranges3D = null;

const rangeKey3D = (areas) =>
  JSON.stringify([
    ...[active.id, N, vExag(), built.upm, built.baseH],
    areas.map((area) => [area.pts, area.holes, area.range, ruleValue(area, 'colour')]),
  ]);

/** Called before a picture is drawn; does nothing while the areas and the scale are the same. */
function layoutRanges3D() {
  if (!built || !T3) return;
  const isShown = space !== 'caves' && isLayerShown('rangesOn', 'scene');
  const areas = isShown ? areasWithRange('scene') : [];
  if (!areas.length && !ranges3D) return;
  if (ranges3D?.scene !== T3.scene) {
    ranges3D = {group: new T3.THREE.Group(), scene: T3.scene, key: ''};
    T3.scene.add(ranges3D.group);
  }
  const key = rangeKey3D(areas);
  if (key === ranges3D.key) return;
  ranges3D.key = key;
  for (const part of [...ranges3D.group.children]) {
    part.geometry.dispose();
    part.material.dispose();
    ranges3D.group.remove(part);
  }
  for (const area of areas) addRange3D(area);
}
function addRange3D(area) {
  const {THREE} = T3;
  const [low, high] = area.range.map((h) => (h - built.baseH) * built.upm * vExag());
  const color = new THREE.Color(ruleValue(area, 'colour'));
  const place = ([x, y], height) => [(x / N - 0.5) * 1000, height, (y / N - 0.5) * 1000];
  for (const ring of ringsOfShape(area)) {
    const closed = [...ring, ring[0]];
    const walls = closed.slice(1).flatMap((to, k) => {
      const from = closed[k];
      const [a, b, c, d] = [place(from, low), place(to, low), place(to, high), place(from, high)];
      return [...a, ...b, ...c, ...a, ...c, ...d];
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(walls, 3));
    const wall = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        ...{color, side: THREE.DoubleSide, transparent: true, opacity: 0.24},
        ...{depthWrite: false, fog: false},
      }),
    );
    wall.renderOrder = 7;
    ranges3D.group.add(wall);
    for (const height of [low, high]) {
      const edge = new THREE.BufferGeometry();
      const points = closed.flatMap((point) => place(point, height));
      edge.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      const line = new THREE.Line(edge, new THREE.LineBasicMaterial({color, fog: false}));
      line.renderOrder = 8;
      ranges3D.group.add(line);
    }
  }
}
function followRanges3D() {
  if (T3 && built && isSceneShown() && (ranges3D?.key || zones.some(({range}) => range)))
    need3D = true;
}

/* ---------- a range in hand ---------- */

/** @param {?number[]} range null: none */
function setAreaRange(records, range) {
  const good = range && isHeightRange(range);
  if (range && !good) {
    showBlock(null, {
      reason: `Нижняя высота должна быть меньше верхней, обе от −${H_MAX} до ${H_MAX} м`,
    });
    renderToolBody();
    return;
  }
  changeRefs(
    records.map((record) => areaRef(record)),
    {
      ...{action: 'range', value: String(range), label: 'Изменить', done: 'Диапазон изменён'},
      isHarmless: true,
      apply(free) {
        for (const {record} of free) {
          if (range) record.range = [...range];
          else delete record.range;
        }
      },
    },
  );
  followRanges3D();
}

/* ---------- numbers ---------- */

const MAX_BIOME_SAMPLES = 200000;
/** @type {WeakMap<object, {key: string, numbers: object}>} */
const areaNumbers = new WeakMap();

/** Calls back for every stretch of cells of a row whose middles lie inside. @param {(from: number, to: number) => void} visit */
function visitCells(area, visit) {
  const rings = ringsOfShape(area);
  const {y0, y1} = areaShape(area);
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(N, Math.ceil(y1)); y++) {
    const level = y + 0.5;
    const crossings = [];
    for (const ring of rings)
      for (let k = 0; k < ring.length; k++) {
        const [a, b] = [ring[k], ring[(k + 1) % ring.length]];
        if (a[1] > level !== b[1] > level)
          crossings.push(a[0] + ((b[0] - a[0]) * (level - a[1])) / (b[1] - a[1]));
      }
    crossings.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil(crossings[k] - 0.5));
      const to = Math.min(N, Math.ceil(crossings[k + 1] - 0.5));
      if (to > from) visit(y * N + from, y * N + to);
    }
  }
}

/** Heights of every cell inside; biomes of every cell or, in a very large area, of evenly spread ones. */
function numbersOfArea(area) {
  const key = [editVer, N, JSON.stringify([area.pts, area.holes, area.range || null])].join();
  const known = areaNumbers.get(area);
  if (known?.key === key) return known.numbers;
  const [low, high] = area.range || [0, 0];
  const stretches = [];
  let [count, sum, least, most, inRange] = [0, 0, Infinity, -Infinity, 0];
  visitCells(area, (from, to) => {
    stretches.push([from, to]);
    count += to - from;
    for (let i = from; i < to; i++) {
      const h = elev[i];
      sum += h;
      if (h < least) least = h;
      if (h > most) most = h;
      if (h >= low && h <= high) inRange++;
    }
  });
  const step = Math.max(1, Math.ceil(count / MAX_BIOME_SAMPLES));
  const biomes = new Map();
  let samples = 0;
  for (const [from, to] of stretches)
    for (let i = from + ((step - (from % step)) % step); i < to; i += step) {
      const kind = resolvedBiome(i); // 0 under the sea and in lakes
      const name = kind ? BIOMES[kind].name : 'Вода';
      biomes.set(name, (biomes.get(name) || 0) + 1);
      samples++;
    }
  const shares = [...biomes]
    .map(([name, cells]) => [name, cells / samples])
    .sort((a, b) => b[1] - a[1]);
  const numbers = {
    count,
    mean: sum / (count || 1),
    least,
    most,
    inRange: inRange / (count || 1),
    shares,
  };
  areaNumbers.set(area, {key, numbers});
  return numbers;
}

const percentText = (share) => (share < 0.005 ? '< 1 %' : `${Math.round(share * 100)} %`);
const perimeterOf = (area) =>
  ringsOfShape(area).reduce((sum, ring) => sum + lineLength([...ring, ring[0]]), 0);

/** @returns {{list: string, count: number}[]} objects with a point inside */
const objectsInArea = (area) =>
  Object.entries(objectLists())
    .filter(([list]) => list !== 'zones')
    .map(([list, records]) => ({
      list,
      count: records.filter((record) =>
        objectPlaces(list, record).some(([x, y]) => isInArea(x, y, area)),
      ).length,
    }))
    .filter(({count}) => count);

/** @returns {[string, string][]} rows of the section «Сведения» */
function areaFactsInNumbers(area) {
  const {count, mean, least, most, inRange, shares} = numbersOfArea(area);
  const metres = (h) => `${Math.round(h)} м`;
  return [
    ['Площадь', fmtArea(shapeSize(area) * mppNow() ** 2)],
    ['Периметр', fmtLen(perimeterOf(area))],
    count > 0 && ['Высоты', `${metres(least)} … ${metres(most)}`],
    count > 0 && ['Средняя высота', metres(mean)],
    area.range && count > 0 && ['В диапазоне высот', percentText(inRange)],
    ...shares.slice(0, 6).map(([name, share]) => [name, percentText(share)]),
    ...objectsInArea(area).map(({list, count: number}) => [
      OBJECT_KINDS[list].many,
      String(number),
    ]),
  ].filter(Boolean);
}
