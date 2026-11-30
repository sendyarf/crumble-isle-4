// The world's fixed numbers and its block table. Every block has a name from this world, a
// generated texture layer, a hardness and a shape; nothing here borrows another game's names.

export const PALETTE = {
  cyan: 0x00f0ff,
  amber: 0xffb000,
  red: 0xff3a2a,
  ink: 0x05070e,
  violet: 0x131b33,
  hull: 0x2a3242,
  hullDark: 0x141a26,
  hullLight: 0x46546a,
};

export const WORLD = {
  clock: 480,               // seconds in a run
  reach: 5,                 // block reach before EXTENDED GRIP
  reachGrip: 7,
  walk: 4.5,
  sprint: 7,
  jump: 8.0,
  gravity: 25,
  eye: 1.62,
  halfWidth: 0.3,
  bodyHeight: 1.8,
  mineBase: 0.25,
  mineHard: 0.9,
  edgeCatch: true,
  comboWindow: 20,
  linkTolerance: 1.6,       // block centres further apart than this are not linked
  linkStrain: 1.15,         // from here a link glows amber and strains
  linkGrace: 30,            // seconds a relay survives a severed bridge
  surgeClock: 180,          // drift surge not before this
  surgeAfterRelay: 30,      // nor less than this after the second relay
  surgeLength: 10,
  surgeWarn: 10,
  sentinelRange: 10,
  sentinelSpeed: 4.2,
  sentinelCharge: 3,
  sentinelRespawn: 60,
  vaultBarsNear: 8,
  vaultBarsFar: 40,
};

// One island's drift, described rather than randomised: amplitude in blocks, period in seconds,
// phase in radians. The low satellite is the tutorial island, so it barely moves.
export const ISLAND_DRIFT = {
  command: { amp: 0, period: 0, phase: 0, level: 0 },
  sensor: { amp: 2.4, period: 52, phase: 0.4, level: 1 },
  engineering: { amp: 1.0, period: 64, phase: 2.1, level: 0 },
  reactor: { amp: 2.9, period: 44, phase: 3.6, level: 2 },
  mast: { amp: 3.1, period: 58, phase: 5.0, level: 2 },
};

export const ISLANDS = [
  { id: 'command', name: 'COMMAND DECK', short: 'CMD', base: [0, 0, 0], radius: 13, surface: 2, anchored: true },
  { id: 'sensor', name: 'SENSOR ARRAY', short: 'SNS', base: [0, 9, -36], radius: 7, surface: 2, anchored: false },
  { id: 'engineering', name: 'ENGINEERING', short: 'ENG', base: [0, -7, 34], radius: 7, surface: 2, anchored: false },
  { id: 'reactor', name: 'REACTOR SECTION', short: 'RCT', base: [37, 0, 0], radius: 6, surface: 2, anchored: false },
  { id: 'mast', name: 'MAST', short: 'MST', base: [-39, 0, 0], radius: 4, surface: 2, anchored: false },
];

export const AIR = 0;
export const GRID = 1;
export const CARBON = 2;
export const HULL = 3;
export const DECK = 4;
export const GIRDER = 5;
export const SOLAR = 6;
export const METAL = 7;
export const GLASS = 8;
export const CORE = 9;
export const CACHE = 10;
export const CONDUIT = 11;
export const RELAY = 12;
export const MOORING = 13;
export const NAVLIGHT = 14;
export const SCRAP = 15;
export const HAZARD = 16;
export const CABLE = 17;
export const ENGINE = 18;
export const CRYSTAL = 19;
export const VENT = 20;

