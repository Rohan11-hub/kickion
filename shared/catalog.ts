// Shared game configuration: goals, rarities, players.
// This file is imported by both the client and the server, so keep it free of
// Node-only or browser-only APIs.

export type GoalId =
  | 'tap-in'
  | 'chip'
  | 'header'
  | 'volley'
  | 'screamer'
  | 'curved'
  | 'bicycle';

/** Rarity tier: 1 = most common answer, 7 = rarest answer. */
export type RarityTier = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface Goal {
  id: GoalId;
  name: string;
  points: number;
  tier: RarityTier;
  /** Label shown in the UI for the answer rarity that earns this goal. */
  rarityLabel: string;
  color: string;
  blurb: string;
}

/** The seven goal types. Names and point values are fixed by the game rules. */
export const GOALS: Goal[] = [
  {
    id: 'tap-in',
    name: 'Tap-in',
    points: 100,
    tier: 1,
    rarityLabel: 'Common',
    color: '#9aa8a1',
    blurb: 'Everyone said that. Still counts.',
  },
  {
    id: 'chip',
    name: 'Chip',
    points: 200,
    tier: 2,
    rarityLabel: 'Uncommon',
    color: '#7ac7f0',
    blurb: 'A cool finish over the keeper.',
  },
  {
    id: 'header',
    name: 'Header',
    points: 350,
    tier: 3,
    rarityLabel: 'Rare',
    color: '#4fe07f',
    blurb: 'Up above the defence.',
  },
  {
    id: 'volley',
    name: 'Volley',
    points: 500,
    tier: 4,
    rarityLabel: 'Epic',
    color: '#f6c445',
    blurb: 'Sweet contact, no bounce.',
  },
  {
    id: 'screamer',
    name: 'Long-range Screamer',
    points: 650,
    tier: 5,
    rarityLabel: 'Legendary',
    color: '#ff8a4c',
    blurb: 'From way out. Top corner.',
  },
  {
    id: 'curved',
    name: 'Curved Shot',
    points: 800,
    tier: 6,
    rarityLabel: 'Mythic',
    color: '#c07bff',
    blurb: 'Bends around the wall.',
  },
  {
    id: 'bicycle',
    name: 'Bicycle Kick',
    points: 1000,
    tier: 7,
    rarityLabel: 'Iconic',
    color: '#ff4d78',
    blurb: 'The rarest answer in the game.',
  },
];

export const QUESTIONS_PER_GAME = 7;
/** Best possible game: the rarest goal on all seven questions. */
export const MAX_GAME_SCORE = Math.max(...GOALS.map((g) => g.points)) * QUESTIONS_PER_GAME;

export const goalByTier = (tier: number): Goal =>
  GOALS.find((g) => g.tier === tier) ?? GOALS[0];

export const goalById = (id: string): Goal | undefined => GOALS.find((g) => g.id === id);

/* ------------------------------------------------------------------ */
/* Player catalogue                                                    */
/* ------------------------------------------------------------------ */

export type Roster = 'starter' | 'current' | 'legend' | 'icon';

export interface PlayerDef {
  id: string;
  /** Display name. */
  name: string;
  /** Club or country shown on the card. */
  team: string;
  price: number;
  roster: Roster;
  /** Kit colours used to draw the pixel-art sprite. */
  kit: {
    shirt: string;
    shirtDark: string;
    trim: string;
    shorts: string;
    shortsDark: string;
    socks: string;
    socksDark: string;
    boots: string;
  };
  skin: string;
  skinShade: string;
  hair: string;
  hairShade: string;
  hairStyle: HairStyle;
  number: string;
}

export type HairStyle = 'curly' | 'short' | 'buzz' | 'long' | 'headband' | 'fade';

/**
 * Shop roster and prices are final for this version.
 * Edit prices or add players here only — everything else reads from this list.
 */
