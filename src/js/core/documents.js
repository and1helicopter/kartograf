/* ================= Documents (world + regions) ================= */
// Globals below always mirror the active document.
let N = 512;
let elev = new Float32Array(N * N), biome = new Uint8Array(N * N);
let detail = new Float32Array(N * N), moist = new Float32Array(N * N);
const meta = {name:'Новый мир', km:40, latN:55, latS:40, seed:7, blend:0};
let rivers = [], roads = [], pois = [], cliffs = [], canyons = [], plots = [], zones = [], towns = [], proposals = [], sketch = null;
let lakes = [], lakeLvl = null; let vegZones = [], vegBiome = {}; // vegetation zones (outlines) and per-biome overrides // lakes: outline + water level; lakeLvl = water level per pixel (NaN outside lakes)
const docs = {world: null, regions: []};
let active = null; // the doc object currently mirrored in globals
let selectedPoi = -1;

// id: a short stable name of the document; the Unity importer keeps each map's assets in a folder named after it
function newDoc(kind){ return {...bareTerrain(), kind, id: Math.random().toString(36).slice(2, 8), name:'', N:512, km:40, vscale:1, manual:false, exportTarget:'unity', vegZones:[], vegBiome:{}, latN:55, latS:40, seed:7, blend: readBlend(undefined, kind), biomeEdges:[], genBaseline:[], appearance:{}, elev:null, biome:null, rivers:[], roads:[], pois:[], cliffs:[], canyons:[], plots:[], zones:[], lakes:[], towns:[], proposals:[], ...emptyObjectFields(), sketch:null, rect:null, detailAmp:0, ref:null, savedViews:[], folders:[], sightSets:[], mapLooks:[], operationSets:[], heightSets:[], guideGroups:[], guides:[], hierarchies:[], isExcluded:false, link:null}; }
function saveActive(){
  if (!active) return;
  Object.assign(active, {N, elev, biome, rivers, roads, pois, cliffs, canyons, plots, zones, lakes, vegZones, vegBiome, towns, proposals, sketch, name: meta.name, km: meta.km, latN: meta.latN, latS: meta.latS, seed: meta.seed, blend: meta.blend});
}
function mirror(d){
  N = d.N; elev = d.elev; biome = d.biome; rivers = d.rivers; roads = d.roads; pois = d.pois; cliffs = d.cliffs || []; canyons = d.canyons || []; plots = d.plots || []; zones = d.zones || []; lakes = d.lakes || []; vegZones = d.vegZones || []; vegBiome = d.vegBiome || {}; towns = d.towns || []; proposals = d.proposals || []; sketch = d.sketch || null;
  Object.assign(meta, {name: d.name, km: d.km, latN: d.latN, latS: d.latS, seed: d.seed, blend: readBlend(d.blend, d.kind)});
  active = d; normalizeArtwork(d);
  rebuildLakes();
}
function isRegion(){ return active && active.kind === 'region'; }
// manual finishing: strokes set heights as drawn, with no recalculation and no erosion (see the relief panel)
function isManual(){ return !!(active && active.manual); }

const brush = {lakeDepth: 6, lakeBank: 30, lakeFlood: false, vegPerHa: 120, vegShare: [0.5, 0.5, 0, 0], vegGrass: 0.6, vegBush: 0.2, peakPreset: 'matterhorn', peakForm: 'horn', peakH: 4478, peakSteep: 52, peakWidth: 0, peakFaces: 4, peakRot: 0, peakTwin: 0, peakRough: 0.6, peakGlacier: true, peakSnow: 3300, riverAutoW: true, riverWay: 'hand', riverKind: 'auto', riverMeander: 0.5, deltaArms: 0, deltaLen: 0, size:40, strength:0.5, terrain:'plain', typedHeight:220, heightTool:'terrain', heightMode:'terrain', isLowering:false, isFirstTouch:true, profileTool:'', profiles:{}, slopeForm:'cliff', valleyForm:'canyon', formValues:{}, crestKind:'ridge', crestHeight:400, crestWidth:1500, crestFalloff:'round', scatter:0, protect:[], limitsHeight:false, heightFrom:0, heightTo:2000, limitsSlope:false, slopeFrom:0, slopeTo:30, biome:4, poiT:{nature:'cave', struct:'city'}, guideType:'line', riverW:40, roadW:8, roadWay:'hand', roadGrade:8, roadSurface:'gravel', roadLanes:1, roadMarked:false, carve:true, roadBed:true, zoneType:0, zonePaint:false,
  terraceStep:8, terraceRiser:0.22, cliffH:25, cliffSlope:3, cliffReach:80, cliffJag:0.4, cliffSide:1, cliffMode:'raise', cliffLedges:0,
  flatH:200, flatMode:'both', flatHard:0.5,
  canyonDepth:150, canyonTop:500, canyonFloor:60, canyonSteps:2, canyonJag:0.35, canyonRiver:true,
  plotType:0, flatten:true, plotMargin:12, plotWall:false,
  placeKind:'sign', placeModel:'house', placeTurn:0, placeSurface:true, placeSeries:''};
let tool = 'select';
let view = 'map';

const fieldNoise = (seed) => makeNoise(seed * 7919 + 13);
const moistureAt = (noise, x, y, scale) => noise.fbm(x * scale + 50, y * scale + 50, 5);
const MOISTURE_SCALE = 3.2; // spots over the side of a map
function buildFields(){
  const nz = fieldNoise(meta.seed);
  detail = new Float32Array(N * N); moist = new Float32Array(N * N);
  const fd = 18 / 512, fm = MOISTURE_SCALE / N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    detail[i] = nz.fbm(x * fd + 100, y * fd + 100, 4);
    moist[i] = moistureAt(nz, x, y, fm);
  }
}

function generate(tpl, seed){
  const nz = makeNoise(seed), xo = Math.max(0, Math.round(Math.log2(N / 512))); // finer grids get finer octaves
  const fb = nz.fbm; nz.fbm = (x, y, o) => fb(x, y, o + xo);
  elev = new Float32Array(N * N); biome = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = y * N + x; let h;
    if (tpl === 'ocean') h = -2600 + (nz.fbm(u * 4, v * 4, 4) - 0.5) * 900;
    else if (tpl === 'plain') h = 140 + (nz.fbm(u * 3, v * 3, 6) - 0.5) * 520;
    else {
      const arch = tpl === 'archipelago';
      const n = nz.fbm(u * (arch ? 7 : 3.2), v * (arch ? 7 : 3.2), 6);
      const ridge = 1 - Math.abs(nz.fbm(u * 5 + 31, v * 5 + 17, 5) * 2 - 1);
      const dx = u - 0.5, dy = v - 0.5; const d = Math.sqrt(dx * dx + dy * dy) / 0.7071;
      const s = arch ? (n - 0.52) - d * 0.28 : (n - 0.24) - d * 0.78;
      if (s > 0) { const m = Math.pow(ridge, 3) * (arch ? 0.6 : 1.0); h = 20 + Math.pow(s / 0.45, 1.35) * 1700 + m * s * 6200; }
      else h = s / 0.5 * 3800;
    }
    elev[i] = clamp(h, -H_MAX, H_MAX);
  }
}

