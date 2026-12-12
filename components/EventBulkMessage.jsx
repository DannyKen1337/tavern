"use client";
import { useEffect, useRef, useState } from 'react';
import { Modal, Input, Button, Alert, Checkbox, message } from 'antd';
import { CloseOutlined, SendOutlined, MailOutlined, MobileOutlined } from '@ant-design/icons';
import { GROUPS, TEMPLATES, fillTemplate, checkBulk, PUSH_TITLE_MAX, PUSH_BODY_MAX, SUBJECT_MAX, whenText, storeOf } from '@/lib/eventBulkText';
import { signatureText } from '@/lib/mailSignature';
import s from './EventBulkMessage.module.css';

// „Üzenet mindenkinek” (lib/eventBulk.js, a felhasználó kérése, 2026-12-12): e-mail és / vagy telefonos értesítés egy esemény
// jelentkezőinek, várólistásainak és az eseményt mentőknek. A csatornák alapból nincsenek bejelölve; élő előnézet, a küldés
// előtt megerősítés, eseményenként naponta legfeljebb 3 üzenet. Alatta a korábbi üzenetek.
// target: { event, template? } | null. A Jelentkezők ablakból, az esemény menüjéből, és törlés / időpont-változás után nyílik.
const LABEL = Object.fromEntries(GROUPS);
const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ (Math.random() * 16) >> (c / 4)).toString(16)));
const eventUrl = (evt) => (typeof window === 'undefined' ? '' : `${window.location.origin}/esemeny/${encodeURIComponent(String(evt?._id || evt?.id || ''))}`);
const fmt = (d) => new Date(d).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

