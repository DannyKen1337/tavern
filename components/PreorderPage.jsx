"use client";
import { useState } from 'react';
import Link from 'next/link';
import { getGameConfig, getGameColor } from '@/lib/gameConfig';
import { groupByGame, maxSelectable, formatPrice, storesText, pickupOptions, storeLabel } from '@/lib/preorders';
import { Field, Progress, ErrorSummary, SubmitButton, Success, ICONS } from '@/components/FormKit';
import PreorderContact from '@/components/PreorderContact';
import { AccountStrip } from '@/components/PlayerLogin';
import Tick from '@/components/ui/Tick';
import s from './PreorderPage.module.css';
import { ArrowLabel } from '@/components/ui/LinkText';
// a jogi oldalak (a weboldalon: /adatkezeles, /aszf; NEXT_PUBLIC_PRIVACY_URL / NEXT_PUBLIC_TERMS_URL felülírhatja)
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL || '/adatkezeles';
// a kis jogi linkek is legalább 44 px magasan koppinthatók (a szöveg sorában)
const TERMS_URL = process.env.NEXT_PUBLIC_TERMS_URL || '/aszf';


// Nyilvános előrendelő (feliratkozási) oldal. focusId: a megosztott linkben megadott termék (?termek=...),
// ilyenkor csak az a termék látszik, előre kiválasztva. A felépítés a régi (1. mit kérsz, 2. elérhetőségek); az űrlap
// elemei a FormKitből jönnek. A termékek egész kártyára kattintva választhatók, az összeg és a gomb az űrlap után (nem ragad alulra).
const DEFAULT_LOGO = '/jatekok/egyeb.png';
const FIELDS = ['name', 'email', 'phone'];
const LABELS = { items: 'Termék', pickup: 'Átvétel helye', name: 'Teljes név', email: 'E-mail cím', phone: 'Telefonszám' };

