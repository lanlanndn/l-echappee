import { useState } from 'preact/hooks';
import { savedRelay, saveRelay, type Relay } from '../net/session';

/** Lit la configuration copiée depuis un fournisseur TURN (JSON ou extrait JavaScript, comme celui de Metered). */
export function parseRelay(text: string): Relay | null {
  const urls = [...new Set(text.match(/turns?:[^\s"',\]}]+/g) ?? [])];
  const user = text.match(/username["']?\s*[:=]\s*["']([^"']+)["']/)?.[1];
  const cred = text.match(/credential["']?\s*[:=]\s*["']([^"']+)["']/)?.[1];
  if (!urls.length || !user || !cred) return null;
  return { urls, username: user, credential: cred };
}

/** Réglage du relais TURN, nécessaire quand deux appareils n'arrivent pas à se relier directement. */
export function RelaySettings({ open = false, onSaved }: { open?: boolean; onSaved?: () => void }) {
  const [relay, setRelay] = useState(savedRelay());
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const parsed = text.trim() ? parseRelay(text) : null;

  const save = () => {
    if (!parsed) return;
    saveRelay(parsed);
    setRelay(parsed);
    setText('');
    setMsg('Relais enregistré sur cet appareil.');
    onSaved?.();
  };
  const remove = () => { saveRelay(null); setRelay(null); setMsg('Relais retiré.'); };

  return (
    <details class="card col relay" open={open}>
      <summary><b>Relais de connexion</b> <span class="tiny muted">{relay ? '· activé' : '· facultatif'}</span></summary>
      <p class="small muted">
        Si un joueur reste bloqué sur « Connexion… », c'est que son réseau empêche la liaison directe entre appareils.
        Un relais (serveur TURN) fait alors passer les données. Il suffit de le régler chez l'hôte : il est inclus dans le lien d'invitation.
      </p>
      {relay ? (
        <div class="row">
          <span class="small">✅ {relay.urls[0].replace(/^turns?:/, '').split('?')[0]} ({relay.urls.length} adresse{relay.urls.length > 1 ? 's' : ''}), identifiant {relay.username.slice(0, 6)}…</span>
          <button class="ghost sm" onClick={remove}>Retirer</button>
        </div>
      ) : (
        <ol class="small">
          <li>Créez un compte gratuit sur <a href="https://www.metered.ca/stun-turn" target="_blank" rel="noreferrer">metered.ca</a>, rubrique TURN Server.</li>
          <li>Ouvrez vos identifiants (« Show ICE Servers Array ») et copiez tout le bloc.</li>
          <li>Collez-le ci-dessous puis enregistrez.</li>
        </ol>
      )}
      <label class="field">{relay ? 'Remplacer par une autre configuration' : 'Configuration du relais'}
        <textarea rows={3} value={text} placeholder={'[{ urls: "turn:…", username: "…", credential: "…" }]'}
          onInput={(e) => { setText((e.target as HTMLTextAreaElement).value); setMsg(''); }} />
      </label>
      {text.trim() && !parsed && <span class="tiny bad-text">Je ne trouve pas d'adresse « turn: » avec un username et un credential dans ce texte.</span>}
      {parsed && <span class="tiny">Trouvé : {parsed.urls.length} adresse{parsed.urls.length > 1 ? 's' : ''} de relais.</span>}
      <div class="row">
        <button class="primary" disabled={!parsed} onClick={save}>Enregistrer le relais</button>
        {msg && <span class="tiny">{msg}</span>}
      </div>
    </details>
  );
}
