/* ================= «Структура», tab «Слои»: the menus of a layer and of the whole list ================= */
/** Beside each other the views are named in the menu; a view that is alone needs no name. */
const SHOW_WORDS = {
  alone: {
    hide: 'Скрыть',
    show: 'Показать',
    isolate: 'Показать только этот слой',
    back: 'Вернуть остальные слои',
  },
  map: {
    hide: 'Скрыть в 2D',
    show: 'Показать в 2D',
    isolate: 'Показать только этот слой в 2D',
    back: 'Вернуть остальные слои в 2D',
  },
  scene: {
    hide: 'Скрыть в 3D',
    show: 'Показать в 3D',
    isolate: 'Показать только этот слой в 3D',
    back: 'Вернуть остальные слои в 3D',
  },
};

function showItems(id, ids) {
  const shown = isPairShown() ? BOTH_VIEWS : [layerView()];
  return shown
    .filter((viewId) => canShowLayer(id, viewId))
    .flatMap((viewId) => {
      const words = SHOW_WORDS[shown.length > 1 ? viewId : 'alone'];
      const isShown = isLayerChosen(id, viewId);
      return [
        {
          label: isShown ? words.hide : words.show,
          run: () => setLayerShown(ids, viewId, !isShown),
        },
        {
          label: words.isolate,
          blocked: layerById(id).isAid ? 'Это способ смотреть, а не часть карты' : '',
          run: () => isolateLayers(ids, viewId),
        },
        isIsolated(viewId) && {label: words.back, run: () => endIsolation(viewId)},
      ];
    })
    .filter(Boolean);
}

/** @returns {MenuItem[]} */
function lookItems(id, ids) {
  const {dimmed} = layerSights.map;
  const isDim = dimmed.has(id);
  const {canDim, views} = layerById(id);
  return [
    {
      label: 'Приглушить на 2D-карте',
      isChecked: isDim,
      isToggle: true,
      blocked: canDim ? '' : 'Этот слой рисуется вместе с рельефом и не бывает бледным',
      run: () =>
        changeLayers(() => {
          for (const one of ids) if (layerById(one).canDim) dimmed[isDim ? 'delete' : 'add'](one);
        }),
    },
    {
      label: 'Видеть сквозь слой',
      blocked: 'Сквозь рельеф видны только туннели: для них есть слой «Туннели сквозь рельеф»',
      run() {},
    },
    {
      label: 'Не связывать с другим видом',
      isChecked: layerLink.apart.has(id),
      isToggle: true,
      blocked: views.length < 2 ? 'Слой есть только в одном виде' : linkItemBlock(),
      run: () => setLayerApart(ids, !layerLink.apart.has(id)),
    },
  ];
}

function layerItems(id) {
  const ids = layersMeant(id);
  const lockable = canLockLayer(id) ? '' : 'В этом слое нет объектов, которые можно изменить';
  return [
    ids.length > 1 ? `Выбрано слоёв: ${ids.length}` : null,
    ...showItems(id, ids),
    '',
    ...lookItems(id, ids),
    '',
    {
      label: 'Запретить правку',
      isChecked: isLayerLocked(id),
      isToggle: true,
      blocked: lockable,
      run: () => setLayersLocked(ids, 'edit', !isLayerLocked(id)),
    },
    {
      label: 'Запретить выбор',
      isChecked: !isLayerPickable(id),
      isToggle: true,
      blocked: lockable,
      run: () => setLayersLocked(ids, 'pick', isLayerPickable(id)),
    },
    '',
    {label: 'К содержимому слоя', run: () => goToLayer(id)},
  ].filter((item) => item !== null);
}

/** What concerns the whole list. */
function layerListItems() {
  const viewId = layerView();
  const {columns, hidesEmpty} = layerListLook;
  return [
    'Столбцы',
    ...Object.entries(LAYER_COLUMNS).map(([id, label]) => ({
      label,
      isChecked: columns.includes(id),
      isToggle: true,
      run: () =>
        setLayerListLook({
          columns: columns.includes(id) ? columns.filter((one) => one !== id) : [...columns, id],
        }),
    })),
    '',
    {
      label: 'Скрывать пустые слои',
      isChecked: hidesEmpty,
      isToggle: true,
      run: () => setLayerListLook({hidesEmpty: !hidesEmpty}),
    },
    {
      label: 'Выбрать все слои',
      run() {
        pickedLayers = new Set(layerRows().map((row) => row.dataset.layer));
        syncLayers();
      },
    },
    {
      label: 'Показать все слои',
      key: shownKey(COMMANDS.get('showAll')),
      blocked: hiddenLayers(viewId).length ? '' : 'Скрытых слоёв нет',
      run: () => showAllLayers(viewId),
    },
  ];
}
