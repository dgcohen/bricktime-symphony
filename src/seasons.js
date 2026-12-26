// THE ? BRICKS: one pattern in two colours for each season.
//
// The patterns themselves are arithmetic, drawn by the fragment shader in
// shapes.js on a grid of square cells seven rows tall. Only the colours are here.
import { SEASONS } from './config.js';
import { oklch } from './math.js';

/** Background and motif, for each season. */
const COLORS = {
  winter: [oklch(0.84, 0.045, 235), oklch(0.985, 0.004, 235)], // flakes on a cold sky
  spring: [oklch(0.84, 0.085, 130), oklch(0.88, 0.055, 355)], // a picnic cloth
  summer: [oklch(0.89, 0.12, 92), oklch(0.8, 0.075, 215)], // sun on water
  fall: [oklch(0.8, 0.095, 68), oklch(0.67, 0.12, 45)], // leaves on the turn
};

/** The two colours of a season, as [background, motif]. */
export const seasonColors = (season) => COLORS[SEASONS[season]];

/** How much of a ? brick the motif covers, for tinting its dust. */
export const MOTIF_SHARE = 0.35;
