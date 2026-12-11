import type { HairStyle, PlayerDef } from '../../shared/catalog';

/**
 * KICKION pixel-art sprites are built from rectangles in a 32 x 44 pixel grid.
 * Replace this file (or a whole player's colours in shared/catalog.ts) to swap
 * in different artwork later — the rest of the game only needs <PixelPlayer />.
 */

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
  f: string;
}

const INK = '#0a0f0c';

function palette(player: PlayerDef) {
  return {
    skin: player.skin,
    skinShade: player.skinShade,
    hair: player.hair,
    hairShade: player.hairShade,
    shirt: player.kit.shirt,
    shirtDark: player.kit.shirtDark,
    trim: player.kit.trim,
    shorts: player.kit.shorts,
    shortsDark: player.kit.shortsDark,
    socks: player.kit.socks,
    socksDark: player.kit.socksDark,
    boots: player.kit.boots,
    ink: INK,
  };
}

export type Palette = ReturnType<typeof palette>;

const r = (x: number, y: number, w: number, h: number, f: string): PixelRect => ({ x, y, w, h, f });

function hairRects(style: HairStyle, c: Palette): PixelRect[] {
  const base = [
    r(12, 4, 9, 2, c.hair),
    r(12, 6, 1, 3, c.hair),
    r(20, 6, 1, 3, c.hair),
    r(13, 3, 7, 1, c.hairShade),
    r(13, 6, 7, 1, c.hair),
  ];
  switch (style) {
    case 'curly':
      return [
        r(11, 3, 2, 2, c.hair),
        r(13, 2, 3, 2, c.hair),
        r(16, 1, 3, 2, c.hair),
        r(19, 2, 2, 2, c.hair),
        r(11, 5, 2, 3, c.hair),
        r(20, 5, 2, 3, c.hair),
        r(12, 8, 1, 2, c.hair),
        r(20, 8, 1, 2, c.hair),
        ...base,
        r(14, 3, 5, 1, c.hairShade),
      ];
    case 'long':
      return [
        ...base,
        r(11, 5, 2, 7, c.hair),
        r(20, 5, 2, 7, c.hair),
        r(11, 11, 2, 2, c.hairShade),
        r(20, 11, 2, 2, c.hairShade),
        r(13, 12, 7, 1, c.hairShade),
      ];
    case 'headband':
      return [
        ...base,
        r(13, 7, 7, 1, c.trim),
        r(12, 7, 1, 1, c.trim),
        r(20, 7, 1, 1, c.trim),
        r(13, 3, 7, 1, c.hairShade),
      ];
    case 'buzz':
      return [r(12, 5, 9, 1, c.hair), r(12, 6, 1, 1, c.hair), r(20, 6, 1, 1, c.hair)];
    case 'fade':
      return [
        r(12, 4, 9, 2, c.hair),
        r(12, 6, 1, 1, c.hairShade),
        r(20, 6, 1, 1, c.hairShade),
        r(13, 3, 7, 1, c.hairShade),
      ];
    case 'short':
    default:
      return base;
  }
}

/** Head, face, torso, arms and shorts — everything that does not move. */
export function bodyRects(player: PlayerDef): PixelRect[] {
  const c = palette(player);
  const parts: PixelRect[] = [
    // head shadow + face
    r(13, 6, 7, 8, c.skin),
    r(19, 8, 1, 5, c.skinShade),
    r(12, 9, 1, 1, c.skinShade),
    r(20, 9, 1, 1, c.skinShade),
    // eyes + mouth
    r(15, 9, 1, 1, INK),
    r(18, 9, 1, 1, INK),
    r(16, 11, 2, 1, c.skinShade),
    ...hairRects(player.hairStyle, c),
    // neck
    r(15, 14, 3, 2, c.skinShade),
    // shirt body
    r(11, 16, 11, 1, c.shirt),
    r(10, 17, 13, 12, c.shirt),
    r(20, 17, 2, 12, c.shirtDark),
    r(10, 17, 1, 12, c.shirtDark),
    r(15, 16, 3, 1, c.trim),
    // chest badge
    r(13, 19, 1, 1, c.trim),
    r(19, 19, 1, 1, c.trim),
    // shirt hem
    r(10, 28, 13, 1, c.shirtDark),
    r(10, 27, 13, 1, c.shirt),
    // arms: sleeve + forearm + hand
    r(7, 17, 3, 5, c.shirt),
    r(7, 22, 2, 6, c.skin),
    r(7, 28, 2, 1, c.skinShade),
    r(22, 17, 3, 5, c.shirtDark),
    r(23, 22, 2, 6, c.skin),
    r(23, 28, 2, 1, c.skinShade),
    // sleeve cuffs
    r(7, 21, 3, 1, c.trim),
    r(22, 21, 3, 1, c.trim),
    // shorts
    r(10, 29, 13, 3, c.shorts),
    r(10, 32, 13, 1, c.shortsDark),
    r(15, 31, 1, 2, c.shortsDark),
    r(20, 29, 3, 3, c.shortsDark),
    r(10, 29, 1, 3, c.trim),
    r(21, 29, 1, 3, c.trim),
  ];
  return parts;
}

/** One leg, drawn from the hip down. Separated so it can be rotated. */
export function legRects(player: PlayerDef, side: 'left' | 'right'): PixelRect[] {
  const c = palette(player);
  const x = side === 'left' ? 11 : 17;
  return [
    r(x, 33, 4, 3, c.skin),
    r(x + 3, 33, 1, 3, c.skinShade),
    r(x, 36, 4, 5, c.socks),
    r(x + 3, 36, 1, 5, c.socksDark),
    r(x, 36, 4, 1, c.socksDark),
    r(x, 37, 4, 1, c.trim),
    r(x - 1, 41, 5, 2, c.boots),
    r(x + 3, 41, 1, 3, c.boots),
    r(x - 1, 42, 5, 1, c.ink),
  ];
}

/** Pixel football, 8 x 8. */
export function ballRects(): PixelRect[] {
  const white = '#f7f8f4';
  const dark = '#16211b';
  return [
    r(2, 0, 4, 1, white),
    r(1, 1, 6, 1, white),
    r(0, 2, 8, 4, white),
    r(1, 6, 6, 1, white),
    r(2, 7, 4, 1, white),
    r(3, 2, 2, 2, dark),
    r(0, 4, 1, 1, dark),
    r(7, 4, 1, 1, dark),
    r(3, 6, 2, 1, dark),
    r(5, 4, 1, 1, dark),
    r(2, 3, 1, 1, dark),
  ];
}

export function hairLabel(style: HairStyle): string {
  return style.charAt(0).toUpperCase() + style.slice(1);
}
