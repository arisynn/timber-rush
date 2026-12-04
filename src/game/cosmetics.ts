import type { PlayerSkinId, TreeSkinId } from './types.js';

export interface PlayerSkinDef {
  id: PlayerSkinId;
  name: string;
  tagline: string;
  cost: number;
  portraitUrl: string;
  hatStyle: 'beanie' | 'tophat' | 'kasa' | 'visor' | 'horns' | 'crown';
  bodyColor: string;
  accentColor: string;
  skinColor: string;
  beardColor: string | null;
  axeHeadColor: string;
  chainsawColor: string;
}

export interface TreeSkinDef {
  id: TreeSkinId;
  name: string;
  species: string;
  cost: number;
  backdropUrl: string;
  cardUrl: string;
  barkBase: string;
  barkDark: string;
  barkMidDark: string;
  barkLight: string;
  woodCore: string;
  woodRing: string;
  leafDark: string;
  leafMain: string;
  leafHighlight: string;
  groundTop: string;
  groundDark: string;
  particleType: 'leaves' | 'petals' | 'coconuts' | 'bamboo' | 'autumn' | 'embers';
  isSegmentedBamboo?: boolean;
  isBirchStriped?: boolean;
}

export const PLAYER_SKINS: PlayerSkinDef[] = [
  {
    id: 'classic',
    name: 'Jorji Classic',
    tagline: 'Flannel merah & kapak andalan hutan',
    cost: 0,
    portraitUrl: '/assets/players/classic.png',
    hatStyle: 'beanie',
    bodyColor: '#d94336',
    accentColor: '#7b1f18',
    skinColor: '#f5cba7',
    beardColor: '#5c3317',
    axeHeadColor: '#e2e8f0',
    chainsawColor: '#f97316',
  },
  {
    id: 'abe',
    name: 'Stovepipe Abe',
    tagline: 'Topi tinggi klasik ala Timberman ASMR',
    cost: 50,
    portraitUrl: '/assets/players/abe.png',
    hatStyle: 'tophat',
    bodyColor: '#2d3436',
    accentColor: '#b23a32',
    skinColor: '#f5cba7',
    beardColor: '#4b2c17',
    axeHeadColor: '#fbbf24',
    chainsawColor: '#ef4444',
  },
  {
    id: 'ronin',
    name: 'Bamboo Ronin',
    tagline: 'Caping bambu dengan tebasan kilat',
    cost: 120,
    portraitUrl: '/assets/players/ronin.png',
    hatStyle: 'kasa',
    bodyColor: '#273c75',
    accentColor: '#192a56',
    skinColor: '#f0c29b',
    beardColor: null,
    axeHeadColor: '#22d3ee',
    chainsawColor: '#10b981',
  },
  {
    id: 'cyber',
    name: 'Cyber-Jack',
    tagline: 'Visor neon & gergaji plasma futuristik',
    cost: 200,
    portraitUrl: '/assets/players/cyber.png',
    hatStyle: 'visor',
    bodyColor: '#0284c7',
    accentColor: '#1e293b',
    skinColor: '#f5cba7',
    beardColor: null,
    axeHeadColor: '#2dd4bf',
    chainsawColor: '#a855f7',
  },
  {
    id: 'viking',
    name: 'Frost Viking',
    tagline: 'Helm bertanduk & kapak es utara',
    cost: 300,
    portraitUrl: '/assets/players/viking.png',
    hatStyle: 'horns',
    bodyColor: '#64748b',
    accentColor: '#334155',
    skinColor: '#fad3b4',
    beardColor: '#7dd3fc',
    axeHeadColor: '#bae6fd',
    chainsawColor: '#0284c7',
  },
  {
    id: 'king',
    name: 'Golden King',
    tagline: 'Mahkota emas & gergaji berlian legendaris',
    cost: 500,
    portraitUrl: '/assets/players/king.png',
    hatStyle: 'crown',
    bodyColor: '#be123c',
    accentColor: '#facc15',
    skinColor: '#f5cba7',
    beardColor: '#d97706',
    axeHeadColor: '#fde047',
    chainsawColor: '#06b6d4',
  },
];

