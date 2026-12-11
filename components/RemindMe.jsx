"use client";
import { useState, useSyncExternalStore } from 'react';
import { canNotify, remindMe } from '@/lib/publicPush';
import s from './RemindMe.module.css';

const never = () => () => {};

// „Emlékeztess a verseny előtt” a jelentkezés után (lib/eventReminder.js): csak ott látszik, ahol a telefonos értesítés működik
// (iPhone-on a kezdőképernyőre tett alkalmazásban). token: a jelentkezés leiratkozó tokenje.
export default function RemindMe({ token }) {
  const can = useSyncExternalStore(never, canNotify, () => false);
  const [state, setState] = useState(''); // '' | 'busy' | 'done' | hibaüzenet
  if (!can) return null;
  const ask = async () => {
    setState('busy');
    try { await remindMe(token); setState('done'); } catch (e) { setState(e.message || 'Most nem sikerült. Próbáld újra.'); }
  };
  return (
    <div className={s.box} data-emlekezteto={state === 'done' ? 'be' : 'ki'}>
      {state === 'done'
        ? <p role="status">Kész: a verseny előtti estén szólunk a telefonodon. Onnan egy koppintással le is iratkozhatsz.</p>
        : <>
          <p>Szóljunk a telefonodon a verseny előtti estén? Onnan egy koppintással le is iratkozhatsz, ha mégsem tudsz jönni.</p>
          <button type="button" onClick={ask} disabled={state === 'busy'} data-emlekeztess>{state === 'busy' ? 'Egy pillanat…' : 'Emlékeztess a verseny előtt'}</button>
          {state && state !== 'busy' && <p className={s.error} role="alert">{state}</p>}
        </>}
    </div>
  );
}
