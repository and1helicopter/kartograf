/* ================= Icons of groups and commands: a coloured set and a line set ================= */
// A picture is a few layers divided by «|»: a letter of the palette and a path in a 24 × 24 box. A letter alone fills
// the path, a letter after «-» strokes it. The line set draws the same shapes as outlines, unless the page already has
// a line icon for the command.
const ICON_COLOURS = {
  o: '#e07b39',
  b: '#2f86c9',
  a: '#79bfe6',
  g: '#4aa35a',
  d: '#237043',
  n: '#8a5a3b',
  r: '#d04a35',
  y: '#f0ab2c',
  t: '#12968b',
  v: '#7b5ec6',
  s: '#6d7f8c',
  l: '#c9d5da',
  c: '#dcb274',
};
const RIBBON_ICONS = {
  // groups
  edit: 'b M5 2l14 9-6 1.500 3.500 6.500-3 1.500-3.500-6.500L5 18z',
  relief:
    'n M1 20L8 7l4 6 3-4 8 11z|o M8 7l4 6-1.500 7H1z|l M8 7l-2.500 4.600 2.500 1.200 2-2.300z',
  water:
    'b M12 2c4 5 7 8.500 7 12.500a7 7 0 01-14 0C5 10.500 8 7 12 2z|a M9 13c-1 3 .5 5 3 5.500-4 0-5-3-3-5.500z',
  nature: 'n M10.500 17h3v5h-3z|d M12 1l6 9H6z|g M12 6l8 12H4z',
  caves: 'n M2 21Q2 5 12 4t10 17z|s M7 21q0-9 5-10 5 1 5 10z',
  objects: 'c M5 10h14v11H5z|r M1 11L12 2l11 9-2 1.500L12 6l-9 6.500z|n M10 14h4v7h-4z',
  towns: 'r M5 3h14l-3 4 3 4H5z|-n M5 2v20',
  roads:
    's M8 2h8l5 20H3z|y M11.200 4h1.600l.2 3h-2zM11 10h2l.3 4h-2.600zM10.500 17h3l.3 4h-3.600z',
  areas: 'v M2 6l6-3 8 3 6-3v15l-6 3-8-3-6 3z|l M8 3l8 3v15l-8-3z',
  display: 't M12 2l11 6-11 6L1 8z|a M4 12l8 4.500 8-4.500 3 1.500-11 6-11-6z',
  instruments:
    '-s M3 6h18M3 12h18M3 18h18|o M7 3.500h3v5H7z|b M14 9.500h3v5h-3z|t M6 15.500h3v5H6z',
  generate:
    'y M12 1l3.200 7.200 7.800.9-5.800 5.300 1.600 7.700L12 18.200 5.200 22.100l1.600-7.700L1 9.100l7.800-.9z',
  skLand:
    'g M3 14c-1-5 3-10 9-10s9 3 9 8-5 8-10 7-7-1-8-5z|c M7 14c0-3 3-5 6-5s4 2 4 4-3 4-6 3.500S7 16 7 14z',
  skForms: 'n M1 19L8 6l4 6 3-4 8 11z|-o M4 22h16',
  skLines: '-b M4 3c6 3-1 9 4 12s3 5 3 6|-n M20 3c-5 4 0 8-3 11s-2 4-2 7',
  skMarks: 'r M12 22S5 15 5 9a7 7 0 0114 0c0 6-7 13-7 13z|l M12 6a3 3 0 100 6 3 3 0 000-6z',
  signs: 'v M3 4h13l5 5v11H3z|l M7 16l3-6 2 3 1.500-2L17 16z',
  paper: 'c M5 2h11l4 4v16H5z|n M8 9h9v1.500H8zM8 13h9v1.500H8zM8 17h6v1.500H8z',
  // models that can be placed
  modelHouse: 'c M4 11h16v10H4z|r M2 12L8 4h8l6 8z|n M10 15h4v6h-4z',
  modelTower: 's M7 8h10v13H7z|l M5 3h3v2h2V3h4v2h2V3h3v6H5z|n M11 14h2v4h-2z',
  modelWall: 's M1 10h22v10H1z|l M1 6h4v4H1zM7.500 6h4v4h-4zM13 6h4v4h-4zM19 6h4v4h-4z',
  modelGate: 's M2 7h20v14H2z|n M8 21v-6a4 4 0 018 0v6z|l M2 3h4v4H2zM10 3h4v4h-4zM18 3h4v4h-4z',
  modelRock: 's M2 20l3-10 6-5 7 3 4 12z|l M5 10l6-5 2 6-5 3z',
  // «Правка»
  select: 'b M5 2l14 9-6 1.500 3.500 6.500-3 1.500-3.500-6.500L5 18z',
  erase: 'r M13 3l8 8-9 9H7l-5-5z|l M6.500 9.500l8 8L12 20H7l-5-5z',
  grouping: 'b M3 3h9v9H3z|o M12 12h9v9h-9z|-s M9 15v3m6-12h3',
  marquee: '-b M3 3h5M11 3h4M18 3h3v3M21 9v4M21 16v5h-5M13 21H9M6 21H3v-5M3 13V9|o M8 8h8v8H8z',
  lasso:
    '-b M12 4C5 4 2 8 3 11s7 5 12 4 7-5 6-7-4-4-9-4|-o M9 15c-3 0-4 3-2 4s4-1 2-4M7 19c0 2-1 3-3 3',
  objectTree:
    '-s M5 3v17h4M5 9h4M5 14h4|g M11 1.500h10v4H11z|b M11 7h10v4H11z|o M11 12.500h10v4H11zM11 18h10v4H11z',
  isolate: 't M12 2l11 6-11 6L1 8z|-s M4 14l8 4 8-4M4 19l8 4 8-4',
  showAll: 'b M1 12q11-14 22 0-11 14-22 0z|l M12 8a4 4 0 100 8 4 4 0 000-8z',
  hideSelected: 'l M1 12q11-14 22 0-11 14-22 0z|-r M4 3l16 18',
  sightSets: 'b M1 9q8-10 16 0-8 10-16 0z|o M11 15h12v2H11zM11 19h12v2H11z',
  locking: 'y M5 10h14v11H5z|-s M8 10V7a4 4 0 018 0v3',
  pickSets: 'b M3 3h11v11H3z|o M10 10h11v11H10z|a M10 10h4v4h-4z',
  batch: 'l M7 3h14v5H7z|a M5 9h14v5H5z|b M3 15h14v6H3z',
  macro: 'r M12 5a7 7 0 100 14 7 7 0 000-14z|l M12 9a3 3 0 100 6 3 3 0 000-6z',
  versions: '-b M4 5v5h5M4.500 10a8 8 0 111 7|-o M12 8v5l3 2',
  // «Рельеф»
  raise: 'n M1 21l7-10 4 5 3-3 8 8z|o M8 11l4 5-1 5H1z|t M15 1l5 6h-3.500v4h-3V7H10z',
  terrain: 'b M1 17h7v4H1z|c M7 14h5v7H7z|g M11 10h6v11h-6z|n M16 5h7v16h-7z',
  flatten: 'g M1 21l5-9h12l5 9z|n M6 12h12v2.500H5z|t M12 9L8 4.500h2.500V1h3v3.500H16z',
  smooth: 'g M1 21v-6c4-7 7-7 11-3s7 3 11 0v9z|-t M3 8c4-6 6-6 10-2s5 3 8 1',
  ridge: 'n M0 21l4-9 3 3 4-10 4 8 3-4 6 12z|l M11 5l2 4-2 2-2-1z|o M11 5l4 8-2 8H7l0-6z',
  terrace:
    'n M1 21v-4h6v-5h6V7h5V3h5v18z|o M1 17h6v1.500H1zM7 12h6v1.500H7zM13 7h5v1.500h-5zM18 3h5v1.500h-5z',
  terrainLayers: 'n M1 21L8 11l4 4 3-3 8 9z|-o M3 9l9-4 9 4M6 5l6-3 6 3',
  terrainOps: 'n M1 21l7-9 4 4 3-3 8 8z|-o M2 4h12M18 4h4M2 8h4M10 8h12|o M14 2h4v4h-4zM6 6h4v4H6z',
  recalcOps: 'n M1 21l7-8 4 4 3-3 8 7z|-o M6 9a6 6 0 0111-3M18 3v4h-4',
  mask: '-s M3 4h18v16H3z|v M12 7a5 5 0 010 10z|-v M12 7a5 5 0 000 10',
  erode: 'n M1 21V7l6 2 5 3 5 2 6 1v6z|-a M7 3v3M12 5v4M17 7v4|-b M5 10l4 5 1 6',
  rough: 'v M1 21v-6l3-4 2 4 3-7 3 6 3-8 3 7 2-3 3 5v6z|s M1 21v-3h22v3z',
  peak: 'n M2 21L12 2l10 19z|l M12 2l3.500 6.600L13 11l-1.500-2-2.700 1.500L8 9.500z',
  rock: 's M2 21l3-10 5-6 5 2 4 6 3 8z|l M10 5l5 2-2 6-5-1z',
  cliff: 'g M1 5h12v4H1z|n M1 9h12l3 12H1z|o M16 21h7v-3h-7.800z',
  crest: 'n M1 20l6-11 4 5 4-9 8 15z|-o M7 9l4 5 4-9|r M5.500 7.500h3v3h-3zM13.500 3.500h3v3h-3z',
  canyon: 'n M1 5h7l3 14H1zM16 5h7v14H13z|b M10.500 14h3l-.5 7h-2z',
  stamp: 'n M9 2h6l-1 8h-4z|o M4 11h16v5H4z|s M3 18h18v3H3z',
  clone: 'a M3 3h12v12H3z|b M9 9h12v12H9z',
  profileTool: '-s M3 3v18h18|t M5 19v-5l4-6 4 5 3-3 4 9z',
  reliefMaker:
    'n M1 21l7-11 4 5 3-3 6 9z|y M18 1l1.500 3.500L23 6l-3.500 1.500L18 11l-1.500-3.500L13 6l3.500-1.500z',
  // «Вода»
  river: 'g M1 3h22v18H1z|b M9 3h6c-1 6 4 7 2 11-1 3-3 4-3 7H7c0-5 4-6 4-9S7 8 9 3z',
  lake: 'g M12 3c7 0 11 4 11 9s-4 9-11 9S1 17 1 12s4-9 11-9z|b M12 7c5 0 7 2 7 5s-2 5-7 5-7-2-7-5 2-5 7-5z',
  runoff: '-b M4 3c0 6 7 5 8 11m8-11c0 6-7 5-8 11v7M12 3v11|a M9 19h6v3H9z',
  falls: 'n M1 5h9v16H1z|b M10 5h9v13h-9z|a M8 17h14v4H8z|-l M13 8v7m3-6v7',
  sea: 'b M1 9c3-3 5-3 7 0s5 3 7 0 5-3 8 0v12H1z|-a M3 15c3-2 4-2 6 0s4 2 6 0 4-2 6 0',
  spring: 'n M2 21l5-9h10l5 9z|-b M12 14V6M12 7q-5-5-7 0M12 7q5-5 7 0',
  swamp: 'd M1 15h22v6H1z|-g M6 15V6M9 15V3M17 15V7|n M8 3h2v5H8z|a M12 17h8v1.500h-8z',
  shore: 'b M1 3h22v7c-4 3-7-2-11 1s-7 3-11 1z|c M1 12c4 2 7 2 11-1s7 2 11-1v11H1z',
  reservoir: 'b M1 8h11v13H1z|s M12 4h4l4 17h-8z|a M1 8h11v3H1z',
  // «Природа»
  biome:
    'y M2 12A10 10 0 0112 2v10z|g M12 2a10 10 0 0110 10H12z|b M12 12h10a10 10 0 01-10 10z|c M2 12h10v10A10 10 0 012 12z',
  veg: 'n M6.500 16h3v6h-3zM16 17h2.500v5H16z|d M8 2l6 14H2z|g M17 7l5.500 11H12z',
  materials:
    'c M12 2l11 5-11 5L1 7z|g M1 11l11 5 11-5v2.500l-11 5-11-5z|s M1 16l11 5 11-5v1.500l-11 5-11-5z',
  stones: 's M2 20l2-7 5-3 5 3 1 7z|l M13 20l1-5 4-2 4 3 1 4z|n M9 10l3-5 4 1 1 5-3 2z',
  climate: 'y M9 4a5 5 0 100 10A5 5 0 009 4z|a M8 20a4 4 0 010-8 6 6 0 0111 1 3.500 3.500 0 010 7z',
  wind: '-t M2 8h12a3 3 0 10-3-3M2 12h17a3 3 0 11-3 3M2 16h8a3 3 0 11-3 3',
  snow: '-b M12 2v20M3.500 7l17 10M20.500 7l-17 10M9 4l3 3 3-3M9 20l3-3 3 3',
  resources: 'v M6 3h12l4 6-10 12L2 9z|a M8 9h8l-4 12z|l M6 3h12l-2 6H8z',
  // «Пещеры»
  volumeBrush: 'n M12 9a7 7 0 100 13 7 7 0 000-13z|o M13 9L20 1l3 3-8 7z',
  groundWater: 'n M1 4h22v7H1z|b M1 14c4-3 7 3 11 0s7 0 11 0v7H1z',
  caveRock: 's M2 8l8-5 12 4-2 12-11 3-7-6z|l M10 3l12 4-9 5z',
  formations:
    'n M1 2h22v3H1zM1 19h22v3H1z|c M4 5h4l-2 7zM11 5h4l-2 9zM17 5h3l-1.500 5zM8 19h4l-2-6zM15 19h4l-2-7z',
  // «Объекты», «Поселения», «Пути», «Области»
  poi: 'r M12 22S4 15 4 9a8 8 0 0116 0c0 6-8 13-8 13z|l M12 5.500a3.500 3.500 0 100 7 3.500 3.500 0 000-7z',
  library: 'r M3 3h5v18H3z|y M9 5h4v16H9z|t M14 4l4-1 4 17-4 1z',
  linked: '-b M10 14a4 4 0 006 0l4-4a4 4 0 00-6-6l-1 1|-o M14 10a4 4 0 00-6 0l-4 4a4 4 0 006 6l1-1',
  cutaway: 'c M3 10l9-7v18H3z|r M1 11l11-9v4L3 13z|-s M15 3v18M18 6h3M18 11h3M18 16h3',
  overlaps: 'c M2 3h13v13H2z|o M9 9h13v12H9z|r M9 9h6v7H9z',
  placement:
    '-t M3 3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M3 8V3|g M8 8h3v3H8zM13 8h3v3h-3zM8 13h3v3H8zM13 13h3v3h-3z',
  town: 'c M2 10h8v11H2zM13 12h9v9h-9z|r M1 11l5-6 5 6zM12 13l5.500-6 5.500 6z|n M5 16h2v5H5zM16 17h3v4h-3z',
  plot: 'c M4 6l8-3 8 4-2 13-13 1z|-n M4 6l8-3 8 4-2 13-13 1zM8 9l7 8',
  proposals:
    'y M12 2a7 7 0 00-4 12.500V17h8v-2.500A7 7 0 0012 2z|s M8.500 18h7v1.500h-7zM10 20.500h4V22h-4z',
  district: 'c M2 3h9v8H2z|o M13 3h9v5h-9z|a M13 10h9v11h-9z|g M2 13h9v8H2z',
  quarter: '-s M3 3h18v18H3z|r M6 6h5v5H6zM13 6h5v5h-5zM6 13h5v5H6z|g M13 13h5v5h-5z',
  streets: 'l M2 2h20v20H2z|s M9 2h4v20H9zM2 10h20v4H2z',
  squares: 'c M12 2l10 10-10 10L2 12z|b M12 8a4 4 0 100 8 4 4 0 000-8z',
  walls: 's M2 6h4v3h4V6h4v3h4V6h4v15H2z|n M9 21v-5a3 3 0 016 0v5z',
  greenery:
    'g M7 4a5 5 0 100 10A5 5 0 007 4zM17 6a4.500 4.500 0 100 9 4.500 4.500 0 000-9z|n M6 12h2v9H6zM16 13h2v8h-2z',
  road: 'g M1 4h22v17H1z|s M9 4h6l5 17H4z|l M11.300 6h1.400l.2 3h-1.800zM11 11h2l.2 4h-2.400zM10.700 17h2.600l.2 4h-3z',
  railway: '-n M4 6h16M3.500 11h17M3 16h18M2.500 21h19|-s M8 2L6 22M16 2l2 20',
  crossing:
    's M9 1h6v22H9zM1 9h22v6H1z|y M11.300 3h1.400v4h-1.400zM11.300 17h1.400v4h-1.400zM3 11.300h4v1.400H3zM17 11.300h4v1.400h-4z',
  bridge: 'b M1 17h22v4H1z|n M1 8h22v3H1z|-n M3 11v8M21 11v8M5 19q7-14 14 0',
  roadTunnel: 'n M1 21V11Q12-3 23 11v10z|s M6 21v-7a6 6 0 0112 0v7z|y M11.300 17h1.400v4h-1.400z',
  levelCrossing: '-r M4 4l16 9M20 4L4 13|-s M12 9v13M7 22h10',
  route:
    '-b M6 18c10 1-2-10 12-11|r M18 3a3.500 3.500 0 100 7 3.500 3.500 0 000-7z|g M6 14.500a3.500 3.500 0 100 7 3.500 3.500 0 000-7z',
  region: 'g M2 5l6-2 7 3 7-2v14l-7 3-7-3-6 2z|-v M6 7h11v11H6z',
  zone: 'v M3 7l8-4 10 3-1 12-9 3-9-5z|l M8 9l5-2 4 2-1 6-5 2-4-3z',
  places: 'b M12 2a10 10 0 100 20 10 10 0 000-20z|g M5 7l6-3 3 4-4 4-4 1-2-3zM13 13l6-1-3 7-3-1z',
  areasPanel: '-s M3 3h18v18H3z|b M3 3h18v4H3z|o M6 10h6v4H6z|g M10 16h8v3h-8z',
  surroundings: 's M1 3h22v18H1z|g M7 7h10v10H7z|-o M7 7h10v10H7z',
  placeBack: 'b M12 2a10 10 0 100 20 10 10 0 000-20z|l M13 6v4h5v4h-5v4l-7-6z',
  hierarchy: 'o M8 2h8v6H8z|b M1 16h7v6H1zM9 16h6v6H9zM16 16h7v6h-7z|-s M12 8v8M4.500 16v-4h15v4',
  outlines:
    'b M9 3a7 7 0 100 14A7 7 0 009 3z|y M15 8a7 7 0 100 14 7 7 0 000-14z|g M15 8q-6 2-6 9 7 0 7-7 0-1-1-2z',
  // «Отображение»
  layers: 't M12 2l11 6-11 6L1 8z|a M4 12l8 4.500 8-4.500 3 1.500-11 6-11-6z',
  viewMap: 'g M2 4h20v16H2z|b M2 14c5-3 8 3 12-1s5 0 8-1v8H2z|n M9 11l4-6 4 6z',
  viewRelief: 'l M2 4h20v16H2z|s M12 7l7 13h-9z|-s M5 20l7-13 7 13',
  viewHeight: 'b M2 17h20v4H2z|g M2 12h20v5H2z|y M2 7h20v5H2z|r M2 3h20v4H2z',
  viewBiome: 'd M2 4h10v8H2z|y M12 4h10v6H12z|g M2 12h10v8H2z|b M12 10h10v10H12z',
  mapStyle:
    'c M12 2C5 2 1 7 1 12s5 10 10 10c3 0 2-3 1-4s0-3 2-3h4c3 0 5-2 5-5 0-5-5-8-11-8z|r M7 7a2 2 0 100 4 2 2 0 000-4z|b M13 5a2 2 0 100 4 2 2 0 000-4z|g M6 13a2 2 0 100 4 2 2 0 000-4z',
  reference: 'l M2 4h20v16H2z|y M7 7a2 2 0 100 4 2 2 0 000-4z|g M2 20l6-7 4 3 5-7 5 7v4z',
  look3d: 'g M12 2l10 5-10 5L2 7z|n M2 7l10 5v10L2 17z|o M22 7l-10 5v10l10-5z',
  analysis: '-s M3 3v18h18|b M6 13h3v6H6zM11 9h3v10h-3z|o M16 5h3v14h-3z',
  lookSlope: 'n M1 21L21 4v17z|-o M4 12h6M4 12l2-2m-2 2l2 2',
  lookWarmth: 'l M9 3h5v11h-5z|r M11.500 12a5 5 0 100 10 5 5 0 000-10zM10.500 7h2v8h-2z',
  guides: '-t M8 2v20M2 8h20|l M11 11h11v11H11z',
  // «Инструменты», «Генерация»
  walk: 'b M13 1.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z|-b M12 8l-1 7 4 3 1 4M11 15l-4 6M8 12l4-4 3 3 3 1',
  camera: 's M2 7h14v11H2z|b M16 11l6-4v11l-6-4z|a M6 10h6v5H6z',
  flight: 'b M2 13l20-9-7 17-4-6z|a M11 15l11-11-13 9z',
  compareMap: 's M2 4h20v16H2z|l M4 6h7v12H4z|g M13 6h7v12h-7z|-r M12 2v20',
  pairView: 's M2 4h20v16H2z|a M4 6h7v12H4z|g M13 6h7v12h-7z',
  view2d: 'a M3 4l6-2 6 2 6-2v18l-6 2-6-2-6 2z|g M9 6l6 2v9l-6-2z',
  view3d: 'a M12 2l9 5-9 5-9-5z|b M3 7l9 5v10l-9-5z|t M21 7l-9 5v10l9-5z',
  crossEdit: '-t M3 8h13M12 4l4 4-4 4|-o M21 16H8M12 12l-4 4 4 4',
  linkViews: '-t M10 14l4-4M8 11l-3 3a4 4 0 005 5l3-3M16 13l3-3a4 4 0 00-5-5l-3 3',
  lockView: 'y M5 11h14v10H5z|-s M8 11V8a4 4 0 018 0v3',
  detachView: 's M2 4h13v11H2z|a M9 9h13v11H9z',
  floatView: 's M2 4h20v16H2z|a M4 11h9v7H4z',
  splitColumns: 'a M3 4h8v16H3z|t M13 4h8v16h-8z',
  splitRows: 'a M3 3h18v8H3z|t M3 13h18v8H3z',
  swapViews: '-t M3 8h16M15 4l4 4-4 4|-t M21 16H5M9 12l-4 4 4 4',
  aloneView: 'a M3 4h18v16H3z',
  otherView: 'a M3 4h8v16H3z|-t M13 12h8M18 9l3 3-3 3',
  navPanel:
    's M12 2a10 10 0 100 20 10 10 0 000-20z|l M12 4a8 8 0 100 16 8 8 0 000-16z|r M12 5l3 7H9z|b M12 19l-3-7h6z',
  northUp: 'r M12 2l5 10H7z|l M12 22L7 12h10z',
  pinCentre: '-s M12 2v5m0 10v5M2 12h5m10 0h5|r M12 8a4 4 0 100 8 4 4 0 000-8z',
  goToPlace: 'r M12 22s-7-7-7-12a7 7 0 0114 0c0 5-7 12-7 12z|l M12 7a3 3 0 100 6 3 3 0 000-6z',
  cameraBack: '-b M10 6l-6 6 6 6M4 12h16',
  cameraAhead: '-b M14 6l6 6-6 6M20 12H4',
  isoView: 'l M12 2l9 5-9 5-9-5z|s M3 7l9 5v10l-9-5z|b M21 7l-9 5v10l9-5z',
  northView: 'l M4 6h16v12H4z|b M12 9l4 6H8z',
  southView: 'l M4 6h16v12H4z|b M12 15l4-6H8z',
  eastView: 'l M4 6h16v12H4z|b M9 12l6-4v8z',
  westView: 'l M4 6h16v12H4z|b M15 12L9 8v8z',
  walkMarks: 's M2 5h20v14H2z|y M5 8h6v3H5z|a M5 13h10v3H5z',
  topView: 'a M3 13h18v8H3z|g M7 15h6v4H7z|-s M12 2v7M9 6.500L12 10l3-3.500',
  wholeMap: 'g M6 6h12v12H6z|-t M2 7V2h5M17 2h5v5M22 17v5h-5M7 22H2v-5',
  gridFormat: '-s M3 8h18M3 14h18M8 3v18M15 3v18|t M3 3h18v2H3z',
  mapCheck: 'l M3 3h15v18H3z|-g M7 12l4 4L21 5',
  measure: 'y M1 15L15 1l8 8L9 23z|-n M6 12l2.500 2.500M10 8l3.500 3.500M14 4l2.500 2.500',
  drafting: '-s M12 3L5 21M12 3l7 18M8 14h8|o M12 1a2.500 2.500 0 100 5 2.500 2.500 0 000-5z',
  snapping: 'r M4 3h5v9a3 3 0 006 0V3h5v9a8 8 0 01-16 0z|l M4 3h5v3.500H4zM15 3h5v3.500h-5z',
  newWorld:
    'b M11 3a9.500 9.500 0 100 19 9.500 9.500 0 000-19z|g M4 9l5-4 4 3-3 5-4 1zM12 15l6-2-3 7-3-1z|y M17 0h3v3.500h3.500v3H20V10h-3V6.500h-3.500v-3H17z',
  backToSketch: 'c M3 3h15v18H3z|-n M7 9c3-3 4 2 7-1|-b M21 13H9m4-4l-4 4 4 4',
  sketch: 'c M3 4h14v17H3z|o M20 2l3 3-9 10-4 1 1-4z',
  algorithms:
    's M9 2h6l1 4 3 1 4-1 1 5-4 2v3l2 3-4 3-3-2h-3l-3 3-4-3 1-4-3-2 0-5 4-1 1-3z|l M12 9a3 3 0 100 6 3 3 0 000-6z',
  variants: 'g M2 4h9v7H2z|b M13 4h9v7h-9z|o M2 13h9v7H2z|y M13 13h9v7h-9z',
  generation:
    'y M12 1l2.500 6.500L21 10l-6.500 2.500L12 19l-2.500-6.500L3 10l6.500-2.500z|g M19 15l1.200 3 2.800 1-2.800 1L19 23l-1.200-3-2.800-1 2.800-1z',
  recipeNodes: '-s M8 7h4v10h4M12 7h4|b M1 4h7v6H1z|o M16 4h7v6h-7z|g M16 14h7v6h-7z',
  applyReview: 'g M12 1l10 5v7c0 5-5 9-10 10C7 22 2 18 2 13V6z|-l M7 12l4 4 7-8',
  compareSketch: '-o M2 17C7 5 12 19 22 7|-b M2 13C8 3 13 15 22 11',
  // sketch
  sk_land: 'g M3 14c-1-5 3-10 9-10s9 3 9 8-5 8-10 7-7-1-8-5z',
  sk_sea: 'b M1 6c4-4 7 3 11 0s7-3 11 0v12c-4 4-7-3-11 0s-7 3-11 0z',
  sk_ridge: 'n M0 20L6 8l4 5 4-9 10 16z|l M14 4l3 5-3 2-2-2z',
  sk_valley: 'g M1 5c5 1 5 12 11 12S18 6 23 5v15H1z|-b M8 20c3-2 5-2 8 0',
  sk_gorge: 'n M1 4h7l3 16H1zM16 4h7v16H13z',
  sk_mark: 'r M12 22S5 15 5 9a7 7 0 0114 0c0 6-7 13-7 13z|l M12 6a3 3 0 100 6 3 3 0 000-6z',
  sk_river: '-b M8 2c7 4-4 9 3 13 3 2 3 4 3 7',
  sk_road: 's M8 2h8l5 20H3z|l M11.300 5h1.400v4h-1.400zM11 13h2v5h-2z',
  sk_select: 'b M5 2l14 9-6 1.500 3.500 6.500-3 1.500-3.500-6.500L5 18z',
  sk_curve: '-g M3 19C5 3 15 21 21 5|o M1 17h4v4H1zM10 10h4v4h-4zM19 3h4v4h-4z',
  sk_rect: 'g M3 6h18v12H3z',
  sk_ellipse: 'g M12 5c6 0 10 3 10 7s-4 7-10 7S2 16 2 12s4-7 10-7z',
  sk_note: 'y M3 3h18v13l-5 5H3z|n M7 8h10v1.500H7zM7 12h7v1.500H7z',
  sk_rub: 'r M14 4l6 6-8 8H8l-4-4z|-s M3 21h5m3 0h3m3 0h4',
  sk_smooth: '-s M2 9l4-5 4 6 4-6 4 6 4-5|-g M2 18c5-5 7 3 11 0s6-3 9 0',
  sk_pick: 'b M14 7l3 3-9 9-4 1 1-4z|s M15 3l2 2 2-2 2 2-2 2 2 2-2 2-6-6z',
  sk_erase: 'r M13 3l8 8-9 9H7l-5-5z|l M6.500 9.500l8 8L12 20H7l-5-5z',
  hand: 'c M6 13V6a1.500 1.500 0 013 0V4a1.500 1.500 0 013 0v-.5a1.500 1.500 0 013 0V6a1.500 1.500 0 013 0v8c0 5-3 8-7 8-3 0-5-2-6-4l-3-5q1-3 4 0z',
  // diagram
  mark_town: 'c M3 21V9h4v3h3V7h4v5h3V9h4v12z|r M9 7l3-5 3 5z|n M10 21v-5h4v5z',
  mark_peak: 'n M1 20L9 5l4 7 3-4 7 12z|l M9 5l3 5-3 2-2.500-2z',
  mark_wood: 'n M7 17h2v5H7zM16 17h2v5h-2z|g M8 3l6 14H2zM17 6l5 11H12z',
  mark_text: 's M4 3h16v5h-3V6h-3.500v12H16v3H8v-3h2.500V6H7v2H4z',
  mark_trail:
    '-r M3 19c5 2 6-4 9-6s2-7 9-8|r M21 2.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM3 16.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z',
  // the parts of a style
  labels: 's M4 4h16v5h-3V7h-3.500v11H16v2.500H8V18h2.500V7H7v2H4z',
  light: 'y M12 7a5 5 0 100 10 5 5 0 000-10z|-y M12 1v3M12 20v3M1 12h3M20 12h3M4.500 4.500l2 2M17.500 17.500l2 2M4.500 19.500l2-2M17.500 6.500l2-2',
  legend: 'l M3 3h18v18H3z|g M6 6h4v3H6z|b M6 11h4v3H6z|n M6 16h4v3H6z|-s M12 7.500h6M12 12.500h6M12 17.500h6',
  effects: 'v M10 2l2 6 6 2-6 2-2 6-2-6-6-2 6-2z|y M18 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1z',
  appearance: 'v M14 2l8 8-8 4-4-4z|o M10 10l4 4-4 4-4-4z|t M6 14l4 4-5 4H2v-3z',
  lookRules: 's M2 4h20v3H2z|o M2 10h14v3H2z|g M2 16h9v3H2z|-b M18 14v7m-3-3h6',
  styleBrush: 'n M14 9L20 1l3 3-7 7z|v M13 8l4 4-4 4-4-4z|r M9 12l4 4q-3 6-11 6 3-2 3-5 1-4 4-5z',
  gameView: 'b M1 12C5 5 19 5 23 12 19 19 5 19 1 12z|l M12 8a4 4 0 100 8 4 4 0 000-8z|s M12 10a2 2 0 100 4 2 2 0 000-4z',
  paperLayers: 'c M5 2h14v14H5z|t M12 11l10 5-10 6-10-6z',
  paperPng: 'l M3 3h18v11H3z|g M3 14l6-7 4 4 3-3 5 6z|-b M12 14v8m-3-3l3 3 3-3',
  // menus and search
  file: 'l M5 2h10l5 5v15H5z|b M15 2l5 5h-5z',
  settings: '-s M3 6h18M3 12h18M3 18h18|o M7 3.500h3v5H7z|b M14 9.500h3v5h-3z|t M6 15.500h3v5H6z',
  guide: 't M2 4q6-2 10 1v16q-4-3-10-1z|a M22 4q-6-2-10 1v16q4-3 10-1z',
};
/** Commands of the menus have no picture of their own: search shows the one of their kind. */
const ICON_KINDS = {
  file: ['openFile', 'save', 'keptMaps', 'mapPicture', 'export', 'project', 'toWorld'],
  settings: ['setGeneral', 'setInterface', 'setShortcuts', 'set3d', 'arrange'],
  guide: ['toolGuide', 'guideKeysPage', 'search'],
  display: ['view2d', 'view3d', 'pairView', 'mapGrid', 'zoomIn', 'zoomOut', 'zoomFit'],
  edit: ['undo', 'redo', 'brushSmaller', 'brushBigger'],
  signs: ['atlas'],
};
for (const [kind, ids] of Object.entries(ICON_KINDS))
  for (const id of ids) RIBBON_ICONS[id] = RIBBON_ICONS[kind];

function iconLayer(layer, isLine) {
  const isStroke = layer.startsWith('-');
  const letter = layer[isStroke ? 1 : 0];
  const path = layer.slice(isStroke ? 3 : 2);
  if (isLine) return `<path d="${path}" fill="none" stroke="currentColor" stroke-width="1.5"/>`;
  const colour = ICON_COLOURS[letter];
  return isStroke
    ? `<path d="${path}" fill="none" stroke="${colour}" stroke-width="2"/>`
    : `<path d="${path}" fill="${colour}"/>`;
}

/** The picture of a group or a command, in the set chosen in the settings. */
function ribbonIcon(id) {
  const isLine = frameLayout.options.icons === 'line';
  if (isLine && ICONS[id]) return ICONS[id];
  const layers = (RIBBON_ICONS[id] || RIBBON_ICONS.edit).split('|');
  const shapes = layers.map((layer) => iconLayer(layer, isLine)).join('');
  return `<svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`;
}