export const TREE_SKINS: TreeSkinDef[] = [
  {
    id: 'pine',
    name: 'Pine Forest',
    species: 'Pinus sylvestris',
    cost: 0,
    backdropUrl: '/assets/trees/pine.png',
    cardUrl: '/assets/trees/card_pine.png',
    barkBase: '#85522f',
    barkDark: '#4a2a14',
    barkMidDark: '#693d1f',
    barkLight: '#ad7348',
    woodCore: '#f6d7a7',
    woodRing: '#c89658',
    leafDark: '#166534',
    leafMain: '#22a055',
    leafHighlight: '#6ee787',
    groundTop: '#7be33b',
    groundDark: '#378f1f',
    particleType: 'leaves',
  },
  {
    id: 'sakura',
    name: 'Japanese Sakura',
    species: 'Prunus serrulata',
    cost: 80,
    backdropUrl: '/assets/trees/sakura.png',
    cardUrl: '/assets/trees/card_sakura.png',
    barkBase: '#5c3834',
    barkDark: '#301a18',
    barkMidDark: '#452825',
    barkLight: '#80524d',
    woodCore: '#fde2df',
    woodRing: '#d19893',
    leafDark: '#be185d',
    leafMain: '#f472b6',
    leafHighlight: '#fbcfe8',
    groundTop: '#84cc58',
    groundDark: '#447c2f',
    particleType: 'petals',
  },
  {
    id: 'palm',
    name: 'Coconut Palm',
    species: 'Cocos nucifera',
    cost: 140,
    backdropUrl: '/assets/trees/palm.png',
    cardUrl: '/assets/trees/card_palm.png',
    barkBase: '#96663f',
    barkDark: '#59381d',
    barkMidDark: '#784e2c',
    barkLight: '#bf8c60',
    woodCore: '#faeccb',
    woodRing: '#c9a15d',
    leafDark: '#15803d',
    leafMain: '#22c55e',
    leafHighlight: '#86efac',
    groundTop: '#fde68a',
    groundDark: '#d9a441',
    particleType: 'coconuts',
  },
  {
    id: 'bamboo',
    name: 'Giant Bamboo',
    species: 'Phyllostachys edulis',
    cost: 200,
    backdropUrl: '/assets/trees/bamboo.png',
    cardUrl: '/assets/trees/card_bamboo.png',
    barkBase: '#3da368',
    barkDark: '#185433',
    barkMidDark: '#2b7d4e',
    barkLight: '#86e3aa',
    woodCore: '#dcfce7',
    woodRing: '#74c69d',
    leafDark: '#166534',
    leafMain: '#40916c',
    leafHighlight: '#a7f3d0',
    groundTop: '#52b788',
    groundDark: '#1b4332',
    particleType: 'bamboo',
    isSegmentedBamboo: true,
  },
  {
    id: 'birch',
    name: 'Silver Birch',
    species: 'Betula pendula',
    cost: 260,
    backdropUrl: '/assets/trees/birch.png',
    cardUrl: '/assets/trees/card_birch.png',
    barkBase: '#f1ede4',
    barkDark: '#272524',
    barkMidDark: '#d6cfc2',
    barkLight: '#ffffff',
    woodCore: '#fae8c8',
    woodRing: '#d4b483',
    leafDark: '#b45309',
    leafMain: '#f59e0b',
    leafHighlight: '#fde047',
    groundTop: '#f59e0b',
    groundDark: '#92400e',
    particleType: 'autumn',
    isBirchStriped: true,
  },
  {
    id: 'redwood',
    name: 'Ember Redwood',
    species: 'Sequoia sempervirens',
    cost: 380,
    backdropUrl: '/assets/trees/redwood.png',
    cardUrl: '/assets/trees/card_redwood.png',
    barkBase: '#732e1a',
    barkDark: '#381208',
    barkMidDark: '#541f10',
    barkLight: '#a6472b',
    woodCore: '#fdba74',
    woodRing: '#c2410c',
    leafDark: '#9a3412',
    leafMain: '#ea580c',
    leafHighlight: '#fde047',
    groundTop: '#9a3412',
    groundDark: '#3d1205',
    particleType: 'embers',
  },
];

export function getPlayerSkin(id: string | null | undefined): PlayerSkinDef {
  return PLAYER_SKINS.find((s) => s.id === id) ?? PLAYER_SKINS[0];
}

export function getTreeSkin(id: string | null | undefined): TreeSkinDef {
  return TREE_SKINS.find((s) => s.id === id) ?? TREE_SKINS[0];
}
