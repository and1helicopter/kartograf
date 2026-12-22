// A single point is a chamber. Connected points form a passage.
// Depth is measured from the local surface and remains editable at each station.
let relocating = false,
  xray = true;
let caveIndex = -1,
  station = -1,
  caveDrawing = false,
  caveClick = null,
  caveDepth = 120,
  caveRadius = 30;
function endCaveEdit() {
  relocating = false;
  caveIndex = station = -1;
  caveDrawing = false;
  caveClick = null;
}
function caveHeight(p) {
  return (
    elev[
      Math.min(N - 1, Math.floor((p.y * N) / 1000)) * N +
        Math.min(N - 1, Math.floor((p.x * N) / 1000))
    ] - p.depth
  );
}
function exportCaves() {
  return active.caves.map((c) => ({
    name: c.name,
    radius_m: c.radius,
    points: c.points.map((p) => ({
      x_m: p.x * meta.km,
      z_m: p.y * meta.km,
      y_m: caveHeight(p),
      depth_m: p.depth,
    })),
  }));
}
function drawCavePlan() {
  ctx.save();
  for (const c of active.caves) {
    const pts = c.points.map((p) => toScreen((p.x * N) / 1000, (p.y * N) / 1000));
    ctx.beginPath();
    pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
    ctx.setLineDash([]);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#3c2927';
    ctx.stroke();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffc884';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffe3ab';
    ctx.strokeStyle = '#392617';
    ctx.lineWidth = 2;
    for (const [x, y] of pts) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(4, (c.radius / mppNow()) * cam.zoom), 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}
function drawCaves3D() {
  if (!T3 || !built) return;
  const {THREE: T, scene} = T3;
  T3.poiGroup.visible = space !== 'caves' && v3.labels;
  if (!T3.caverns) {
    T3.caverns = new T.Group();
    scene.add(T3.caverns);
  }
  const group = T3.caverns;
  disposeGroup(group);
  need3D = true;
  const edit = space === 'caves';
  const through = edit || xray;
  updateOpenings(T, through);
  group.scale.y = vExag();
  const {upm, baseH} = built;
  const overlay = (mesh, order) => {
    if (!through) {
      mesh.material.side = T.BackSide;
      group.add(mesh);
      return;
    }
    mesh.renderOrder = order;
    mesh.material.depthTest = false;
    mesh.material.depthWrite = false;
    mesh.material.transparent = true;
    group.add(mesh);
  };
  drawRoutes({T, edit, through, overlay, baseH, upm});
  clipOverlay3D(group);
}
function commitCave() {
  scheduleSave();
  drawCaves3D();
  renderCavePanel();
}
function selectStation(i, j) {
  relocating = false;
  caveIndex = i;
  station = j;
  caveDrawing = false;
  drawCaves3D();
  renderCavePanel();
}
$('view3d').addEventListener('pointerdown', (e) => {
  caveClick =
    space === 'caves' && e.button === 0 && !e.shiftKey && orbit.ptrs.size === 0
      ? [e.clientX, e.clientY]
      : null;
});
$('view3d').addEventListener('pointerup', (e) => {
  const start = caveClick;
  caveClick = null;
  if (
    !start ||
    Math.hypot(start[0] - e.clientX, start[1] - e.clientY) > 4 ||
    !T3?.terrain ||
    !built ||
    space !== 'caves' ||
    !$('load3d').hidden
  )
    return;
  const r = $('view3d').getBoundingClientRect(),
    rc = new T3.THREE.Raycaster();
  rc.setFromCamera(
    {x: ((e.clientX - r.left) * 2) / r.width - 1, y: 1 - ((e.clientY - r.top) * 2) / r.height},
    T3.camera,
  );
  const hit = rc.intersectObjects(T3.caverns.children.filter((o) => o.userData.station))[0];
  if (hit && !caveDrawing && !relocating) {
    selectStation(...hit.object.userData.station);
    return;
  }
  const ground = terrainHit3D(e.clientX, e.clientY);
  if (!ground) return;
  const p = {
    x: pageCoord((ground[0] / N) * 1000),
    y: pageCoord((ground[1] / N) * 1000),
    depth: caveDepth,
  };
  const list = active.caves;
  pushUndo();
  if (relocating && list[caveIndex]?.points[station]) {
    const pt = list[caveIndex].points[station];
    pt.x = p.x;
    pt.y = p.y;
    relocating = false;
    commitCave();
    return;
  }
  if (!caveDrawing || !list[caveIndex]) {
    caveIndex =
      list.push({name: tr('Пещера') + ' ' + (list.length + 1), radius: caveRadius, points: []}) - 1;
  }
  station = list[caveIndex].points.push(p) - 1;
  caveDrawing = true;
  commitCave();
});
// Keep controls mounted when a field loses focus. A click on the next
// button would otherwise be dropped between pointerdown and pointerup.
function refreshMeasurements(c) {
  scheduleSave();
  drawCaves3D();
  $('station').options[station].text = stationLabel(c.points[station], station);
  if (c.points.length > 1) caveProfile(c);
}
function stationLabel(pt, j) {
  return j + 1 + ' · ' + Math.round(caveHeight(pt)) + ' ' + tr('м');
}
function renderCavePanel() {
  const list = active.caves,
    c = list[caveIndex],
    p = c?.points[station];
  if (!p) endCaveEdit();
  $('workspacePanel').replaceChildren($('cavesPanel').content.cloneNode(true));
  $('caveTop').onclick = () => resetOrbit(true);
  $('caveReset').onclick = () => resetOrbit(false);
  $('caveTitle').hidden = $('stationBox').hidden = !p;
  $('depth').value = p?.depth ?? caveDepth;
  $('radius').value = c?.radius ?? caveRadius;
  $('depth').onchange = (e) => {
    caveDepth = clamp(+e.target.value, 0, 9000);
    e.target.value = caveDepth;
    if (p) {
      pushUndo();
      p.depth = caveDepth;
      refreshMeasurements(c);
    }
  };
  $('radius').onchange = (e) => {
    caveRadius = clamp(+e.target.value, 1, 2000);
    e.target.value = caveRadius;
    if (c) {
      pushUndo();
      c.radius = caveRadius;
      refreshMeasurements(c);
    }
  };
  if (p) bindStation(list, c, p);
  list.forEach((item, i) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.dataset.noi18n = '';
    b.textContent = item.name + ' · ' + item.points.length;
    b.setAttribute('aria-pressed', String(caveIndex === i));
    b.onclick = () => selectStation(i, item.points.length - 1);
    $('caveList').append(b);
  });
}

