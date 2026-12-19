"use client";
import { useState } from 'react';
import { STORE_IDS, GAMES, TOPICS, cleanPrefs, defaultPrefs } from '@/lib/playerPrefs';
import { canNotify, saveNotifications } from '@/lib/publicPush';
import { toast } from '@/lib/toast';
import Tick from './ui/Tick';
import s from './PlayerPrefs.module.css';

// A játékosfiók érdeklődése és értesítései (lib/playerPrefs.js): az első belépés után kérdésként (onboarding), utána a
// „Fiókom” oldalon. A push a jelenlegi készüléken kapcsol be (a böngésző engedélyével), és a fiókhoz kötődik, így a
// beállítás változása minden készülékére érvényes.
const STORE_LABELS = { debrecen: 'Tavern Debrecen', jatekceh: 'JátékCéh', miskolc: 'Tavern Miskolc' };
const flip = (list, x) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);

async function savePrefs(prefs) {
  const res = await fetch('/api/fiok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'PREFS', prefs }) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Most nem sikerült menteni. Próbáld újra.');
  return data.account;
}

// onboarding: az első kérdés (más gombok, „Most nem”); back: hová menjen tovább a mentés után (az első kérdésnél)
export default function PlayerPrefs({ account, onSaved, onboarding = false, back = '' }) {
  const start = account.prefs || defaultPrefs();
  const [stores, setStores] = useState(start.stores);
  const [games, setGames] = useState(start.games); // üres: minden játék
  const [topics, setTopics] = useState(start.topics);
  const [email, setEmail] = useState(!!start.email && !!account.email);
  const [push, setPush] = useState(!!start.push);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null); // { text, error }

  const go = async (prefs, kind) => {
    setBusy(kind); setNote(null);
    try {
      const saved = await savePrefs(prefs);
      let pushNote = '';
      // push a jelenlegi készüléken: a böngésző engedélyével, a fiókhoz kötve
      if (prefs.push) {
        if (canNotify()) {
          try { await saveNotifications({ stores: prefs.stores, games: prefs.games, account: true }); } catch (e) { pushNote = ` A push értesítés ezen a készüléken nem kapcsolt be: ${e.message}`; }
        } else pushNote = ' Ezen a készüléken a push értesítés nem kapcsolható be (iPhone-on csak a kezdőképernyőre tett Tavern alkalmazásban). Ott nyisd meg a Fiókom oldalt, és mentsd el újra.';
      }
      onSaved?.(saved);
      if (onboarding && back && !pushNote) { window.location.href = back; return; }
      const text = kind === 'skip' ? 'Rendben, most nem kérsz értesítést. A Fiókom oldalon bármikor bekapcsolhatod.' : 'Elmentettük a beállításaidat.';
      if (pushNote) setNote({ text: `${text}${pushNote}`, error: true });
      else toast(text);
    } catch (e) {
      setNote({ text: e.message, error: true });
    } finally {
      setBusy('');
    }
  };
  const submit = (e) => { e.preventDefault(); go(cleanPrefs({ stores, games, topics, email, push }), 'save'); };
  const skip = () => go(defaultPrefs(), 'skip');
  const nothing = !email && !push;

  return (
    <form className={s.form} onSubmit={submit} noValidate data-fiok-ertesitesek={onboarding ? 'elso' : ''}>
      <fieldset className={s.group}>
        <legend>Melyik bolt érdekel?</legend>
        <div className={s.chips}>
          {STORE_IDS.map(id => <label key={id} className={s.chip}><input type="checkbox" checked={stores.includes(id)} onChange={() => setStores(v => flip(v, id))} data-bolt={id} /><span><Tick />{STORE_LABELS[id]}</span></label>)}
        </div>
      </fieldset>
      <fieldset className={s.group}>
        <legend>Melyik játék?</legend>
        <div className={s.chips}>
          <label className={s.chip}><input type="checkbox" checked={!games.length} onChange={() => setGames([])} data-jatek="mind" /><span><Tick />Mindegyik</span></label>
          {GAMES.map(g => <label key={g} className={s.chip}><input type="checkbox" checked={games.includes(g)} onChange={() => setGames(v => flip(v, g))} data-jatek={g} /><span><Tick />{g}</span></label>)}
        </div>
      </fieldset>
      <fieldset className={s.group}>
        <legend>Miről szóljunk?</legend>
        <div className={s.chips}>
          {TOPICS.map(([id, label]) => <label key={id} className={s.chip}><input type="checkbox" checked={topics.includes(id)} onChange={() => setTopics(v => flip(v, id))} data-tema={id} /><span><Tick />{label}</span></label>)}
        </div>
      </fieldset>
      <fieldset className={s.group}>
        <legend>Hogyan értesítsünk?</legend>
        <label className={s.row}>
          <span className="tv-check"><input type="checkbox" className="tv-check-input" checked={email} disabled={!account.email} onChange={(e) => setEmail(e.target.checked)} data-mod="email" /><Tick /></span>
          <span><b>E-mailben</b><small>{account.email ? account.email : 'Ehhez megerősített e-mail-cím kell (a Discordban, vagy köss hozzá Google-fiókot).'}</small></span>
        </label>
        <label className={s.row}>
          <span className="tv-check"><input type="checkbox" className="tv-check-input" checked={push} onChange={(e) => setPush(e.target.checked)} data-mod="push" /><Tick /></span>
          <span><b>Push értesítés a telefonon vagy a böngészőben</b><small>A mentéskor a böngésző engedélyt kér. iPhone-on a kezdőképernyőre tett Tavern alkalmazásban működik.</small></span>
        </label>
        {nothing && <p className={s.hint}>Így nem küldünk értesítést.</p>}
      </fieldset>
      {note && <p className={note.error ? s.error : s.good} role="status" data-ertesites-uzenet>{note.text}</p>}
      <div className={s.actions}>
        <button type="submit" className={s.primary} disabled={!!busy || !stores.length} data-ertesites-mentes>{busy === 'save' ? 'Mentés…' : onboarding ? 'Mentés és tovább' : 'Mentés'}</button>
        {onboarding && <button type="button" className={s.ghost} disabled={!!busy} onClick={skip} data-ertesites-kesobb>Most nem</button>}
      </div>
      <p className={s.small}>Bármikor módosíthatod. Minden levél alján le is iratkozhatsz.</p>
    </form>
  );
}
