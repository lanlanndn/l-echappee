import { describe, expect, it } from 'vitest';
import { DEALS } from '../src/engine/data/cards';
import { LARGE, LARGE_SMALL } from '../src/engine/data/board';
import { SLOTS } from '../src/ui/angers/slots';

describe("carte d'Angers", () => {
  it('chaque lieu des biens a au moins un bâtiment sur la carte', () => {
    const places = [
      ...DEALS.map((d) => d.place),
      ...LARGE.map((c) => (c.kind === 'business' ? c.place : undefined)),
      ...LARGE_SMALL.map((a) => a.place),
    ].filter((p): p is string => !!p);
    expect(places.length).toBeGreaterThan(30);
    for (const p of places) expect(SLOTS[p]?.length, p).toBeGreaterThan(0);
  });
});