// tex: [top, side, bottom] texture layers.  hard: seconds to mine.  drop: hotbar item it yields.
// shape: how the block is meshed.  solid: does it stop the player.  light: emits its own colour.
export const BLOCKS = {
  [GRID]: { key: 'grid', name: 'Grid Slab', tex: ['grid', 'grid', 'grid'], hard: 0.25, drop: 'grid', shape: 'cube', solid: true, opaque: true, jitter: 0.08 },
  [CARBON]: { key: 'carbon', name: 'Carbon Tile', tex: ['carbon', 'carbon', 'carbon'], hard: 0.32, drop: 'carbon', shape: 'cube', solid: true, opaque: true, jitter: 0.05 },
  [HULL]: { key: 'hull', name: 'Hull Plate', tex: ['hull', 'hull', 'hull'], hard: 0.45, drop: 'carbon', shape: 'cube', solid: true, opaque: true, jitter: 0.12 },
  [DECK]: { key: 'deck', name: 'Deck Plate', tex: ['deck', 'deckSide', 'deck'], hard: 0.42, drop: 'grid', shape: 'cube', solid: true, opaque: true, jitter: 0.07 },
  [GIRDER]: { key: 'girder', name: 'Girder Beam', tex: ['girder', 'girder', 'girder'], hard: 0.6, drop: 'girder', shape: 'cube', solid: true, opaque: true, jitter: 0.1 },
  [SOLAR]: { key: 'solar', name: 'Solar Panel', tex: ['solar', 'solarSide', 'metal'], hard: 0.3, drop: 'solar', shape: 'cube', solid: true, opaque: true, jitter: 0.05 },
  [METAL]: { key: 'metal', name: 'Metal Plate', tex: ['metal', 'metal', 'metal'], hard: 0.4, drop: 'metal', shape: 'cube', solid: true, opaque: true, jitter: 0.1 },
  [GLASS]: { key: 'glass', name: 'Viewport Glass', tex: ['glass', 'glass', 'glass'], hard: 0.22, drop: 'glass', shape: 'cube', solid: true, opaque: true, jitter: 0.03 },
  [CORE]: { key: 'core', name: 'Stabilizer Core', tex: ['core', 'core', 'core'], hard: 0.55, drop: 'core', shape: 'cube', solid: true, opaque: true, jitter: 0.04, light: 1 },
  [CACHE]: { key: 'cache', name: 'Data Cache Crystal', tex: ['cache', 'cache', 'cache'], hard: 0.35, drop: 'cache', shape: 'cube', solid: true, opaque: true, jitter: 0.02, light: 1.4 },
  [CONDUIT]: { key: 'conduit', name: 'Conduit Block', tex: ['conduit', 'conduit', 'conduit'], hard: 0.3, drop: 'none', shape: 'cube', solid: true, opaque: true, jitter: 0.03, light: 1 },
  [RELAY]: { key: 'relay', name: 'Relay Pylon', tex: ['relay', 'relaySide', 'relay'], hard: Infinity, drop: 'none', shape: 'cube', solid: true, opaque: true, jitter: 0.02, light: 0.7 },
  [MOORING]: { key: 'mooring', name: 'Mooring Pylon', tex: ['mooring', 'mooringSide', 'mooring'], hard: 0.5, drop: 'mooring', shape: 'cube', solid: true, opaque: true, jitter: 0.02, light: 1 },
  [NAVLIGHT]: { key: 'nav', name: 'Nav Light', tex: ['nav', 'nav', 'nav'], hard: 0.2, drop: 'none', shape: 'post', solid: false, opaque: false, jitter: 0.02, light: 1.6 },
  [SCRAP]: { key: 'scrap', name: 'Scrap Chunk', tex: ['scrap', 'scrap', 'scrap'], hard: 0.28, drop: 'grid', shape: 'cube', solid: true, opaque: true, jitter: 0.16 },
  [HAZARD]: { key: 'hazard', name: 'Warning Strip', tex: ['hazard', 'hazard', 'hazard'], hard: 0.35, drop: 'metal', shape: 'cube', solid: true, opaque: true, jitter: 0.04 },
  [CABLE]: { key: 'cable', name: 'Cable Bundle', tex: ['cable', 'cable', 'cable'], hard: 0.18, drop: 'none', shape: 'post', solid: false, opaque: false, jitter: 0.05 },
  [ENGINE]: { key: 'engine', name: 'Engine Mass', tex: ['engine', 'engine', 'engine'], hard: 0.9, drop: 'metal', shape: 'cube', solid: true, opaque: true, jitter: 0.09 },
  [CRYSTAL]: { key: 'crystal', name: 'Crystal Cluster', tex: ['crystal', 'crystal', 'crystal'], hard: 0.3, drop: 'none', shape: 'cross', solid: false, opaque: false, jitter: 0.02, light: 0.9 },
  [VENT]: { key: 'vent', name: 'Vent Grille', tex: ['vent', 'vent', 'vent'], hard: 0.5, drop: 'metal', shape: 'cube', solid: true, opaque: true, jitter: 0.06 },
};

// What a mined block puts in the hotbar. 'none' means it only counts as a mission item.
export const ITEMS = {
  grid: { name: 'Grid Slab', block: GRID, tint: 0x8ea6b8 },
  carbon: { name: 'Carbon Tile', block: CARBON, tint: 0x00d8ea },
  girder: { name: 'Girder Beam', block: GIRDER, tint: 0x6f7d92 },
  metal: { name: 'Metal Plate', block: METAL, tint: 0x9aa7b8 },
  solar: { name: 'Solar Panel', block: SOLAR, tint: 0x1d5f8a },
  glass: { name: 'Viewport Glass', block: GLASS, tint: 0x9fe8ff },
  mooring: { name: 'Mooring Pylon', block: MOORING, tint: 0x00f0ff },
};

export const HOTBAR_START = [
  { item: 'grid', count: 40 },
  { item: 'carbon', count: 0 },
  { item: 'mooring', count: 1 },
  { item: null, count: 0 },
  { item: null, count: 0 },
];

export const STORY_LINES = [
  'MERIDIAN LOG: reactor vented — we had seconds, not minutes.',
  'MERIDIAN LOG: the array saw it coming. Nobody believed it.',
  'MERIDIAN LOG: the core held. The hull didn\'t.',
  'MERIDIAN LOG: if anyone hears this — we kept the lights on.',
];

export const TITLE_STORY = [
  'The MERIDIAN broke apart. Her fragments drift.',
  'You are the repair drone. Reconnect her.',
];
