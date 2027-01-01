/* ================= «Растительность»: every number of a biome or of a zone ================= */

const TREE_NAMES = ['Хвойные', 'Лиственные', 'Пальмы', 'Акации'];
/** `part`: shown in percent; `own`: what a zone without the number uses */
const VEG_FIELDS = [
  {key: 'perHa', name: 'Деревьев на гектар', most: 500},
  {key: 'share', name: 'Породы, доли', isShare: true},
  {key: 'sMin', name: 'Наименьший размер, ×', least: 0.1, most: 5, own: 0.75},
  {key: 'sMax', name: 'Наибольший размер, ×', least: 0.1, most: 5, own: 1.15},
  {key: 'grass', name: 'Трава, %', most: 100, isPart: true},
  {key: 'bush', name: 'Кусты, %', most: 100, isPart: true},
];
/** 'biome:<id>' or 'zone:<place in the list>' */
let vegPlace = 'biome:taiga';

function vegetationSection() {
  return foldedSection('vegbio', 'Настроить биом или зону', () => {
    const places = [
      ...BIOMES.slice(1).map(({id, name}) => [`biome:${id}`, name]),
      ...vegZones.map(({name}, k) => [`zone:${k}`, `${tr('Зона')}: ${name}`]),
    ];
    if (!places.some(([key]) => key === vegPlace)) vegPlace = places[0][0];
    const choice = choiceRow('vegPlace', 'Где растёт', places, vegPlace, (key) => {
      vegPlace = key;
      renderToolBody();
    });
    for (const option of choice.querySelectorAll('option'))
      if (option.value.startsWith('zone:')) option.dataset.noi18n = '';
    return [
      hintLine(
        'Биом задаёт растительность по умолчанию. Зона, обведённая на карте, заменяет её внутри себя.',
      ),
      choice,
      ...VEG_FIELDS.map(vegetationField),
    ];
  });
}

/** @returns {{values: object, changed: object, change: (key: string, value: any) => void}} */
function vegetationInHand() {
  const [kind, id] = vegPlace.split(':');
  if (kind === 'zone') {
    const zone = vegZones[+id];
    return {
      values: zone,
      changed: {},
      change(key, value) {
        if (!mayChangeRecord('vegZones', zone)) return;
        pushUndo();
        zone[key] = value;
      },
    };
  }
  return {
    values: vegOfBiome(id),
    changed: vegBiome[id] || {},
    change(key, value) {
      pushUndo();
      const next = {...vegBiome[id]};
      const usual = (VEG_DEFAULTS[id] || VEG_DEFAULTS.glacier)[key];
      if (value === undefined || JSON.stringify(value) === JSON.stringify(usual)) delete next[key];
      else next[key] = value;
      if (Object.keys(next).length) vegBiome[id] = next;
      else delete vegBiome[id];
    },
  };
}
function changeVegetation(key, value) {
  vegetationInHand().change(key, value);
  saveActive();
  needsDraw = true;
  if (isSceneShown()) build3D(true);
  scheduleSave();
  renderToolBody();
}

function vegetationField({key, name, least = 0, most, isPart, isShare, own}) {
  const {values, changed} = vegetationInHand();
  const isChanged = Object.hasOwn(changed, key);
  const title = isChanged ? `${tr(name)} · ${tr('изменено')}` : tr(name);
  const number = (value, change, top = most) => {
    const input = document.createElement('input');
    Object.assign(input, {type: 'number', min: least, max: top, step: 'any'});
    input.value = +value.toFixed(3);
    input.onchange = () => {
      const next = parseFloat(input.value);
      if (Number.isFinite(next)) change(clamp(next, least, top));
      else renderToolBody();
    };
    return input;
  };
  const box = makeElement('div', 'vegfield');
  if (isShare) {
    const head = makeElement('span', 'vegfield-title', title);
    head.dataset.noi18n = '';
    box.append(head);
    values.share.forEach((share, k) => {
      const input = number(
        share * 100,
        (next) =>
          changeVegetation(
            'share',
            values.share.map((v, i) => (i === k ? next / 100 : v)),
          ),
        100,
      );
      box.append(labelledField(`veg-share-${k}`, `${tr(TREE_NAMES[k])}, %`, input, true));
    });
  } else {
    const scale = isPart ? 100 : 1;
    const input = number((values[key] ?? own) * scale, (next) =>
      changeVegetation(key, next / scale),
    );
    box.append(labelledField(`veg-${key}`, title, input, true));
  }
  if (isChanged)
    box.append(
      cardButton(`vegReset-${key}`, 'Вернуть', () => changeVegetation(key, undefined), {
        title: 'Вернуть обычное значение биома',
      }),
    );
  return box;
}
