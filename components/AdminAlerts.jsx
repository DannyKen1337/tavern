"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RightOutlined } from '@ant-design/icons';
import s from './AdminAlerts.module.css';

// Az admin tetején a felhívás, ha új dolog vár (2026-11-30, a felhasználó kérése; 2026-12-08: a látványterv szerint
// feltűnőbb, https://claude.ai/artifact/GNe84edhTG5JGChbLy8kdz): teendőnként egy meleg arany kártya nagy darabszámmal.
// Gépen a kártyán a részletek is (az asztalfoglalási kérések Elfogadom / Elutasítom gombbal, az új levelek feladóval és
// tárggyal: components/AdminAlertDetails.jsx), telefonon csak a fejléc és egy rövid sor (a nevek), koppintásra a helyére visz.
// Teendők: új asztalfoglalási kérés (az „Asztalfoglalás” joggal), új válasz a saját üzeneteimre, új levél a postafiókban
// (a „Beérkezett levelek” joggal). A „Később” elrejti, amíg nem jön újabb (a darabszámok szerint, böngészőlaponként).
// persistent: ez a kártya nem rejthető el (a tulajdonos beállítása a fióknál, pl. a levelekhez: amíg meg nem nyitja vagy
// valaki nem válaszol rá); ha csak ilyen van, nincs „Később” gomb.
// items: [{ key, count, text, hint, href, onClick?, persistent?, details? }] – csak a count > 0 kártyák látszanak.
// text: a darabszám utáni szöveg („asztalfoglalási kérés vár döntésre”), a szám elé kerül nagyban.
const HIDE_KEY = 'tavern-felhivas-rejtve';

export default function AdminAlerts({ items }) {
  const active = items.filter(i => i.count > 0);
  const hideable = active.filter(i => !i.persistent);
  const sig = hideable.map(i => `${i.key}:${i.count}`).join('|');
  const [hidden, setHidden] = useState(null);
  // a böngészőlap tárolója csak a böngészőben olvasható: első rajzolás után
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { try { setHidden(sessionStorage.getItem(HIDE_KEY)); } catch { setHidden(''); } }, []);
  // egy új dolog (nagyobb darabszám) újra megjeleníti: a rejtés csak pontosan erre az állapotra szól
  const dismissed = hidden !== null && sig !== '' && hidden === sig;
  const shown = dismissed ? active.filter(i => i.persistent) : active;
  const total = shown.reduce((n, i) => n + i.count, 0);
  const summary = shown.map(i => `${i.count} ${i.text}`).join(', ');

  const hide = () => { try { sessionStorage.setItem(HIDE_KEY, sig); } catch { /* */ } setHidden(sig); };

  return (
    <div aria-live="polite" aria-atomic="true">
      {shown.length > 0 && (
        <section className={s.box} aria-label={`Új teendők: ${summary}`} data-felhivas>
          <header className={s.head}>
            <span className={s.dot} aria-hidden="true" />
            <h2 className={s.title}>{total === 1 ? 'Új teendő vár rád' : `${total} új teendő vár rád`}</h2>
            {!dismissed && hideable.length > 0 && <button type="button" className={s.later} onClick={hide} data-felhivas-kesobb>Később</button>}
          </header>
          {/* gépen két oszlop; ha két részletes kártya van, azok kerülnek egymás mellé, a rövidek alájuk, teljes szélességben */}
          <div className={`${s.cards} ${shown.length > 1 ? s.cardsMany : ''}`}>
            {shown.map(i => (
              <article key={i.key} className={`${s.card} ${!i.details && shown.filter(x => x.details).length >= 2 ? s.cardWide : ''}`} data-felhivas-kartya={i.key}>
                <Link href={i.href} className={s.cardHead} data-felhivas-sor={i.key}
                  onClick={i.onClick ? (ev) => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return; ev.preventDefault(); i.onClick(); } : undefined}>
                  <span className={`${s.count} ${s.num}`}>{i.count}</span>{' '}
                  <span className={s.text}><b>{i.text}</b>{i.hint && <span className={i.details ? s.hintPhone : undefined}>{i.hint}</span>}</span>
                  <RightOutlined className={s.chev} aria-hidden="true" />
                </Link>
                {i.details && <div className={s.details}>{i.details}</div>}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