export const PLAYERS: PlayerDef[] = [
  {
    id: 'rookie',
    name: 'The Rookie',
    team: 'KICKION Academy',
    price: 0,
    roster: 'starter',
    kit: {
      shirt: '#3f6b52', shirtDark: '#2c4d3b', trim: '#d8e6dd',
      shorts: '#20302a', shortsDark: '#16211c', socks: '#3f6b52', socksDark: '#2c4d3b', boots: '#0d1210',
    },
    skin: '#e3b58a', skinShade: '#c08f66',
    hair: '#3a2a20', hairShade: '#251a14',
    hairStyle: 'short',
    number: '9',
  },
  {
    id: 'raphinha',
    name: 'Raphinha',
    team: 'Barcelona',
    price: 7500,
    roster: 'current',
    kit: {
      shirt: '#8b1f3a', shirtDark: '#641327', trim: '#e8c25a',
      shorts: '#1b2b5c', shortsDark: '#121d40', socks: '#8b1f3a', socksDark: '#641327', boots: '#f2f2f2',
    },
    skin: '#d9a271', skinShade: '#b57f52',
    hair: '#2b1c14', hairShade: '#1a100b',
    hairStyle: 'short',
    number: '11',
  },
  {
    id: 'olise',
    name: 'Michael Olise',
    team: 'Bayern Munich',
    price: 7000,
    roster: 'current',
    kit: {
      shirt: '#c5263c', shirtDark: '#951b2c', trim: '#f3f3f3',
      shorts: '#c5263c', shortsDark: '#951b2c', socks: '#c5263c', socksDark: '#951b2c', boots: '#1a1a1a',
    },
    skin: '#c68a5e', skinShade: '#a06a43',
    hair: '#241811', hairShade: '#150d08',
    hairStyle: 'curly',
    number: '17',
  },
  {
    id: 'mbappe',
    name: 'Kylian Mbappé',
    team: 'Real Madrid',
    price: 8000,
    roster: 'current',
    kit: {
      shirt: '#f2f2f2', shirtDark: '#d3d6d8', trim: '#c9a347',
      shorts: '#f2f2f2', shortsDark: '#d3d6d8', socks: '#f2f2f2', socksDark: '#d3d6d8', boots: '#2a4bff',
    },
    skin: '#8d5a37', skinShade: '#6c4126',
    hair: '#141110', hairShade: '#050404',
    hairStyle: 'buzz',
    number: '9',
  },
  {
    id: 'haaland',
    name: 'Erling Haaland',
    team: 'Man City',
    price: 8500,
    roster: 'current',
    kit: {
      shirt: '#6cc7ee', shirtDark: '#4a9fc5', trim: '#ffffff',
      shorts: '#ffffff', shortsDark: '#d9e2e7', socks: '#6cc7ee', socksDark: '#4a9fc5', boots: '#ffd23f',
    },
    skin: '#f0c9a4', skinShade: '#d3a17c',
    hair: '#e7c07a', hairShade: '#c49a55',
    hairStyle: 'headband',
    number: '9',
  },
  {
    id: 'bellingham',
    name: 'Jude Bellingham',
    team: 'Real Madrid',
    price: 9000,
    roster: 'current',
    kit: {
      shirt: '#f2f2f2', shirtDark: '#d3d6d8', trim: '#c9a347',
      shorts: '#1c2f6b', shortsDark: '#14224e', socks: '#f2f2f2', socksDark: '#d3d6d8', boots: '#101010',
    },
    skin: '#8f5c3a', skinShade: '#6d4227',
    hair: '#1a120d', hairShade: '#0b0705',
    hairStyle: 'fade',
    number: '5',
  },
  {
    id: 'yamal',
    name: 'Lamine Yamal',
    team: 'Barcelona',
    price: 9500,
    roster: 'current',
    kit: {
      shirt: '#8b1f3a', shirtDark: '#641327', trim: '#e8c25a',
      shorts: '#1b2b5c', shortsDark: '#121d40', socks: '#8b1f3a', socksDark: '#641327', boots: '#ff5f7a',
    },
    skin: '#a86d45', skinShade: '#84512f',
    hair: '#1b1310', hairShade: '#0d0806',
    hairStyle: 'curly',
    number: '10',
  },
  {
    id: 'ronaldinho',
    name: 'Ronaldinho',
    team: 'AC Milan',
    price: 14000,
    roster: 'legend',
    kit: {
      shirt: '#b01b2e', shirtDark: '#7f1020', trim: '#f5f5f5',
      shorts: '#f5f5f5', shortsDark: '#d6d6d6', socks: '#b01b2e', socksDark: '#7f1020', boots: '#f6c445',
    },
    skin: '#8a5836', skinShade: '#69402a',
    hair: '#12100f', hairShade: '#070606',
    hairStyle: 'long',
    number: '80',
  },
  {
    id: 'neuer',
    name: 'Manuel Neuer',
    team: 'Bayern Munich',
    price: 16000,
    roster: 'legend',
    kit: {
      shirt: '#1f8a4c', shirtDark: '#15683a', trim: '#e8ff64',
      shorts: '#1f8a4c', shortsDark: '#15683a', socks: '#1f8a4c', socksDark: '#15683a', boots: '#e8ff64',
    },
    skin: '#e8b98f', skinShade: '#c69263',
    hair: '#6b4a2a', hairShade: '#4a321b',
    hairStyle: 'short',
    number: '1',
  },
  {
    id: 'ramos',
    name: 'Sergio Ramos',
    team: 'Real Madrid',
    price: 18000,
    roster: 'legend',
    kit: {
      shirt: '#f2f2f2', shirtDark: '#d3d6d8', trim: '#c9a347',
      shorts: '#f2f2f2', shortsDark: '#d3d6d8', socks: '#f2f2f2', socksDark: '#d3d6d8', boots: '#1b3fd0',
    },
    skin: '#d9a375', skinShade: '#b17f52',
    hair: '#2a1b12', hairShade: '#170e08',
    hairStyle: 'long',
    number: '4',
  },
  {
    id: 'cr7',
    name: 'Cristiano Ronaldo',
    team: 'Man United',
    price: 25000,
    roster: 'icon',
    kit: {
      shirt: '#c8102e', shirtDark: '#960b21', trim: '#f7e7b4',
      shorts: '#f2f2f2', shortsDark: '#d6d6d6', socks: '#c8102e', socksDark: '#960b21', boots: '#f6c445',
    },
    skin: '#e0ab7c', skinShade: '#bb8557',
    hair: '#211612', hairShade: '#100a08',
    hairStyle: 'fade',
    number: '7',
  },
  {
    id: 'messi',
    name: 'Lionel Messi',
    team: 'Barcelona',
    price: 27000,
    roster: 'icon',
    kit: {
      shirt: '#8b1f3a', shirtDark: '#641327', trim: '#e8c25a',
      shorts: '#1b2b5c', shortsDark: '#121d40', socks: '#8b1f3a', socksDark: '#641327', boots: '#7fd6ff',
    },
    skin: '#d79f70', skinShade: '#b07c4e',
    hair: '#2a1c15', hairShade: '#160e09',
    hairStyle: 'short',
    number: '10',
  },
  {
    id: 'neymar',
    name: 'Neymar Jr.',
    team: 'Brazil',
    price: 30000,
    roster: 'icon',
    kit: {
      shirt: '#f7d417', shirtDark: '#cfae09', trim: '#1b7a3d',
      shorts: '#1b5fb0', shortsDark: '#14478a', socks: '#f7f7f7', socksDark: '#d6d6d6', boots: '#1b7a3d',
    },
    skin: '#c9915f', skinShade: '#a37042',
    hair: '#3a2414', hairShade: '#241408',
    hairStyle: 'headband',
    number: '10',
  },
];

export const DEFAULT_PLAYER_ID = 'rookie';

export const playerById = (id: string): PlayerDef | undefined =>
  PLAYERS.find((p) => p.id === id);

export const activePlayerDef = (id: string | null | undefined): PlayerDef =>
  playerById(id ?? '') ?? PLAYERS[0];

export const ROSTER_LABELS: Record<Roster, string> = {
  starter: 'Starter',
  current: 'Current Stars',
  legend: 'Legends',
  icon: 'Icons',
};
