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
  T3.poiGroup.visible = space !== 'caves' && v3.labels && !WALK.isOn;
  if (!T3.caverns) {
    T3.caverns = new T.Group();
    scene.add(T3.caverns);
  }
  const group = T3.caverns;
  // tubes are kept from one time to the next
  for (const child of [...group.children])
    if (child.userData.isTunnel || child.userData.isKept) {
      group.remove(child);
      if (child.userData.isKept) child.material.dispose();
    }
  disposeGroup(group);
  need3D = true;
  digBores(group);
  group.scale.y = vExag();
  const isEditing = space === 'caves';
  if ((isEditing || xray) && !WALK.isOn)
    active.caves.forEach((c, i) => {
      addXray3D(group, BORES.solids.get(boreKey(c)), isEditing && i === caveIndex);
      if (isEditing) c.points.forEach((_, j) => addStation3D(group, c, i, j));
    });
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
    !WALK.isAiming &&
    !WALK.isOn &&
    space === 'caves' &&
    e.button === 0 &&
    !e.shiftKey &&
    orbit.ptrs.size === 0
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
/** What the dock offers: a hint before the first point, then the route being drawn or the chosen one. */
function syncCaveDock(point) {
  $('caveNote').hidden = !!point;
  $('finishCave').hidden = !point;
  const count = active.caves.length;
  $('caveRoutes').hidden = !count;
  $('caveRoutes').textContent = `Маршрутов: ${count}`;
}
$('caveRoutes').onclick = () => openInspector(true, {isFocused: true});
function renderCavePanel() {
  const list = active.caves,
    c = list[caveIndex],
    p = c?.points[station];
  if (!p) endCaveEdit();
  $('workspacePanel').replaceChildren($('cavesPanel').content.cloneNode(true));
  $('caveWalk').onclick = askForWalk;
  $('caveTop').onclick = () => resetOrbit(true);
  $('caveReset').onclick = () => resetOrbit(false);
  $('caveBox').hidden = !p;
  syncCaveDock(p);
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

$('xray').onchange = () => {
  xray = $('xray').checked;
  drawCaves3D();
};

// A portal stands on the displayed ground; stations inside the rock keep the height they are exported
// with.
const stationHeight3D = (p) =>
  p.depth === 0 ? surfaceAt((p.x * N) / 1000, (p.y * N) / 1000) : caveHeight(p);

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
