"use client";
import { useSyncExternalStore } from 'react';
import { readFromAccount, rawFromAccount, clearFromAccount, accountBackHref } from '@/lib/fromAccount';
import s from './BackToAccount.module.css';

// „Vissza a fiókomba” (lib/fromAccount.js): a naptárban és az esemény oldalán, ha a játékos a Fiókom oldalról jött
const noSubscribe = () => () => {};

export default function BackToAccount({ show = true }) {
  const raw = useSyncExternalStore(noSubscribe, rawFromAccount, () => '');
  const from = show ? readFromAccount(raw) : null;
  if (!from) return null;
  return (
    <a className={s.back} href={accountBackHref(from)} onClick={clearFromAccount} data-vissza-fiokba>
      <span aria-hidden="true">‹</span> Vissza a fiókomba
    </a>
  );
}
