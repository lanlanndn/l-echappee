import type { EcoPhase } from '../engine/types';
import type { LargeEvent, ManegeCell } from '../engine/data/board';

/** Pictogrammes au trait (grille 24 × 24), utilisés à la place des émojis sur le plateau et dans l'interface. */
export const GLYPHS = {
  idee: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
  hausse: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  baisse: 'M3 7l6 6 4-4 8 8M15 17h6v-6',
  alerte: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  coeur: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z',
  coeurBrise: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8zM12 5.7l-2 4.3 3 2-2 4',
  bebe: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9 11h.01M15 11h.01M10 15c1.2.8 2.8.8 4 0M11 3.2c0 1.6 1 2.6 2.4 2.6',
  banque: 'M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18',
  formation: 'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5M22 9v6',
  don: 'M11 14h2a2 2 0 0 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16M7 20l1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9M16 3.5a1.8 1.8 0 0 1 3 0 1.8 1.8 0 0 1 0 2.6L16 9l-3-2.9a1.8 1.8 0 0 1 3-2.6z',
  etoile: 'M12 2l3 7 7 .6-5.3 4.7 1.6 7.2L12 17.8 5.7 21.5l1.6-7.2L2 9.6 9 9z',
  recu: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6M9 16h4',
  balance: 'M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z',
  soleil: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  flamme: 'M12 22c4 0 7-3 7-7 0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-2 2-5 5-5 8 0 4 3 7 7 7z',
  pluie: 'M17 15a4 4 0 0 0 0-8 6 6 0 0 0-11.6 1.5A3.5 3.5 0 0 0 6 15zM8 19l-1 2M12 19l-1 2M16 19l-1 2',
  pousse: 'M12 21v-9M12 12c0-4 3-7 8-7 0 5-3 7-8 7zM12 14c0-3-2-5-7-5 0 4 2 5 7 5z',
  boussole: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20M16 8l-2.5 5.5L8 16l2.5-5.5z',
  chrono: 'M12 5a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 9v4l2 2M9 2h6',
  lien: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
  de: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 8h.01M16 16h.01M12 12h.01',
  vague: 'M2 12c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 18c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2',
  entreprise: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 10h.01M15 10h.01',
} as const;

export type GlyphName = keyof typeof GLYPHS;

export const Glyph = ({ name, size = 18, class: cls }: { name: GlyphName; size?: number; class?: string }) => (
  <svg class={cls} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={GLYPHS[name]} /></svg>
);

/** Le même pictogramme, posé à l'intérieur d'un <svg> (plateau). */
export const SvgGlyph = ({ name, x, y, size, color = '#fff', width = 2.2 }: { name: GlyphName; x: number; y: number; size: number; color?: string; width?: number }) => (
  <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`} fill="none" stroke={color} stroke-width={width}
    stroke-linecap="round" stroke-linejoin="round" pointer-events="none"><path d={GLYPHS[name]} /></g>
);

export const CELL_GLYPH: Record<ManegeCell, GlyphName> = {
  deal: 'idee', market: 'hausse', imprevu: 'alerte', vie: 'coeur', bebe: 'bebe',
  chomage: 'baisse', don: 'don', banque: 'banque', formation: 'formation',
};

export const EVENT_GLYPH: Record<LargeEvent['kind'], GlyphName> = {
  don: 'don', controle: 'recu', proces: 'balance', divorce: 'coeurBrise', krach: 'baisse',
};

export const PHASE_GLYPH: Record<EcoPhase, GlyphName> = {
  expansion: 'soleil', surchauffe: 'flamme', recession: 'pluie', reprise: 'pousse',
};

/** Couleurs du Grand Large. */
export const LARGE_COLORS = { business: '#2C5A49', dream: '#B8456C', event: '#7D6E5E', don: '#2E7D74' };