function check(field, value) {
  const v = value.trim();
  if (field === 'name') return v ? '' : 'Add meg a teljes neved.';
  if (field === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Érvényes e-mail címet adj meg (pl. nev@pelda.hu).';
  const digits = v.replace(/\D/g, '').length;
  return /^\+?[\d ()/-]{6,25}$/.test(v) && digits >= 6 && digits <= 15 ? '' : 'Érvényes telefonszámot adj meg (pl. +36 30 123 4567).';
}

// Darabszám: gombokkal vagy beírással, 1 és a termékre érvényes felső határ között
function QuantityStepper({ value, onChange, label, max }) {
  return (
    <div className={s.stepper} role="group" aria-label={`${label}: darabszám`} onClick={(e) => e.preventDefault()}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="Kevesebb">−</button>
      <input type="number" inputMode="numeric" min={1} max={max} value={value} aria-label={`${label}: darabszám`}
        onChange={(e) => { const n = parseInt(e.target.value, 10); if (Number.isFinite(n)) onChange(n); }} />
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Több">+</button>
    </div>
  );
}

// embed: a weboldal ablakában, beépítve (?embed=1): kompakt, nagy fejléc nélkül (az ablak tetején ott a termék neve)
const privacyText = (
  <>
    A nevedet, az e-mail címedet és a telefonszámodat csak a bolt munkatársai látják. Kizárólag az előrendelés intézéséhez (értesítés, átvétel) használjuk, harmadik félnek nem adjuk át, és az előrendelés lezárása után legfeljebb 6 hónappal automatikusan töröljük.
    <a className={s.privacyLink} href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Adatkezelési tájékoztató</a>
  </>
);

const Shell = ({ children, embed }) => <main className={`${s.page} ${embed ? s.embed : ''}`}><div className={s.wrap}>{children}</div></main>;
// contact: a „Kérdésed van? Írj nekünk” gomb (és lenyitva az üzenetküldő), a fejléc alján
const Header = ({ subtitle, game, storeName, showAll, embed, contact }) => (embed ? (
  <>
    {showAll && <nav className={s.embedTop}><a className={s.allLink} href="/elorendeles?embed=1"><ArrowLabel text="Összes előrendelés ›" /></a></nav>}
    {contact}
  </>
) : (
  <>
    <header className={s.head}>
      <p className={s.kicker} data-bolt-fejlec={storeName || undefined}>{storeName || 'Tavern'}{game ? ` · ${game}` : ''}</p>
      <h1 className={s.title}>Előrendelés</h1>
      {subtitle && <p className={s.sub}>{subtitle}</p>}
      {showAll && <a className={s.allLink} href="/elorendeles"><ArrowLabel text="Összes előrendelés ›" /></a>}
    </header>
    {contact}
  </>
));

// game: játék-link (?jatek=) esetén a játék neve; store / storeName: bolt-link (?bolt=) esetén a bolt; ilyenkor és
// termék-linknél „Összes előrendelés” link az összesítőre
// account / providers: a belépett játékos és az elérhető belépési módok (lib/playerAccount.js); belépve a név és az e-mail ki van töltve
export default function PreorderPage({ products = [], focusId = null, game = null, store = null, storeName = null, maintenance = false, loadError = false, embed = false, account = null, providers = [] }) {
  const focused = focusId ? products.find(p => p.id === focusId) : null;
  const shown = focused ? [focused] : products;
  const [selected, setSelected] = useState(() => (focused && maxSelectable(focused, focused.remaining) > 0 ? { [focused.id]: 1 } : {}));
  const [values, setValues] = useState({ name: account?.name || '', email: account?.email || '', phone: '', website: '' });
  const [touched, setTouched] = useState({});
  const [serverErrors, setServerErrors] = useState({});
  const [tries, setTries] = useState(0);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // az ÁSZF elfogadása: nélküle nem lehet előrendelni és megvenni (a szerver is ellenőrzi)
  const [terms, setTerms] = useState(false);
  // átvétel helye: a kiválasztott termékek boltjai közül (a bolt linkjéről jövőnek az a bolt az alap)
  const [pick, setPick] = useState(store || '');
  const [result, setResult] = useState(null);
  const contact = <PreorderContact productId={focused?.id || null} initial={{ name: values.name.trim(), email: values.email.trim() }} />;

  if (maintenance) return <Shell embed={embed}><Header embed={embed} /><div className={`${s.panel} ${s.center}`}><p className={s.p}>Az előrendelés átmenetileg nem elérhető. Kérjük, nézz vissza később!</p></div></Shell>;
  if (loadError) return <Shell embed={embed}><Header embed={embed} /><div className={`${s.panel} ${s.center}`}><p className={s.p}>Az oldal most nem tölthető be. Kérjük, próbáld újra pár perc múlva.</p></div></Shell>;

  const notFoundNotice = focusId && !focused && (
    <div className={s.notice}>Ennek a terméknek az előrendelése már lezárult, vagy a link hibás.{products.length > 0 ? ' Alább a jelenleg nyitott előrendeléseket látod.' : ''}</div>
  );

  if (products.length === 0) {
    return <Shell embed={embed}><Header embed={embed} contact={contact} storeName={storeName} showAll={!!storeName} />{notFoundNotice}<div className={`${s.panel} ${s.center}`}><p className={s.p}>{storeName ? `A(z) ${storeName} boltban jelenleg nincs nyitott előrendelés.` : 'Jelenleg nincs nyitott előrendelés.'}</p></div></Shell>;
  }

  const chosen = shown.filter(p => selected[p.id]);
  // Végösszeg a kiválasztott, árral rendelkező termékekből (null, ha egyiknek sincs ára)
  const priced = chosen.filter(p => p.price !== null && p.price !== undefined);
  const totalPrice = priced.length ? priced.reduce((sum, p) => sum + p.price * selected[p.id], 0) : null;
  const hasUnpriced = priced.length > 0 && priced.length < chosen.length;
  // Átvétel helye (a felhasználó kérése, 2026-12-01): ahol mindegyik kiválasztott termék átvehető; egy lehetőségnél az
  // csak az új (pickupChoice) termékeknél; a már futó előrendeléseknél nincs választó
  const asking = chosen.filter(p => p.pickupChoice);
  const options = asking.length ? pickupOptions(asking) : [];
  const pickup = options.includes(pick) ? pick : (options.length === 1 ? options[0] : '');
  const pickupError = serverErrors.pickup || (asking.length && !options.length ? 'A kiválasztott termékek nem vehetők át ugyanabban a boltban. Kérjük, külön add le az előrendelésüket.' : '')
    || (tries > 0 && options.length > 1 && !pickup ? 'Válaszd ki, melyik boltban veszed át.' : '');
  const toggle = (id) => {
    setSelected(sel => { const next = { ...sel }; if (next[id]) delete next[id]; else next[id] = 1; return next; });
    if (serverErrors.items) setServerErrors(err => ({ ...err, items: '' }));
  };
  const maxOf = (id) => { const p = shown.find(x => x.id === id); return p ? maxSelectable(p, p.remaining) : 1; };
  const setQty = (id, qty) => setSelected(sel => ({ ...sel, [id]: Math.min(maxOf(id), Math.max(1, qty)) }));
  const set = (f) => (e) => {
    setValues(v => ({ ...v, [f]: e.target.value }));
    if (serverErrors[f]) setServerErrors(err => ({ ...err, [f]: '' }));
  };
  const leave = (f) => () => { if (values[f]) setTouched(t => ({ ...t, [f]: true })); };
  const itemsError = serverErrors.items || (tries > 0 && chosen.length === 0 ? 'Válassz legalább egy terméket.' : '');
  const errorOf = (f) => serverErrors[f] || ((touched[f] || tries > 0) ? check(f, values[f]) : '');
  const okOf = (f) => !!values[f].trim() && !check(f, values[f]) && !serverErrors[f];
  const done = (chosen.length > 0 && (pickup || !asking.length) ? 1 : 0) + FIELDS.filter(okOf).length;

  // „Megveszem most”: egy kiválasztott termék, amelynek van Stripe linkje. Előbb bekerül a listába (fizetés nélkül is),
  // utána a Stripe fizetési oldala nyílik meg (a weboldal ablakában új lapon, mert a Stripe nem nyílik meg beágyazva).
  const buyable = chosen.length === 1 && chosen[0].buyNow;
  const buyHint = chosen.length > 1 && chosen.some(p => p.buyNow);
  const submit = async (e, buyNow = false) => {
    e?.preventDefault();
    if (submitting) return;
    setTries(n => n + 1);
    if (chosen.length === 0 || (asking.length && !pickup) || FIELDS.some(f => check(f, values[f]))) return;
    if (buyNow && !buyable) return;
    if (!terms) return;
    // A lapot még a kattintásra kell megnyitni, különben a böngésző letiltja (a cím a mentés után kerül bele)
    let tab = null;
    if (buyNow && embed) { try { tab = window.open('', '_blank'); if (tab) tab.opener = null; } catch { tab = null; } }
    setSubmitting(true);
    setFormError('');
    try {
      const res = await fetch('/api/preorders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: values.name.trim(),
          email: values.email.trim().toLowerCase(),
          phone: values.phone.trim(),
          website: values.website,
          items: chosen.map(p => ({ productId: p.id, quantity: selected[p.id] })),
          ...(asking.length ? { pickupStore: pickup } : {}),
          ...(buyNow ? { buyNow: true } : {}),
          acceptTerms: true,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error) {
        tab?.close();
        const msg = (data && data.error) || 'Az előrendelés most nem sikerült. Próbáld újra később.';
        if (data?.field) setServerErrors(err => ({ ...err, [data.field]: msg }));
        else setFormError(msg);
        return;
      }
      const checkoutUrl = typeof data.checkoutUrl === 'string' && data.checkoutUrl.startsWith('https://') ? data.checkoutUrl : null;
      setResult({ items: chosen.map(p => ({ name: p.name, quantity: selected[p.id], price: p.price })), pickup: asking.length ? pickup : '', total: totalPrice, updated: data.updated, mailSent: data.mailSent, checkoutUrl, tabOpened: !!(tab && checkoutUrl) });
      if (checkoutUrl) {
        if (tab) tab.location.href = checkoutUrl;
        else if (!embed) window.location.assign(checkoutUrl);
      } else tab?.close();
    } catch {
      tab?.close();
      setFormError('Hálózati hiba történt. Ellenőrizd az internetkapcsolatot, és próbáld újra.');
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <Shell embed={embed}>
        <Header embed={embed} contact={contact} />
        <div className={s.panel}>
          <Success title={result.checkoutUrl ? 'Köszönjük, hogy feliratkoztál!' : 'Köszönjük, megkaptuk az előrendelésed!'}>
            <ul className={s.summaryList}>
              {result.items.map(i => <li key={i.name}><b>{i.name}</b> – {i.quantity} db{i.price !== null && i.price !== undefined ? ` × ${formatPrice(i.price)}` : ''}</li>)}
            </ul>
            {result.total !== null && <p className={s.p}>Végösszeg: <b>{formatPrice(result.total)}</b></p>}
            {result.pickup && <p className={s.p} data-atvetel-kesz>Átvétel: <b>{storeLabel(result.pickup)}</b></p>}
            {result.updated > 0 && <p className={s.muted}>Erre a termékre ezzel az e-mail címmel már volt előrendelésed, azt frissítettük.</p>}
            {result.checkoutUrl && (
              <div className={s.payBox} data-fizetes>
                <p className={s.muted}>{result.tabOpened ? 'A fizetés új lapon nyílt meg, a Stripe biztonságos oldalán.' : 'A fizetés a Stripe biztonságos oldalán történik.'} Ha nem nyílt meg, vagy félbehagytad:</p>
                <a className={s.payLink} href={result.checkoutUrl} {...(embed ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>Tovább a fizetéshez</a>
              </div>
            )}
            <p className={s.muted}>Amikor a termék megérkezik, a megadott elérhetőségeiden keresünk.{result.mailSent ? (result.checkoutUrl ? ' A visszaigazolást és a fizetési linket elküldtük e-mailben.' : ' A visszaigazolást elküldtük e-mailben.') : ''}</p>
          </Success>
        </div>
        {!embed && <nav className={s.back}><Link href="/naptar">Eseménynaptár</Link></nav>}
      </Shell>
    );
  }

  const summary = tries > 0 ? [
    ...(itemsError ? [{ id: `termek-${shown[0].id}`, label: LABELS.items, message: itemsError }] : []),
    ...(!itemsError && pickupError ? [{ id: options.length ? `atvetel-${options[0]}` : `termek-${chosen[0]?.id || shown[0].id}`, label: LABELS.pickup, message: pickupError }] : []),
    ...FIELDS.filter(f => errorOf(f)).map(f => ({ id: `elo-${f}`, label: LABELS[f], message: errorOf(f) })),
  ] : [];

  return (
    <Shell embed={embed}>
      <Header embed={embed} game={game} storeName={storeName} showAll={!!(focused || game || storeName)} contact={contact} subtitle={focused ? 'Add meg az adataidat, és jelezd, hány darabot kérsz.' : game ? `A(z) ${game} előrendelései${storeName ? ` (${storeName})` : ''}. Válaszd ki, mire szeretnél feliratkozni.` : storeName ? `A(z) ${storeName} előrendelései. Válaszd ki, mire szeretnél feliratkozni.` : 'Válaszd ki, mire szeretnél feliratkozni, és add meg az elérhetőségeidet.'} />
      {notFoundNotice}
      <form onSubmit={submit} noValidate className={s.form}>
        {!embed && <Progress done={done} total={1 + FIELDS.length} />}
        <ErrorSummary items={summary} version={tries} />

        <section className={s.panel} aria-labelledby="elo-1">
          <h2 id="elo-1" className={`${s.h2} ${embed && focused ? s.srOnly : ''}`}><span className={s.step}>1</span>Mit szeretnél előrendelni?</h2>
          <div className={s.groups}>
            {groupByGame(shown).map(({ game, items }) => (
              <section key={game} aria-label={game}>
                <div className={`${s.game} ${embed && focused ? s.srOnly : ''}`}>
                  <img src={getGameConfig(game).logo || DEFAULT_LOGO} alt="" onError={(e) => { e.currentTarget.src = DEFAULT_LOGO; }} />
                  <h3 style={{ color: getGameColor({ category: game }) === '#a3a3ab' ? '#E0D6C8' : getGameColor({ category: game }) }}>{game}</h3>
                </div>
                <div className={s.items}>
                  {items.map(p => {
                    const isOn = !!selected[p.id];
                    const max = maxSelectable(p, p.remaining);
                    const soldOut = max === 0;
                    return (
                      <label key={p.id} className={`${s.item} ${isOn ? s.itemOn : ''} ${soldOut ? s.itemOut : ''}`} data-termek={p.id}>
                        <input id={`termek-${p.id}`} type="checkbox" className={s.checkInput} checked={isOn} disabled={soldOut} onChange={() => toggle(p.id)} />
                        <span className={s.check} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" /></svg></span>
                        <span className={s.itemText}>
                          <b className={s.itemName}>{p.name}</b>
                          {p.price !== null && p.price !== undefined && <span className={s.price}>{formatPrice(p.price)}{isOn && selected[p.id] > 1 ? <span className={s.muted}> · {selected[p.id]} db: {formatPrice(p.price * selected[p.id])}</span> : null}</span>}
                          {soldOut && <span className={s.soldOut}>Elfogyott</span>}
                          {p.releaseDate && <span className={s.release}>Megjelenés: {p.releaseDate}</span>}
                          {p.stores?.length > 0 ? <span className={s.meta} data-atvetel>Átvétel: {storesText(p)}</span> : !store && <span className={s.meta} data-atvetel>Átvétel: bármelyik boltunkban</span>}
                          {!soldOut && (p.perPersonLimit > 0 || p.remaining !== null) && (
                            <span className={`${s.meta} ${s.num}`}>{[p.perPersonLimit > 0 && `Személyenként legfeljebb ${p.perPersonLimit} db`, p.remaining !== null && `Még ${p.remaining} db foglalható`].filter(Boolean).join(' · ')}</span>
                          )}
                          {p.buyNow && !soldOut && <span className={s.meta}>Most azonnal ki is fizetheted</span>}
                          {p.description && <span className={s.desc}>{p.description}</span>}
                        </span>
                        {isOn && <QuantityStepper value={selected[p.id]} onChange={(q) => setQty(p.id, q)} label={p.name} max={max} />}
                      </label>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
          {itemsError && <p className={s.itemsError}>{itemsError}</p>}
          {asking.length > 0 && (options.length > 1 ? (
            <fieldset className={s.pickup} data-atvetel-valaszto aria-describedby={pickupError ? 'atvetel-hiba' : undefined}>
              <legend className={s.pickupTitle}>Melyik boltban veszed át?</legend>
              <div className={s.pickupList}>
                {options.map(id => (
                  <label key={id} className={`${s.pickupOpt} ${pickup === id ? s.pickupOn : ''}`} data-atvetel-bolt={id}>
                    <input id={`atvetel-${id}`} type="radio" name="atvetel" value={id} className={s.checkInput} checked={pickup === id}
                      onChange={() => { setPick(id); if (serverErrors.pickup) setServerErrors(err => ({ ...err, pickup: '' })); }} />
                    <span className={s.radio} aria-hidden="true" />
                    <span>{storeLabel(id)}</span>
                  </label>
                ))}
              </div>
              {pickupError && <p id="atvetel-hiba" className={s.itemsError}>{pickupError}</p>}
            </fieldset>
          ) : options.length === 1 ? (
            <p className={s.pickupOne} data-atvetel-egy>Átvétel: <b>{storeLabel(options[0])}</b></p>
          ) : pickupError && <p className={s.itemsError} data-atvetel-nincs>{pickupError}</p>)}
        </section>

        <section className={`${s.panel} ${s.fields}`} aria-labelledby="elo-2">
          <h2 id="elo-2" className={s.h2}>{!(embed && focused) && <span className={s.step}>2</span>}Elérhetőségeid</h2>
          <AccountStrip account={account} providers={providers} embed={embed} text="Belépve kitöltjük helyetted." />
          {!account && providers.length > 0 && <p className={s.or} aria-hidden="true">vagy add meg kézzel</p>}
          <Field id="elo-name" label="Teljes név" icon={ICONS.user} value={values.name} onChange={set('name')} onBlur={leave('name')}
            error={errorOf('name')} ok={okOf('name')} maxLength={120} autoComplete="name" enterKeyHint="next" />
          <Field id="elo-email" label="E-mail cím" icon={ICONS.mail} type="email" inputMode="email" value={values.email} onChange={set('email')} onBlur={leave('email')}
            error={errorOf('email')} ok={okOf('email')} autoComplete="email" autoCapitalize="none" enterKeyHint="next" />
          <Field id="elo-phone" label="Telefonszám" icon={ICONS.phone} type="tel" inputMode="tel"
            value={values.phone} onChange={set('phone')} onBlur={leave('phone')} error={errorOf('phone')} ok={okOf('phone')} maxLength={25} autoComplete="tel" enterKeyHint="done" />
          {/* Robotcsapda: a látogatók nem látják */}
          <input type="text" name="website" value={values.website} onChange={set('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" className={s.trap} />
          {formError && <div className={s.formError} role="alert">{formError}</div>}
          {embed ? (
            <details className={s.privacyBox}>
              <summary>Adatkezelés</summary>
              <p className={s.privacy}>{privacyText}</p>
            </details>
          ) : <p className={s.privacy}>{privacyText}</p>}
          <label className={s.terms} data-aszf>
            <span className="tv-check"><input type="checkbox" className="tv-check-input" checked={terms} onChange={e => setTerms(e.target.checked)} aria-describedby={terms ? undefined : 'aszf-tipp'} /><Tick /></span>
            <span>Elfogadom az <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">ÁSZF</a>-et</span>
          </label>
        </section>

        {/* Végösszeg és beküldés az űrlap után (nem ragad alulra) */}
        <div className={s.bottom} data-sav-alul>
          {totalPrice !== null && (
            <div className={s.total}>
              <span>Végösszeg{hasUnpriced ? ' (ár nélküliek nélkül)' : ''}</span>
              <b key={totalPrice} data-osszeg>{formatPrice(totalPrice)}</b>
            </div>
          )}
          {buyable ? (
            <>
              <SubmitButton type="button" busy={submitting} busyText="Küldés…" disabled={!terms} onClick={(e) => submit(e, true)} data-megveszem>Megveszem most</SubmitButton>
              <button type="submit" className={s.secondary} disabled={submitting || !terms}>Csak előrendelem, később fizetek</button>
            </>
          ) : (
            <SubmitButton busy={submitting} busyText="Küldés…" disabled={!terms}>{chosen.length > 1 ? `Előrendelés leadása (${chosen.length} termék)` : 'Előrendelés leadása'}</SubmitButton>
          )}
          {!terms && <p id="aszf-tipp" className={s.buyHint} data-aszf-tipp>Az előrendeléshez fogadd el az ÁSZF-et.</p>}
          {buyHint && <p className={s.buyHint}>A „Megveszem most” egyszerre egy termékre megy: ha most fizetnél, csak azt az egyet jelöld be.</p>}
        </div>
      </form>
    </Shell>
  );
}