function hasPortals() {
  return active.caves.some((c) => c.points.some((p) => p.depth === 0));
}
// Openings are visual alpha cutouts. The editable height field stays intact.
function portalMask(g, size) {
  g.fillStyle = '#000';
  for (const c of active.caves)
    for (const p of c.points) {
      if (p.depth !== 0) continue;
      g.beginPath();
      g.arc(
        (p.x * size) / 1000,
        (p.y * size) / 1000,
        Math.max(0.8, (c.radius * size) / (meta.km * 1000)),
        0,
        Math.PI * 2,
      );
      g.fill();
    }
}
$('xray').onchange = () => {
  xray = $('xray').checked;
  drawCaves3D();
};

function updateOpenings(T, through) {
  const terrain = T3.terrainMaterial;
  terrain.alphaMap?.dispose();
  terrain.alphaMap = null;
  if (!through && hasPortals()) {
    const mask = document.createElement('canvas');
    mask.width = mask.height = 2048;
    const g = mask.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 2048, 2048);
    portalMask(g, 2048);
    terrain.alphaMap = new T.CanvasTexture(mask);
  }
  terrain.alphaTest = terrain.alphaMap ? 0.4 : 0;
  terrain.needsUpdate = true;
}

function stationGuide(T, overlay, q, depth) {
  const top = q.clone();
  top.y += depth;
  const guide = new T.Line(
    new T.BufferGeometry().setFromPoints([top, q]),
    new T.LineDashedMaterial({color: 0xffffff, dashSize: 2, gapSize: 1}),
  );
  guide.computeLineDistances();
  overlay(guide, 7);
  const ring = new T.Mesh(
    new T.RingGeometry(5, 6.5, 24),
    new T.MeshBasicMaterial({color: 0xffebbd, side: T.DoubleSide}),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.copy(top);
  overlay(ring, 7);
}

// A portal stands on the displayed ground; stations inside the rock keep the height they are exported
// with.
const stationHeight3D = (p) =>
  p.depth === 0 ? surfaceAt((p.x * N) / 1000, (p.y * N) / 1000) : caveHeight(p);

function drawRoutes({T, edit, through, overlay, baseH, upm}) {
  active.caves.forEach((c, i) => {
    const selected = edit && i === caveIndex;
    const pts = c.points.map(
      (p) => new T.Vector3(p.x - 500, (stationHeight3D(p) - baseH) * upm, p.y - 500),
    );
    const radius = c.radius * upm;
    const color = selected ? 0xffac41 : 0x67dfeb;
    const material = () =>
      through
        ? new T.MeshPhongMaterial({color, emissive: selected ? 0x6a2805 : 0x0a353a})
        : new T.MeshStandardMaterial({color: 0x40352b});
    const pipeRadius = through ? Math.max(radius, edit ? 2.4 : 1.1) : radius;
    pts.forEach((q, j) => {
      const p = c.points[j],
        prev = pts[j - 1];
      if (prev && prev.distanceTo(q) > 0.001) {
        const dir = q.clone().sub(prev);
        const tube = new T.Mesh(
          new T.CylinderGeometry(pipeRadius, pipeRadius, dir.length(), 16),
          material(),
        );
        tube.position.lerpVectors(prev, q, 0.5);
        tube.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
        overlay(tube, 6);
      }
      if (edit) stationGuide(T, overlay, q, p.depth * upm);
      const sphere = new T.Mesh(
        new T.SphereGeometry(through ? Math.max(radius, edit ? 6 : 3) : radius, 18, 12),
        selected && j === station ? new T.MeshBasicMaterial({color: 0xfff4db}) : material(),
      );
      sphere.position.copy(q);
      sphere.userData.station = [i, j];
      overlay(sphere, 8);
    });
  });
}

function bindStation(list, c, p) {
  if (p) {
    $('caveName').value = c.name;
    $('caveName').onchange = (e) => {
      pushUndo();
      c.name = cleanName(e.target.value);
      $('caveList').children[caveIndex].textContent = c.name + ' · ' + c.points.length;
      scheduleSave();
    };
    c.points.forEach((pt, j) => $('station').add(new Option(stationLabel(pt, j), j)));
    $('station').value = station;
    $('station').onchange = (e) => selectStation(caveIndex, +e.target.value);
    $('lowerRoute').hidden = $('profileBox').hidden = c.points.length < 2;
    if (c.points.length > 1) caveProfile(c);
    bindLocation(c, p);
    $('portal').onclick = () => {
      pushUndo();
      p.depth = 0;
      commitCave();
    };
    $('dropStation').onclick = () => {
      pushUndo();
      c.points.splice(station, 1);
      if (!c.points.length) {
        list.splice(caveIndex, 1);
        endCaveEdit();
      } else station = Math.min(station, c.points.length - 1);
      commitCave();
    };
    $('finishCave').textContent = caveDrawing ? 'Завершить маршрут' : 'Продолжить маршрут';
    $('finishCave').onclick = () => {
      relocating = false;
      if (caveDrawing) endCaveEdit();
      else caveDrawing = true;
      drawCaves3D();
      renderCavePanel();
    };
    $('dropCave').onclick = () => {
      pushUndo();
      list.splice(caveIndex, 1);
      endCaveEdit();
      commitCave();
    };
  }
}

function bindLocation(c, p) {
  $('focusStation').onclick = () => {
    if (!built) return;
    Object.assign(orbit, {
      tx: p.x - 500,
      tz: p.y - 500,
      ty: (caveHeight(p) - built.baseH) * built.upm,
      r: clamp((p.depth + c.radius * 10) * built.upm, 35, 800),
    });
    applyOrbit();
  };
  $('movePoint').textContent = relocating ? 'Щёлкните по новому месту' : 'Перенести точку';
  $('movePoint').setAttribute('aria-pressed', String(relocating));
  $('movePoint').onclick = () => {
    relocating = !relocating;
    renderCavePanel();
  };
}