async function api(body, eventId) {
  const res = await fetch(body ? '/api/admin-event-bulk' : `/api/admin-event-bulk?event=${encodeURIComponent(eventId)}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export default function EventBulkMessage({ target, senderName, onClose, onSent }) {
  const open = !!target;
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={<span style={{ fontFamily: 'Georgia, serif' }}>Üzenet mindenkinek{target?.event?.name ? `: ${target.event.name}` : ''}</span>}
      closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
      footer={null}
      width={1040}
      destroyOnHidden
    >
      {open && <Body key={String(target.event?._id || target.event?.id)} target={target} senderName={senderName} onClose={onClose} onSent={onSent} />}
    </Modal>
  );
}

function Body({ target, senderName, onClose, onSent }) {
  const evt = target.event;
  const eventId = String(evt._id || evt.id);
  const first = fillTemplate(target.template || 'sajat', evt, { url: eventUrl(evt) });
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [template, setTemplate] = useState(target.template || 'sajat');
  const [groups, setGroups] = useState(first.groups);
  const [channels, setChannels] = useState([]);
  const [draft, setDraft] = useState({ subject: first.subject, text: first.text, pushTitle: first.pushTitle, pushBody: first.pushBody });
  const [filled, setFilled] = useState(first); // amit a sablon beírt: ha a szervező nem írt bele, csere kérdés nélkül
  const [count, setCount] = useState(null);
  const [error, setError] = useState({ text: '', field: '' });
  const [busy, setBusy] = useState(false);
  const sendId = useRef(uuid());
  const [modal, modalHolder] = Modal.useModal();
  const [msg, msgHolder] = message.useMessage();

  const reload = () => api(null, eventId).then(r => (r.ok ? setInfo(r.data) : setLoadError(r.data.error || 'Most nem tölthető be.'))).catch(() => setLoadError('Hálózati hiba. Próbáld újra.'));
  useEffect(() => { reload(); }, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  // hányan kapják meg (a választás után kicsit várva, hogy ne kérdezzen minden kattintásra)
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      if (!groups.length || !channels.length) { setCount({ total: 0, email: 0, push: 0 }); return; }
      api({ action: 'count', event: eventId, groups, channels }).then(r => { if (live && r.ok) setCount(r.data); }).catch(() => {});
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [eventId, groups, channels]);

  const set = (key) => (e) => { setDraft(d => ({ ...d, [key]: e.target.value })); if (error.text) setError({ text: '', field: '' }); };
  const toggle = (list, setList, id) => (e) => setList(e.target.checked ? [...list, id] : list.filter(x => x !== id));

  const pickTemplate = (id) => {
    const next = fillTemplate(id, evt, { url: eventUrl(evt) });
    const dirty = ['subject', 'text', 'pushTitle', 'pushBody'].some(k => draft[k] !== filled[k]);
    const apply = () => { setTemplate(id); setFilled(next); setGroups(next.groups); setDraft({ subject: next.subject, text: next.text, pushTitle: next.pushTitle, pushBody: next.pushBody }); };
    if (!dirty) { apply(); return; }
    modal.confirm({ title: 'Lecseréled a beírt szöveget?', content: 'A sablon felülírja, amit eddig beírtál.', okText: 'Lecserélem', cancelText: 'Mégse', onOk: apply });
  };

  const left = info ? Math.max(0, info.limit - info.today) : null;
  const total = count?.total || 0;
  const canSend = info?.canSend && channels.length > 0 && groups.length > 0 && total > 0 && left > 0 && !busy;

  const send = () => {
    const { error: err, field } = checkBulk({ groups, channels, ...draft });
    if (err) { setError({ text: err, field: field || '' }); return; }
    const how = channels.map(c => (c === 'email' ? 'e-mailben' : 'telefonos értesítésben')).join(' és ');
    modal.confirm({
      title: `Elküldöd ${total} főnek?`,
      content: `${how.charAt(0).toUpperCase()}${how.slice(1)} megy ki. Ezt nem lehet visszavonni.`,
      okText: 'Elküldöm', cancelText: 'Mégse',
      onOk: async () => {
        if (busy) return;
        setBusy(true);
        try {
          const r = await api({ action: 'send', event: eventId, id: sendId.current, groups, channels, ...draft });
          if (!r.ok) { setError({ text: r.data.error || 'Nem sikerült elküldeni.', field: r.data.field || '' }); return; }
          sendId.current = uuid();
          msg.success(`Elküldve ${r.data.target || total} főnek.`);
          onSent?.();
          onClose();
        } catch {
          setError({ text: 'Hálózati hiba. Próbáld újra.', field: '' });
        } finally {
          setBusy(false);
        }
      },
    });
  };

  if (loadError) return <Alert type="error" showIcon title={loadError} />;
  const email = channels.includes('email');
  const push = channels.includes('push');
  const when = whenText(evt.date);
  const sig = signatureText(senderName);
  const groupCount = (id) => (info ? info.groups?.[id] ?? 0 : '…');

  return (
    <div className={s.wrap} data-tomeges-ablak>
      {modalHolder}{msgHolder}
      <p className={s.lead}>{[when.long, storeOf(evt)].filter(Boolean).join(' · ')}. A címzettek e-mail-címét nem látod: a levelet a rendszer küldi el az organized.play@ címről, a válaszok az Üzenetek és a Beérkezett levelek között jelennek meg.</p>
      {info && !info.canSend && <Alert type="warning" showIcon className={s.alert} title="Nincs jogod üzenni a résztvevőknek." description="A tulajdonos adhat hozzáférést (személyes adatok)." />}
      {info && !info.mail && <Alert type="info" showIcon className={s.alert} title="Az e-mail küldés nincs beállítva, ezért csak telefonos értesítés mehet." />}
      {info && left === 0 && <Alert type="warning" showIcon className={s.alert} title={`Ma már ${info.limit} üzenet ment erről az eseményről.`} description="Holnap küldhetsz újat." />}

      <div className={s.grid}>
        <div className={s.form}>
          <fieldset className={s.field}>
            <legend>Kiknek</legend>
            <div className={s.checks}>
              {GROUPS.map(([id, label]) => (
                <span key={id} data-csoport={id}><Checkbox checked={groups.includes(id)} onChange={toggle(groups, setGroups, id)}>{label} <span className={s.dim}>({groupCount(id)})</span></Checkbox></span>
              ))}
            </div>
          </fieldset>
          <fieldset className={s.field}>
            <legend>Hogyan</legend>
            <div className={s.checks}>
              <span data-csatorna="email"><Checkbox checked={email} disabled={info && !info.mail} onChange={toggle(channels, setChannels, 'email')}><span className={s.withIcon}><MailOutlined /> E-mail</span></Checkbox></span>
              <span data-csatorna="push"><Checkbox checked={push} onChange={toggle(channels, setChannels, 'push')}><span className={s.withIcon}><MobileOutlined /> Telefonos értesítés</span></Checkbox></span>
            </div>
            {!channels.length && <p className={s.hint}>Válassz legalább egyet.</p>}
          </fieldset>
          <fieldset className={s.field}>
            <legend>Sablon</legend>
            <div className={s.templates} role="group" aria-label="Sablon" data-sablonok>
              {TEMPLATES.map(([value, label]) => <button key={value} type="button" aria-pressed={template === value} onClick={() => template !== value && pickTemplate(value)} data-sablon={value}>{label}</button>)}
            </div>
          </fieldset>

          {email && (
            <fieldset className={s.field} data-email-mezok>
              <legend>E-mail</legend>
              <label className={s.label}>
                <span>Tárgy</span>
                <Input value={draft.subject} onChange={set('subject')} maxLength={SUBJECT_MAX} status={error.field === 'subject' ? 'error' : ''} data-mezo="subject" />
              </label>
              <label className={s.label}>
                <span>Szöveg</span>
                <Input.TextArea value={draft.text} onChange={set('text')} autoSize={{ minRows: 5, maxRows: 14 }} status={error.field === 'text' ? 'error' : ''} placeholder="Szia! …" data-mezo="text" />
              </label>
              <p className={s.hint}>Az aláírás („Üdv:”, a neved, „Tavern”) magától kerül a végére. A jelentkezők a saját lemondó linkjüket is megkapják.</p>
            </fieldset>
          )}
          {push && (
            <fieldset className={s.field} data-push-mezok>
              <legend>Telefonos értesítés</legend>
              <label className={s.label}>
                <span>Cím</span>
                <Input value={draft.pushTitle} onChange={set('pushTitle')} maxLength={PUSH_TITLE_MAX} showCount status={error.field === 'pushTitle' ? 'error' : ''} data-mezo="pushTitle" />
              </label>
              <label className={`${s.label} ${s.counted}`}>
                <span>Szöveg</span>
                <Input.TextArea value={draft.pushBody} onChange={set('pushBody')} maxLength={PUSH_BODY_MAX} showCount autoSize={{ minRows: 2, maxRows: 4 }} status={error.field === 'pushBody' ? 'error' : ''} data-mezo="pushBody" />
              </label>
              <p className={s.hint}>Akinek a telefonján be van kapcsolva a Tavern értesítése. Koppintásra az esemény oldala nyílik meg.</p>
            </fieldset>
          )}
        </div>

        <aside className={s.preview} aria-label="Előnézet">
          <p className={s.previewHead}>Előnézet</p>
          {!channels.length && <p className={s.dim}>Válaszd ki, hogyan menjen, és itt látod, mit kapnak.</p>}
          {email && (
            <div className={s.mail} data-email-elonezet>
              <p className={s.mailFrom}><b>{senderName || 'Tavern'} – Tavern</b> &lt;organized.play@tavern.hu&gt;</p>
              <p className={s.mailSubject}>{draft.subject || 'Tárgy nélkül'}</p>
              <p className={s.mailText}>{draft.text || '…'}</p>
              <p className={s.mailText}>{sig}</p>
              <p className={s.mailFoot}>{senderName} írt a Tavern szervezői felületéről. Azért kaptad, mert jelentkeztél erre az eseményre. <u>Leiratkozom az eseményről</u></p>
            </div>
          )}
          {push && (
            <div className={s.push} data-push-elonezet>
              <img src="/naptar-icon-192.png" alt="" width="36" height="36" className={s.pushIcon} />
              <div className={s.pushMain}>
                <p className={s.pushApp}>Tavern · most</p>
                <p className={s.pushTitle}>{draft.pushTitle || 'Cím'}</p>
                <p className={s.pushBody}>{draft.pushBody || 'Szöveg'}</p>
              </div>
            </div>
          )}
        </aside>
      </div>

      {error.text && <p role="alert" className={s.error}>{error.text}</p>}
      <div className={s.bar}>
        <p className={s.count} aria-live="polite" data-cimzettek>
          {!channels.length || !groups.length ? 'Válaszd ki, kiknek és hogyan menjen.'
            : count === null ? 'Számolom…'
              : total ? <>Ennyien kapják meg: <b>{total} fő</b>{email && push ? <span className={s.dim}> ({count.email} e-mailben, {count.push} telefonon)</span> : null}</>
                : 'Ezzel a választással most senki nem kapná meg.'}
          {left !== null && left > 0 && <span className={s.dim}> · ma még {left} üzenetet küldhetsz erről az eseményről</span>}
        </p>
        <span className={s.actions}>
          <Button onClick={onClose}>Mégse</Button>
          <Button type="primary" icon={<SendOutlined />} disabled={!canSend} loading={busy} onClick={send} data-tomeges-kuld>Küldés</Button>
        </span>
      </div>

      {info?.history?.length > 0 && (
        <details className={s.history} data-tomeges-elozmeny>
          <summary>Korábbi üzenetek erről az eseményről ({info.history.length})</summary>
          <ul>
            {info.history.map(h => (
              <li key={h.id}>
                <span className={s.histWhen}>{fmt(h.at)}</span>
                <span className={s.histMain}>
                  <b>{h.channels.includes('email') ? h.subject : h.pushTitle}</b>
                  <span className={s.dim}>{h.by} · {h.groups.map(g => LABEL[g]).join(', ')} · {h.channels.map(c => (c === 'email' ? 'e-mail' : 'telefon')).join(' + ')}
                    {h.status === 'sending' ? ' · küldés alatt' : h.counts ? ` · ${[h.channels.includes('email') && `${h.counts.email} levél`, h.channels.includes('push') && `${h.counts.push} készülék`].filter(Boolean).join(', ')}` : ''}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// A Jelentkezők ablakban: kik mentették el az eseményt a játékosfiókjukba (lib/savedEvents.js). A név az 1. szinttől látszik,
// az e-mail-cím csak a 2. szinten (a szerver el sem küldi). Csak akkor jelenik meg, ha valaki mentette.
export function EventSavers({ eventId }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let live = true;
    api(null, eventId).then(r => { if (live && r.ok) setData(r.data); }).catch(() => {});
    return () => { live = false; };
  }, [eventId]);
  if (!data?.saverCount) return null;
  return (
    <details className={s.savers} data-mentettek>
      <summary>Mentették ({data.saverCount})</summary>
      <p className={s.hint}>Elmentették az eseményt a Tavern-fiókjukba. Az „Üzenet mindenkinek” gombbal nekik is írhatsz.</p>
      {data.savers.length > 0 && (
        <ul>
          {data.savers.map((p, i) => (
            <li key={i}>
              <b>{p.name}</b>{p.fullName ? <span className={s.dim}> · {p.fullName}</span> : null}
              {p.email && <span className={s.dim}> · {p.email}</span>}
              <span className={s.dim}> · {fmt(p.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
