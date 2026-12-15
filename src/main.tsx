import { render } from 'preact';
import { useState } from 'preact/hooks';
import './style.css';
import { COLORS } from './engine/game';
import { HostSession, GuestSession, localPlayerId, randomCode, savedHostGame, forgetHostGame, adoptRelayFromUrl, type Session } from './net/session';
import { RelaySettings } from './ui/Relay';
import { Game } from './ui/Game';
import { Rules, RealLife } from './ui/Panels';
import { applyAppearance, AppearancePicker } from './ui/theme';
import { Glyph } from './ui/icons';

applyAppearance();
adoptRelayFromUrl();

const read = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

function setRoomInUrl(code: string | null) {
  const u = new URL(location.href);
  if (code) u.searchParams.set('salle', code); else { u.searchParams.delete('salle'); u.hash = ''; }
  history.replaceState(null, '', u);
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const leave = () => { session?.close(); setSession(null); setRoomInUrl(null); };
  if (session) return <Game session={session} onLeave={leave} />;
  return <Home onStart={(s) => { setRoomInUrl(s.code); setSession(s); }} />;
}

function Home({ onStart }: { onStart: (s: Session) => void }) {
  const urlCode = new URLSearchParams(location.search).get('salle')?.toUpperCase() ?? '';
  const [name, setName] = useState(read('echappee-name', ''));
  const [color, setColor] = useState(read('echappee-color', COLORS[0]));
  const [code, setCode] = useState(urlCode);
  const [modal, setModal] = useState<'rules' | 'life' | null>(null);
  const saved = savedHostGame();
  const pid = localPlayerId();
  const nameOk = name.trim().length >= 2;

  const remember = () => { write('echappee-name', name.trim()); write('echappee-color', color); };
  const create = () => { remember(); forgetHostGame(); onStart(new HostSession(randomCode(), pid, name.trim(), color)); };
  const join = () => { remember(); onStart(new GuestSession(code.trim().toUpperCase(), pid, name.trim(), color)); };
  const resume = () => { if (!saved) return; remember(); onStart(new HostSession(saved.code, pid, name.trim() || 'Hôte', color, saved.state)); };

  return (
    <div class="home">
      <section class="hero">
        <h1><Glyph name="boussole" size={40} class="brand-mark" /> L'Échappée</h1>
        <p class="lead">Le jeu de plateau en ligne pour apprendre à sortir de la course au salaire. Achetez des biens locatifs, des entreprises et des actions jusqu'à ce que vos revenus passifs paient votre vie. Puis partez au Grand Large réaliser votre projet.</p>
      </section>

      <div class="card col">
        <h2>Votre joueur</h2>
        <div class="row">
          <label class="field" style={{ flex: 1 }}>Prénom ou pseudo
            <input value={name} maxLength={16} placeholder="Camille" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
        </div>
        <div class="row" role="radiogroup" aria-label="Couleur">
          {COLORS.map((c) => (
            <button aria-label={`Couleur ${c}`} aria-checked={c === color} role="radio" class="swatch"
              style={{ background: c, outline: c === color ? '3px solid var(--ink)' : 'none' }} onClick={() => setColor(c)} />
          ))}
        </div>
      </div>

      {urlCode ? (
        <div class="card col">
          <h2>Rejoindre la salle {urlCode}</h2>
          <button class="primary big" disabled={!nameOk} onClick={join}>Rejoindre la partie</button>
          {!nameOk && <span class="tiny">Entrez un prénom pour continuer.</span>}
          <button class="ghost sm" onClick={() => { setRoomInUrl(null); setCode(''); location.reload(); }}>Créer plutôt ma propre partie</button>
        </div>
      ) : (
        <div class="grid2">
          <div class="card col">
            <h2>Créer une partie</h2>
            <p class="small muted">Votre navigateur héberge la partie : gardez cette page ouverte pendant le jeu. Vous pourrez inviter vos amis par lien et ajouter des robots.</p>
            <button class="primary big" disabled={!nameOk} onClick={create}>Créer une salle</button>
            {saved && (
              <button onClick={resume}>Reprendre la partie {saved.code} ({saved.state.phase === 'lobby' ? 'salle d\'attente' : `trimestre ${saved.state.month}`})</button>
            )}
          </div>
          <div class="card col">
            <h2>Rejoindre une partie</h2>
            <label class="field">Code de la salle
              <input value={code} maxLength={5} placeholder="ABCDE" style={{ textTransform: 'uppercase', letterSpacing: '0.2em' }}
                onInput={(e) => setCode((e.target as HTMLInputElement).value.replace(/[^a-z]/gi, ''))}
                onKeyDown={(e) => e.key === 'Enter' && nameOk && code.length === 5 && join()} />
            </label>
            <button disabled={!nameOk || code.length !== 5} onClick={join}>Rejoindre</button>
          </div>
        </div>
      )}

      <div class="features">
        <div><b>🏠 Économie française</b><span>Crédit sur 20 ans, taux d'endettement à 35 %, impôt sur le revenu, flat tax, PEA, livret A.</span></div>
        <div><b>📈 Conjoncture</b><span>Expansion, surchauffe, récession, reprise : taux, bourse et immobilier bougent pour tous.</span></div>
        <div><b>🤝 Entre amis</b><span>Enchères sur les affaires refusées, prêts entre joueurs, chat. Sans compte ni serveur.</span></div>
      </div>

      <div class="row" style={{ justifyContent: 'center' }}>
        <button class="ghost" onClick={() => setModal('rules')}>Lire les règles</button>
        <button class="ghost" onClick={() => setModal('life')}>Simulateur « Ma vraie vie »</button>
      </div>
      <RelaySettings />
      <div class="card home-appearance"><AppearancePicker /></div>
      {modal === 'rules' && <Rules onClose={() => setModal(null)} />}
      {modal === 'life' && <RealLife onClose={() => setModal(null)} />}
    </div>
  );
}

render(<App />, document.getElementById('app')!);
