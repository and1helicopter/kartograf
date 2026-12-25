/* ================= Settings of an object ================= */
/** Settings of the selected object, for the tools «Объект» and «Выбор». */
function poiSettings(parts, binds, add, esc) {
  const p = pois[selectedPoi];
  parts.push(`<div class="field"><label for="poiName">Название</label><input id="poiName" value="${esc(p.name)}" maxlength="60"></div>
        <div class="field"><label for="poiType">Тип</label><select id="poiType">${tabPoiTypes()
          .map(
            (t) =>
              `<option value="${t.id}" ${t.id === p.type ? 'selected' : ''}>${t.name}</option>`,
          )
          .join('')}</select></div>
`);
  if (townMarker(p)) {
    parts.push('<button class="btn" id="townFromPoi">План поселения</button>');
    binds.push(
      () =>
        ($('townFromPoi').onclick = () => {
          setTool('town');
          townClick(p.x, p.y);
        }),
    );
  }
  const pd = POI_DEFAULTS[p.type];
  let armed = true;
  const changed = () => {
    if (armed) {
      pushUndo();
      armed = false;
    }
    needsDraw = true;
    scheduleSave();
    if (view === '3d' && T3) placePois3D();
  };
  const deg = (v) => v + '°';
  if (pd) {
    if ('d' in pd)
      add(
        sliderRow(
          p.type === 'skyisle' ? 'Диаметр' : STRUCT.has(p.type) ? 'Диаметр' : 'Размер',
          'pD',
          20,
          3000,
          10,
          p.d ?? pd.d,
          (v) => fmtLen(v),
          (v) => {
            p.d = v;
            changed();
          },
        ),
      );
    if ('t' in pd)
      add(
        sliderRow(
          'Толщина',
          'pT',
          4,
          200,
          1,
          p.t ?? pd.t,
          (v) => v + ' м',
          (v) => {
            p.t = v;
            changed();
          },
        ),
      );
    if ('az' in pd)
      add(
        sliderRow('Направление', 'pAz', 0, 179, 1, p.az ?? pd.az, deg, (v) => {
          p.az = v;
          changed();
        }),
      );
    if ('tilt' in pd)
      add(
        sliderRow('Наклон', 'pTi', -40, 40, 1, p.tilt ?? pd.tilt, deg, (v) => {
          p.tilt = v;
          changed();
        }),
      );
    if ('arc' in pd)
      add(
        sliderRow('Целая дуга', 'pAr', 30, 360, 5, p.arc ?? pd.arc, deg, (v) => {
          p.arc = v;
          changed();
        }),
      );
    if ('bury' in pd)
      add(
        sliderRow(
          'В земле',
          'pBu',
          0,
          45,
          1,
          p.bury ?? pd.bury,
          (v) => v + '%',
          (v) => {
            p.bury = v;
            changed();
          },
        ),
      );
    if ('alt' in pd)
      add(
        sliderRow(
          'Над землёй',
          'pAl',
          20,
          2000,
          10,
          p.alt ?? pd.alt,
          (v) => fmtLen(v),
          (v) => {
            p.alt = v;
            changed();
          },
        ),
      );
    if ('top' in pd)
      parts.push(
        `<div class="field"><label for="pTop">Наверху</label><select id="pTop">${ISLE_TOPS.map((t) => `<option value="${t.id}" ${t.id === (p.top || pd.top) ? 'selected' : ''}>${t.name}</option>`).join('')}</select></div>`,
      );
    if ('fall' in pd)
      parts.push(
        `<label class="check"><input type="checkbox" id="pFall" ${(p.fall ?? pd.fall) ? 'checked' : ''}> Водопад с края</label>`,
      );
    binds.push(() => {
      if ($('pTop'))
        $('pTop').onchange = (e) => {
          p.top = e.target.value;
          changed();
        };
      if ($('pFall'))
        $('pFall').onchange = (e) => {
          p.fall = e.target.checked;
          changed();
        };
    });
    parts.push(
      `<p class="hint">${STRUCT.has(p.type) ? 'Направление — куда смотрит плоскость кольца (0° — с севера на юг). «Целая дуга» — сколько от кольца уцелело, «В земле» — насколько оно ушло в грунт. В 3D кольцо видно сразу.' : p.type === 'skyisle' ? 'Остров рисуется на карте тенью нужного размера, в 3D — висит на заданной высоте над рельефом.' : 'Размер — площадь, которую займёт объект: в движке под неё отводится место.'}</p>`,
    );
  }
  parts.push(`<button class="btn danger" id="poiDel">Удалить объект</button>`);
  binds.push(() => {
    $('poiName').oninput = (e) => {
      p.name = e.target.value;
      needsDraw = true;
      scheduleSave();
    };
    $('poiType').onchange = (e) => {
      pushUndo();
      p.type = e.target.value;
      for (const [k, v] of Object.entries(POI_DEFAULTS[p.type] || {}))
        if (p[k] === undefined) p[k] = v;
      renderToolBody();
      needsDraw = true;
      scheduleSave();
    };
    $('poiDel').onclick = () => {
      pushUndo();
      pois.splice(selectedPoi, 1);
      selectedPoi = -1;
      renderToolBody();
      needsDraw = true;
      scheduleSave();
    };
  });
}
