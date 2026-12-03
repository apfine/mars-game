// Creative-build palette. This is intentionally separate from the career
// module catalog: career buildings are still placed through the progression
// system, while creative builds are unlimited and stored independently.

export const BUILD_CELL = 4;
export const HOTBAR_SIZE = 9;

export const BLOCK_CATALOG = Object.freeze([
  {
    id: 'regolith', name: 'Regolith block', shortName: 'REGOLITH', icon: '\u25a6',
    color: 0xb05b3d, css: '#b05b3d', metalness: 0.04, roughness: 0.96,
    description: 'Compacted local soil.'
  },
  {
    id: 'basalt', name: 'Basalt block', shortName: 'BASALT', icon: '\u25b0',
    color: 0x4b4f58, css: '#4b4f58', metalness: 0.08, roughness: 0.88,
    description: 'Dark volcanic rock.'
  },
  {
    id: 'concrete', name: 'Concrete block', shortName: 'CONCRETE', icon: '\u25a4',
    color: 0xc9bfae, css: '#c9bfae', metalness: 0.02, roughness: 0.82,
    description: 'Printed structural concrete.'
  },
  {
    id: 'metal', name: 'Metal block', shortName: 'METAL', icon: '\u2b1a',
    color: 0xa8b4c2, css: '#a8b4c2', metalness: 0.78, roughness: 0.3,
    description: 'Stainless pressure hull plate.'
  },
  {
    id: 'glass', name: 'Glass block', shortName: 'GLASS', icon: '\u25a2',
    color: 0x75c9df, css: '#75c9df', metalness: 0.08, roughness: 0.08,
    transparent: true, opacity: 0.34, description: 'Transparent viewport pane.'
  },
  {
    id: 'ice', name: 'Ice block', shortName: 'ICE', icon: '\u25c8',
    color: 0xb9e8f2, css: '#b9e8f2', metalness: 0.02, roughness: 0.18,
    transparent: true, opacity: 0.64, description: 'Frozen water-ice block.'
  },
  {
    id: 'solar', name: 'Solar panel block', shortName: 'SOLAR', icon: '\u2600',
    color: 0x1d4d7a, css: '#1d4d7a', metalness: 0.42, roughness: 0.32,
    description: 'Photovoltaic panel tile.'
  },
  {
    id: 'light', name: 'Light block', shortName: 'LIGHT', icon: '\u2726',
    color: 0xffd27a, css: '#ffd27a', metalness: 0.05, roughness: 0.4,
    emissive: 0xff9d2e, emissiveIntensity: 1.15, description: 'Self-powered lamp.'
  },
  {
    id: 'crystal', name: 'Crystal block', shortName: 'CRYSTAL', icon: '\u25c6',
    color: 0x8bf0d1, css: '#8bf0d1', metalness: 0.16, roughness: 0.14,
    emissive: 0x1c8d78, emissiveIntensity: 0.8, transparent: true, opacity: 0.72,
    description: 'Luminous mineral crystal.'
  }
]);

export const PREFAB_CATALOG = Object.freeze([
  {
    id: 'solar', name: 'Solar array', shortName: 'SOLAR ARRAY', icon: '\u2600',
    color: 0x2a4669, css: '#2a4669', size: 22, height: 10,
    description: 'Twin photovoltaic wings on a truss.'
  },
  {
    id: 'water', name: 'Water extractor', shortName: 'WATER EXT.', icon: '\u224b',
    color: 0x53a9c1, css: '#53a9c1', size: 22, height: 12,
    description: 'Cryogenic collection and filtration tanks.'
  },
  {
    id: 'greenhouse', name: 'Greenhouse', shortName: 'GREENHOUSE', icon: '\u274b',
    color: 0x5b9c79, css: '#5b9c79', size: 22, height: 11,
    description: 'Pressurised crop habitat.'
  },
  {
    id: 'habitat', name: 'Habitat', shortName: 'HABITAT', icon: '\u2302',
    color: 0xd5c3a0, css: '#d5c3a0', size: 22, height: 13,
    description: 'Crew quarters and life-support ring.'
  },
  {
    id: 'lab', name: 'Science laboratory', shortName: 'SCIENCE LAB', icon: '\u2697',
    color: 0x91a8ce, css: '#91a8ce', size: 22, height: 13,
    description: 'Survey lab with a sensor mast.'
  },
  {
    id: 'storage', name: 'Storage module', shortName: 'STORAGE', icon: '\u25a3',
    color: 0x9a8b78, css: '#9a8b78', size: 22, height: 9,
    description: 'Ribbed cargo and equipment store.'
  }
]);

export const BLOCK_BY_ID = Object.freeze(Object.fromEntries(BLOCK_CATALOG.map(item => [item.id, item])));
export const PREFAB_BY_ID = Object.freeze(Object.fromEntries(PREFAB_CATALOG.map(item => [item.id, item])));

export const CREATIVE_PAGES = Object.freeze([
  { id: 'blocks', label: 'BLOCKS', items: BLOCK_CATALOG },
  { id: 'prefabs', label: 'PREFABS', items: PREFAB_CATALOG }
]);

export function getCreativePage(pageId) {
  return CREATIVE_PAGES.find(page => page.id === pageId) || CREATIVE_PAGES[0];
}

export function pageItems(pageId) {
  return getCreativePage(pageId).items;
}

export function paletteItem(pageId, index) {
  return pageItems(pageId)[index] || null;
}

export function toCssColor(value) {
  if (typeof value === 'string') return value;
  return `#${Number(value || 0).toString(16).padStart(6, '0').slice(-6)}`;
}
