// A single point is a chamber. Connected points form a passage.
// Depth is measured from the local surface and remains editable at each station.
let relocating = false;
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
      ...(p.radius && {radius_m: p.radius}),
      ...(p.level && {level: p.level}),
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
    for (const [k, [x, y]] of pts.entries()) {
      const radius = c.points[k].radius || c.radius;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(4, (radius / mppNow()) * cam.zoom), 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}
function drawCaves3D() {
  if (!T3 || !built) return;
  const {THREE: T, scene} = T3;
  T3.poiGroup.visible = space !== 'caves' && arePlaceMarksShown() && !WALK.isOn;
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
  if (isEditing && !WALK.isOn)
    active.caves.forEach((c, i) => {
      const {mesh} = BORES.solids.get(boreKey(c));
      mesh.visible = isCaveShown(i);
    });
  else for (const {mesh} of BORES.solids.values()) mesh.visible = true;
  const isXray = isEditing ? !isCaveCut() : isLayerShown('xray', 'scene');
  if ((isEditing || isXray) && !WALK.isOn)
    active.caves.forEach((c, i) => {
      if (isEditing && !isCaveShown(i)) return;
      if (isXray) addXray3D(group, BORES.solids.get(boreKey(c)), isEditing && i === caveIndex);
      if (isEditing) c.points.forEach((_, j) => addStation3D(group, c, i, j));
    });
  if (isEditing && !WALK.isOn) addMeetings3D(group);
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
    !isDrawingPaused() &&
    space === 'caves' &&
    pressAction(e, 'caves') === 'tool' &&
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
    rc = rayThrough3D({
      x: ((e.clientX - r.left) * 2) / r.width - 1,
      y: 1 - ((e.clientY - r.top) * 2) / r.height,
    });
  const hit = rc.intersectObjects(T3.caverns.children.filter((o) => o.userData.station))[0];
  if (hit && !caveDrawing && !relocating) {
    selectStation(...hit.object.userData.station);
    return;
  }
  if (!mayEdit()) return;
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
  const level = pt.level ? ` · ${pt.level}` : '';
  return j + 1 + ' · ' + Math.round(caveHeight(pt)) + ' ' + tr('м') + level;
}
function renderCavePanel() {
  const list = active.caves,
    c = list[caveIndex],
    p = c?.points[station];
  if (!p) endCaveEdit();
  $('workspacePanel').replaceChildren($('cavesPanel').content.cloneNode(true));
  $('caveBox').hidden = !p;
  $('caveNote').hidden = !!p;
  $('finishCave').hidden = !p;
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
  $('caveViews').replaceWith(caveViewControls());
  $('caveMeetings').replaceWith(caveMeetingList());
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
    bindSegment(c, p);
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

/** The radius at this point alone and the name of its level. */
function bindSegment(c, p) {
  const radius = $('stationRadius');
  radius.value = p.radius ?? '';
  radius.placeholder = `${tr('как у маршрута')}: ${c.radius}`;
  radius.onchange = () => {
    const metres = parseFloat(radius.value);
    pushUndo();
    if (Number.isFinite(metres)) p.radius = clamp(metres, 1, 2000);
    else delete p.radius;
    commitCave();
  };
  const level = $('stationLevel');
  level.value = p.level || '';
  level.onchange = () => {
    const name = cleanName(level.value).trim();
    pushUndo();
    if (name) p.level = name;
    else delete p.level;
    commitCave();
  };
  $('insideStation').onclick = () => lookFromInside(c, p);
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
