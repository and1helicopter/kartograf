// A check is advisory. Clicking a finding returns to the offending feature, even
// when its overlay was hidden. No document changes during inspection.
function reviewWorld() {
  const box = $('worldReview');
  box.replaceChildren();
  const {towns, plots, rivers, lakes} = exportedLists(); // what is left out does not trouble the game
  const water = exportedLakeLevels(lakes);
  const fallCount = rivers.reduce((n, r) => n + cascades(r, water).length, 0);
  const count = towns.reduce((n, t) => n + t.buildings.length, 0);
  const summary = document.createElement('div');
  summary.className = 'plan-stats';
  for (const [label, value] of [
    ['Зданий', count],
    ['Участков', plots.length],
    ['Русел', rivers.length],
    ['Озёр', lakes.length],
    ['Водопадов', fallCount],
  ]) {
    const q = document.createElement('span');
    q.textContent = tr(label) + ' ';
    const b = document.createElement('b');
    b.textContent = value;
    q.append(b);
    summary.append(q);
  }
  box.append(summary);
  function warning(label, pts, mode) {
    const el = document.createElement('button');
    el.className = 'linkbtn';
    el.textContent = label;
    el.onclick = () => {
      closeModals();
      switchSpace('map');
      setTool(mode);
      openProps();
      if (mode === 'town') {
        const match = towns.find((t) => t.outline === pts);
        if (match) selectTown(match);
      } else revealWater();
      frameFeature(pts, 0.55);
    };
    box.append(el);
  }
  let flooded = 0,
    unsafe = null;
  for (const t of towns) {
    const wet = nearbySegments(
      rivers,
      townBounds(t.outline || t.buildings.flatMap((b) => b.pts)),
      mppNow(),
    );
    for (const b of t.buildings)
      if (
        b.pts.some(
          ([x, y]) =>
            x >= 0 && y >= 0 && x < N && y < N && (!dryGround(x, y, water) || wet(x, y, 0)),
        )
      ) {
        flooded++;
        unsafe ??= t.outline || b.pts;
      }
  }
  if (flooded) warning(`Зданий у воды или в русле · ${flooded}`, unsafe, 'town');
  const dry = lakes.filter((l) => !lakeCover(l));
  if (dry.length) warning(`Озёр без воды · ${dry.length}`, dry[0].pts, 'lake');
  const uphill = rivers.filter((r) => {
    let low = Infinity;
    for (const p of r.pts) {
      if (p[0] < 0 || p[0] >= N || p[1] < 0 || p[1] >= N) continue;
      const h = surfaceHeight(p, water);
      if (h > low + Math.max(2, mppNow() * 0.09)) return true;
      low = Math.min(low, h);
    }
    return false;
  });
  if (uphill.length) warning(`Русел с обратным уклоном · ${uphill.length}`, uphill[0].pts, 'river');
  reviewOmitted(box);
  if (!dry.length && !uphill.length && !flooded) {
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'Проверены затопления зданий, уровни озёр и уклоны русел.';
    box.append(note);
  }
}
