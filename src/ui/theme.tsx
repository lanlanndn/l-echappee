import { useState } from 'preact/hooks';

/** Apparence propre à chaque joueur, gardée dans son navigateur : mode clair/sombre et couleur du tapis. */
export type Mode = 'auto' | 'light' | 'dark';

export const TABLES = [
  { id: 'sapin', label: 'Vert sapin', h: 155, s: 22 },
  { id: 'ocean', label: 'Bleu océan', h: 205, s: 26 },
  { id: 'bordeaux', label: 'Bordeaux', h: 350, s: 22 },
  { id: 'prune', label: 'Prune', h: 280, s: 16 },
  { id: 'sable', label: 'Sable', h: 36, s: 26 },
  { id: 'ardoise', label: 'Ardoise', h: 215, s: 8 },
] as const;

export type TableId = (typeof TABLES)[number]['id'];
type Appearance = { mode: Mode; table: TableId };

const KEY = 'echappee-apparence';
const DEFAULT: Appearance = { mode: 'auto', table: 'sapin' };

function load(): Appearance {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && ['auto', 'light', 'dark'].includes(v.mode) && TABLES.some((t) => t.id === v.table)) return v;
  } catch { /* stockage indisponible */ }
  return DEFAULT;
}

export function applyAppearance(a: Appearance = load()) {
  const root = document.documentElement;
  if (a.mode === 'auto') delete root.dataset.theme; else root.dataset.theme = a.mode;
  const t = TABLES.find((x) => x.id === a.table) ?? TABLES[0];
  root.style.setProperty('--table-h', String(t.h));
  root.style.setProperty('--table-s', `${t.s}%`);
}

/** Couleur d'aperçu d'un tapis, pour les pastilles du sélecteur. */
export const tableSwatch = (t: (typeof TABLES)[number]) => `hsl(${t.h} ${Math.min(60, t.s * 2)}% 36%)`;

export function AppearancePicker() {
  const [a, setA] = useState(load);
  const set = (next: Appearance) => {
    setA(next);
    applyAppearance(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* stockage indisponible */ }
  };
  const modes: [Mode, string][] = [['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']];
  return (
    <div class="appearance">
      <span class="label">Apparence</span>
      <div class="seg" role="radiogroup" aria-label="Mode d'affichage">
        {modes.map(([m, l]) => (
          <button role="radio" aria-checked={a.mode === m} class={a.mode === m ? 'on' : ''} onClick={() => set({ ...a, mode: m })}>{l}</button>
        ))}
      </div>
      <div class="table-swatches" role="radiogroup" aria-label="Couleur du tapis">
        {TABLES.map((t) => (
          <button role="radio" aria-checked={a.table === t.id} aria-label={t.label} title={t.label}
            class={`table-swatch ${a.table === t.id ? 'on' : ''}`} style={{ background: tableSwatch(t) }}
            onClick={() => set({ ...a, table: t.id })} />
        ))}
      </div>
    </div>
  );
}
