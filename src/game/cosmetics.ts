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
  barkBase: string;
  barkDark: string;
  barkLight: string;
  woodCore: string;
  woodRing: string;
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
    axeHeadColor: '#dfe6e9',
    chainsawColor: '#ff7f27',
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
    axeHeadColor: '#fbc531',
    chainsawColor: '#e84118',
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
    axeHeadColor: '#00d2d3',
    chainsawColor: '#10ac84',
  },
  {
    id: 'cyber',
    name: 'Cyber-Jack',
    tagline: 'Visor neon & gergaji plasma futuristik',
    cost: 200,
    portraitUrl: '/assets/players/cyber.png',
    hatStyle: 'visor',
    bodyColor: '#00a8ff',
    accentColor: '#2f3640',
    skinColor: '#f5cba7',
    beardColor: null,
    axeHeadColor: '#00f5d4',
    chainsawColor: '#9b5de5',
  },
  {
    id: 'viking',
    name: 'Frost Viking',
    tagline: 'Helm bertanduk & kapak es utara',
    cost: 300,
    portraitUrl: '/assets/players/viking.png',
    hatStyle: 'horns',
    bodyColor: '#636e72',
    accentColor: '#2d3436',
    skinColor: '#fad3b4',
    beardColor: '#74b9ff',
    axeHeadColor: '#a8e6cf',
    chainsawColor: '#0984e3',
  },
  {
    id: 'king',
    name: 'Golden King',
    tagline: 'Mahkota emas & gergaji berlian legendaris',
    cost: 500,
    portraitUrl: '/assets/players/king.png',
    hatStyle: 'crown',
    bodyColor: '#b71540',
    accentColor: '#f6b93b',
    skinColor: '#f5cba7',
    beardColor: '#d4ac0d',
    axeHeadColor: '#ffd32a',
    chainsawColor: '#00d2d3',
  },
];

export const TREE_SKINS: TreeSkinDef[] = [
  {
    id: 'pine',
    name: 'Pine Forest',
    species: 'Pinus sylvestris',
    cost: 0,
    backdropUrl: '/assets/trees/pine.png',
    barkBase: '#7c4d2b',
    barkDark: '#523018',
    barkLight: '#a06a41',
    woodCore: '#f3d19c',
    woodRing: '#c89b62',
    leafMain: '#2e8b57',
    leafHighlight: '#5fd082',
    groundTop: '#4cd137',
    groundDark: '#369b24',
    particleType: 'leaves',
  },
  {
    id: 'sakura',
    name: 'Japanese Sakura',
    species: 'Prunus serrulata',
    cost: 80,
    backdropUrl: '/assets/trees/sakura.png',
    barkBase: '#573633',
    barkDark: '#381e1c',
    barkLight: '#754c48',
    woodCore: '#fbd8d4',
    woodRing: '#d19893',
    leafMain: '#e86f9c',
    leafHighlight: '#ffc2d9',
    groundTop: '#6ab04c',
    groundDark: '#4f8c37',
    particleType: 'petals',
  },
  {
    id: 'palm',
    name: 'Coconut Palm',
    species: 'Cocos nucifera',
    cost: 140,
    backdropUrl: '/assets/trees/palm.png',
    barkBase: '#8f623d',
    barkDark: '#613f22',
    barkLight: '#b38156',
    woodCore: '#f9ebc7',
    woodRing: '#cca969',
    leafMain: '#27ae60',
    leafHighlight: '#6ee787',
    groundTop: '#f6e58d',
    groundDark: '#e0be59',
    particleType: 'coconuts',
  },
  {
    id: 'bamboo',
    name: 'Giant Bamboo',
    species: 'Phyllostachys edulis',
    cost: 200,
    backdropUrl: '/assets/trees/bamboo.png',
    barkBase: '#3c9d64',
    barkDark: '#1f643c',
    barkLight: '#7ad899',
    woodCore: '#d8f3dc',
    woodRing: '#74c69d',
    leafMain: '#40916c',
    leafHighlight: '#95d5b2',
    groundTop: '#2d6a4f',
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
    barkBase: '#ece8df',
    barkDark: '#2c2a29',
    barkLight: '#ffffff',
    woodCore: '#fae8c8',
    woodRing: '#d4b483',
    leafMain: '#e67e22',
    leafHighlight: '#fcd34d',
    groundTop: '#d97706',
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
    barkBase: '#6b2c1a',
    barkDark: '#3d150b',
    barkLight: '#9c4328',
    woodCore: '#fdba74',
    woodRing: '#c2410c',
    leafMain: '#ea580c',
    leafHighlight: '#fde047',
    groundTop: '#7c2d12',
    groundDark: '#431407',
    particleType: 'embers',
  },
];

export function getPlayerSkin(id: string | null | undefined): PlayerSkinDef {
  return PLAYER_SKINS.find((s) => s.id === id) ?? PLAYER_SKINS[0];
}

export function getTreeSkin(id: string | null | undefined): TreeSkinDef {
  return TREE_SKINS.find((s) => s.id === id) ?? TREE_SKINS[0];
}
