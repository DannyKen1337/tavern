"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConfigProvider, Button, Modal, Form, Input, InputNumber, Select, Table, Tag, Popconfirm, Typography, Checkbox, Tabs, Segmented, message, Empty, Alert, Grid } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, SettingOutlined, EyeOutlined, LinkOutlined, CloseOutlined, SearchOutlined, UserAddOutlined, TrophyOutlined, CloudUploadOutlined, FlagOutlined, UndoOutlined, UploadOutlined } from '@ant-design/icons';
import { adminTheme } from '@/components/AdminPage';
import { getGameColor } from '@/lib/gameConfig';
import { STORE_NAMES } from '@/lib/permissions';
import Leaderboard, { formatPublishedAt } from '@/components/Leaderboard';
import TdfImportModal from '@/components/TdfImportModal';
import OpCsvImportModal from '@/components/OpCsvImportModal';
import RbCsvImportModal from '@/components/RbCsvImportModal';
import { TDF_CATEGORY } from '@/lib/tdf';
import { OP_CSV_CATEGORY } from '@/lib/opCsv';
import m from './LeagueAdmin.module.css';
import { toast } from '@/lib/toast';
import {
  POINTS_MAX, LEAGUE_NAME_MAX, SESSION_TITLE_MAX,
  computeStandings, buildSnapshot, hasUnpublishedChanges, resultPoints, leagueUrl, usesTotalPoints, nicknameKey,
} from '@/lib/leagues';

const { Title, Text } = Typography;
const panel = 'bg-[#191314] p-3 md:p-4 rounded-xl';
const sideBtn = { color: '#f3ece3', borderColor: '#2a2022', background: '#2a2022' };
const modalTitle = (t) => <span style={{ fontWeight: 800, color: '#f3ece3' }}>{t}</span>;
const closeIcon = <CloseOutlined style={{ color: '#b8aca7' }} />;
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const formatDay = (s) => { const d = new Date(`${s}T12:00:00`); return isNaN(d) ? s : d.toLocaleDateString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' }); };
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
const deltaColor = (d) => (d > 0 ? '#8fd18f' : d < 0 ? '#ff9b9b' : '#6f6466');
const sourceTag = (src) => (src === 'tdf' ? <Tag color="gold" style={{ margin: 0 }}>TDF fájlból</Tag> : src === 'csv' ? <Tag color="gold" style={{ margin: 0 }}>CSV fájlból</Tag> : src === 'rgn' ? <Tag color="blue" style={{ margin: 0 }}>Riftbound oldal</Tag> : src === 'event' ? <Tag color="green" style={{ margin: 0 }}>Eseményről</Tag> : <Tag style={{ margin: 0 }}>Kézzel</Tag>);
// Az alkalom jelölése a listában: a TDF vagy CSV fájlból számolt alkalomnál a használt pontozás is látszik
const tdfRulesText = (tdf) => (tdf?.rules ? `megjelenés ${tdf.rules.attendance}, győzelem ${tdf.rules.win}, döntetlen ${tdf.rules.draw}` : '');
const fileTag = (s) => (s.tdf ? 'TDF' : s.opCsv ? 'CSV' : '');
// A One Piece CSV-nél a pont a fájlban álló Win Points
const fileRulesText = (s) => (s.tdf ? tdfRulesText(s.tdf) : s.opCsv ? (s.opCsv.rules ? tdfRulesText(s.opCsv) : 'pont = Win Points') : '');
const storeNames = (stores) => stores.map(s => STORE_NAMES[s] || s).join(', ');
const STORE_OPTIONS = Object.entries(STORE_NAMES).map(([value, label]) => ({ value, label }));

// Az automatikus beemelés alapértelmezett boltja: a naptárban legutóbb kiválasztott bolt (ha nincs, mindegyik)
function lastSelectedStores() {
  try {
    const s = localStorage.getItem('tavern_selected_store');
    if (s && STORE_NAMES[s]) return [s];
  } catch { /* a böngésző letilthatja */ }
  return Object.keys(STORE_NAMES);
}

// A boltok, amelyek eseményeiről a jelentkezők automatikusan bekerülnek (liga létrehozásakor és a beállításokban)
const StoreInputs = () => (
  <Form.Item
    name="autoStores"
    label="Új játékosok automatikusan ezeknek a boltoknak az eseményeiről"
    extra="A liga játékának eseményeire jelentkezők (a várólistások és a lejelentkezettek nem) a szezon kezdetétől maguktól bekerülnek a játékosok közé. Pontot nem kapnak: a pontokat mindig ti írjátok be. Ha egy boltot sem jelölsz be, nincs automatikus beemelés."
  >
    <Checkbox.Group options={STORE_OPTIONS} />
  </Form.Item>
);

// Liga kezelése: játékonként egy liga. A játékosok a liga boltjainak eseményeiről automatikusan bekerülnek,
// a pontokat alkalmanként a szervező írja be. Piszkozat állás, előnézet és publikálás; a játékosok csak a publikált ranglistát látják.
export default function LeagueAdmin() {
  const [messageApi, contextHolder] = message.useMessage();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [game, setGame] = useState(null);
  // Egy játékhoz több liga is lehet (pl. boltonként): a kiválasztott liga, és hogy épp újat hozunk-e létre
  const [leagueId, setLeagueId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState('sessions');
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [playerEdit, setPlayerEdit] = useState(null);   // null: zárva; {}: új; {id,...}: szerkesztés
  const [sessionEdit, setSessionEdit] = useState(null); // null: zárva; { id?, date, title, tournamentId, points: {playerId: szám} }
  const [sessionQuery, setSessionQuery] = useState('');
  const [onlyEventPlayers, setOnlyEventPlayers] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false); // szezon lezárása ablak
  const [tdfOpen, setTdfOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [rbOpen, setRbOpen] = useState(false);
  const [onlyPointLogs, setOnlyPointLogs] = useState(false);
  const [playerQuery, setPlayerQuery] = useState('');
  // Telefonon kártyás listák és teljes képernyős pontbeíró, gépen táblázatok
  const screens = Grid.useBreakpoint();
  const phone = screens.md === false;
  const [createForm] = Form.useForm();
  const [settingsForm] = Form.useForm();
  const [playerForm] = Form.useForm();
  const [closeForm] = Form.useForm();

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin-leagues', { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.error) { setError((json && json.error) || 'Az adatok nem tölthetők be.'); return; }
      setError('');
      setData(json);
      setGame(g => g || json.leagues[0]?.category || json.games[0] || null);
    } catch {
      setError('Hálózati hiba történt.');
    }
  }, []);

  // Az első betöltés külső rendszerből (API) szinkronizál, ezért effektben fut
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const post = async (actionType, payload, form) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin-leagues', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType, payload }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.error) {
        const msg = (json && json.error) || 'A művelet nem sikerült.';
        if (form && json?.field) form.setFields([{ name: json.field, errors: [msg] }]);
        else messageApi.error(msg);
        return null;
      }
      return json;
    } catch {
      messageApi.error('Hálózati hiba történt.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const gameLeagues = useMemo(() => (data ? data.leagues.filter(l => l.category === game) : []), [data, game]);
  const league = useMemo(() => (creating ? null : gameLeagues.find(l => l.id === leagueId) || gameLeagues[0] || null), [creating, gameLeagues, leagueId]);
  const players = useMemo(() => (league ? data.players.filter(p => p.leagueId === league.id) : []), [data, league]);
  const sessions = useMemo(() => (league ? data.sessions.filter(s => s.leagueId === league.id) : []), [data, league]);
  const seasons = useMemo(() => (league ? (data.seasons || []).filter(s => s.leagueId === league.id) : []), [data, league]);
  const events = useMemo(() => (league ? (data.events || []).filter(e => e.leagueId === league.id) : []), [data, league]);
  // Riftboundban összpontos liga: a pontot játékosonként írják át (nincsenek alkalmak)
  const totals = !!league && usesTotalPoints(league.category);
  const [pointDraft, setPointDraft] = useState({}); // játékos azonosító => új összpont (még nincs mentve)
  const standings = useMemo(() => (league ? computeStandings(league.rules, players, sessions, { totals }) : []), [league, players, sessions, totals]);
  const snapshot = useMemo(() => buildSnapshot(standings, league?.published?.rows), [standings, league]);
  const logs = useMemo(() => (league ? (data.logs || []).filter(l => l.leagueId === league.id && (!onlyPointLogs || l.action === 'LIGA PONTOK' || l.action === 'LIGA TDF' || l.action === 'LIGA CSV')) : []), [data, league, onlyPointLogs]);
  const statsById = useMemo(() => new Map(standings.map(s => [s.playerId, s])), [standings]);
  const unpublished = league ? hasUnpublishedChanges(snapshot, league.published?.rows) : false;

  if (error && !data) return <div className={panel}><Text style={{ color: '#ff7875' }}>{error}</Text></div>;
  if (!data) return <div className={panel}><Text style={{ color: '#baaaac' }}>Betöltés...</Text></div>;
  if (data.games.length === 0) return <div className={panel}><Empty description={<span style={{ color: '#baaaac' }}>Nincs olyan játék, amelynek a ligáját kezelheted.</span>} /></div>;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast('Kimásoltuk a linket.'); }
    catch { messageApi.info({ content: text, duration: 10 }); }
  };
  const addedNote = (added) => (added ? ` ${added} játékos bekerült az eseményekről.` : '');

  // --- Műveletek ---
  const createLeague = async (values) => {
    const res = await post('CREATE_LEAGUE', { category: game, ...values }, createForm);
    if (!res) return;
    messageApi.success(`Liga létrehozva.${addedNote(res.added)}`);
    setLeagueId(res.id);
    setCreating(false);
    setTab('players');
    load();
  };
  const openSettings = (stores) => {
    settingsForm.setFieldsValue({ name: league.name, autoStores: stores || league.autoStores || lastSelectedStores() });
    setSettingsOpen(true);
  };
  const saveSettings = async (values) => {
    const res = await post('UPDATE_LEAGUE', { id: league.id, ...values });
    if (!res) return;
    messageApi.success(`Beállítások mentve.${addedNote(res.added)}`);
    setSettingsOpen(false);
    load();
  };
  const clearIgnored = async () => {
    const res = await post('CLEAR_IGNORED', { leagueId: league.id });
    if (!res) return;
    messageApi.success(`A törölt játékosok újra bekerülhetnek.${addedNote(res.added)}`);
    setSettingsOpen(false);
    load();
  };
  const deleteLeague = async () => {
    if (!(await post('DELETE_LEAGUE', { id: league.id }))) return;
    messageApi.success('Liga törölve.');
    load();
  };
  const openPlayer = (p) => { setPlayerEdit(p); playerForm.resetFields(); playerForm.setFieldsValue({ fullName: p.fullName || '', nickname: p.nickname || '', email: p.email || '', riotId: p.riotId || '', popId: p.popId || '', bandaiId: p.bandaiId || '' }); };
  const savePlayer = async (values) => {
    if (!(await post('SAVE_PLAYER', { leagueId: league.id, id: playerEdit?.id, ...values }, playerForm))) return;
    messageApi.success(playerEdit?.id ? 'Játékos mentve.' : 'Játékos felvéve.');
    setPlayerEdit(null);
    load();
  };
  const deletePlayer = async (p) => {
    if (!(await post('DELETE_PLAYER', { id: p.id }))) return;
    messageApi.success('Játékos törölve.');
    load();
  };
  // A régi (győzelem / döntetlen / vereség alapú) eredmények a szerkesztőben a kiszámolt pontjukkal jelennek meg
  const openSession = (s) => {
    setSessionQuery('');
    setOnlyEventPlayers(true);
    setSessionEdit(s
      ? { id: s.id, date: s.date, title: s.title, tournamentId: s.tournamentId, tdf: s.tdf, opCsv: s.opCsv, points: Object.fromEntries(s.results.map(r => [r.playerId, resultPoints(r, league.rules)])) }
      : { date: todayStr(), title: '', tournamentId: null, points: {} });
  };
  const pickEvent = (id) => setSessionEdit(s => {
    const prev = events.find(e => e.id === s.tournamentId);
    const e = events.find(x => x.id === id);
    // A megnevezést és a dátumot az eseményből vesszük, ha még nem írtak be mást
    const titleFree = !s.title || (prev && s.title === prev.name.slice(0, SESSION_TITLE_MAX));
    return { ...s, tournamentId: id || null, ...(e ? { date: String(e.date).slice(0, 10), ...(titleFree ? { title: e.name.slice(0, SESSION_TITLE_MAX) } : {}) } : {}) };
  });
  const setPoints = (playerId, value) => setSessionEdit(s => {
    const next = { ...s.points };
    if (Number.isInteger(value)) next[playerId] = value; else delete next[playerId];
    return { ...s, points: next };
  });
  const saveSession = async () => {
    if (!sessionEdit.date) { messageApi.error('Adj meg dátumot.'); return; }
    const results = Object.entries(sessionEdit.points).map(([playerId, points]) => ({ playerId, points }));
    if (!(await post('SAVE_SESSION', { leagueId: league.id, id: sessionEdit.id, date: sessionEdit.date, title: sessionEdit.title, tournamentId: sessionEdit.tournamentId, results }))) return;
    messageApi.success('Alkalom mentve. A ranglista a publikáláskor frissül.');
    setSessionEdit(null);
    load();
  };
  const deleteSession = async (s) => {
    if (!(await post('DELETE_SESSION', { id: s.id }))) return;
    messageApi.success('Alkalom törölve.');
    load();
  };
  const closeSeason = async (values) => {
    if (!(await post('CLOSE_SEASON', { leagueId: league.id, newName: values.newName, keepPlayers: values.keepPlayers }))) return;
    messageApi.success('Szezon lezárva és archiválva. Az új szezon ranglistája az első publikáláskor jelenik meg.');
    setCloseOpen(false);
    setTab('seasons');
    load();
  };
  const deleteSeason = async (s) => {
    if (!(await post('DELETE_SEASON', { id: s.id }))) return;
    messageApi.success('Archív szezon törölve.');
    load();
  };

  const publish = async () => {
    const res = await post('PUBLISH', { leagueId: league.id });
    if (!res) return;
    messageApi.success('Ranglista publikálva.');
    setPreviewOpen(false);
    load();
  };

  // --- Játékválasztó ---
  const gameDot = (g) => <span style={{ width: 8, height: 8, borderRadius: '50%', background: getGameColor({ category: g }), display: 'inline-block', flex: 'none', opacity: data.leagues.some(l => l.category === g) ? 1 : 0.3 }} />;
  const gamePicker = phone ? (
    <Select
      size="large"
      value={game}
      onChange={(g) => { setGame(g); setLeagueId(null); setCreating(false); setTab('sessions'); }}
      options={data.games.map(g => ({ value: g, label: <span className="flex items-center gap-2">{gameDot(g)}{g}{data.leagues.some(l => l.category === g) ? '' : ' · nincs liga'}</span> }))}
      style={{ width: '100%' }}
      aria-label="Játék"
    />
  ) : (
    <div className={`${panel} flex flex-wrap items-center gap-3`}>
      <Text style={{ color: '#b8aca7' }}>Játék:</Text>
      <Segmented
        value={game}
        onChange={(g) => { setGame(g); setLeagueId(null); setCreating(false); setTab('sessions'); }}
        options={data.games.map(g => ({
          value: g,
          label: <span className="flex items-center gap-2">{gameDot(g)}{g}</span>,
        }))}
        className={m.gameSeg}
      />
    </div>
  );

  // A játék ligái (boltonként több is lehet) és az „Új liga” gomb
  const leaguePicker = gameLeagues.length > 0 && (
    <div className={`${panel} flex flex-wrap items-center gap-3`} data-liga-valaszto>
      <Text style={{ color: '#b8aca7' }}>Liga:</Text>
      <div style={{ maxWidth: '100%', overflowX: 'auto', scrollbarWidth: 'none' }}>
        <Segmented
          value={creating ? '__uj' : league?.id}
          onChange={(v) => { if (v === '__uj') { setCreating(true); createForm.resetFields(); } else { setCreating(false); setLeagueId(v); setTab('sessions'); } }}
          options={[
            ...gameLeagues.map(l => ({ value: l.id, label: <span className="flex flex-col items-start leading-tight py-1"><b>{l.name}</b>{l.autoStores?.length ? <small style={{ color: '#9a8a8c' }}>{storeNames(l.autoStores)}</small> : null}</span> })),
            { value: '__uj', label: <span className="flex items-center gap-1 py-1"><PlusOutlined /> Új liga</span> },
          ]}
        />
      </div>
    </div>
  );

  // --- Nincs még liga ennél a játéknál ---
  if (!league) {
    return (
      <ConfigProvider theme={adminTheme}>
        {contextHolder}
        <div className="flex flex-col gap-4">
          {gamePicker}
          {leaguePicker}
          <div className={panel}>
            <Title level={4} style={{ color: '#f3ece3', fontWeight: 800, marginTop: 0 }}>{gameLeagues.length ? 'Új liga' : 'Liga létrehozása'}: {game}</Title>
            <Text style={{ color: '#9a8a8c', display: 'block', marginBottom: 16 }}>Egy játékhoz több liga is futhat egyszerre, pl. boltonként külön (Debrecenben és Miskolcon). Minden ligának saját ranglistája és linkje van. A játékosok a kiválasztott boltok eseményeiről maguktól bekerülnek, a pontokat pedig alkalmanként ti írjátok be.</Text>
            <Form key={`${game}-${gameLeagues.length}`} form={createForm} layout="vertical" requiredMark={false} onFinish={createLeague} initialValues={{ name: gameLeagues.length ? '' : `${game} liga`, autoStores: lastSelectedStores() }} style={{ maxWidth: 640 }} data-uj-liga>
              <Form.Item name="name" label="Liga neve" rules={[{ required: true, whitespace: true, message: 'Add meg a liga nevét!' }]}>
                <Input maxLength={LEAGUE_NAME_MAX} placeholder="Pl.: One Piece liga – Miskolc" />
              </Form.Item>
              <StoreInputs />
              <div className="flex flex-wrap gap-2">
                <Button type="primary" htmlType="submit" loading={busy} icon={<TrophyOutlined />} style={{ color: '#000', fontWeight: 'bold' }}>Liga létrehozása</Button>
                {gameLeagues.length > 0 && <Button style={sideBtn} onClick={() => setCreating(false)}>Mégse</Button>}
              </div>
            </Form>
          </div>
        </div>
      </ConfigProvider>
    );
  }

  // --- Riftbound: összpontok átírása ---
  // Játékosonként a mostani összpont (átírható), és hogy a következő publikáláskor mennyit változik a ranglistán
  // (a nyilvános oldal ezt „+2” formában és a helyezésváltozással mutatja). A ranglistán csak az van, akinek legalább 1 pontja van.
  const pointsTab = () => {
    const pub = new Map((league.published?.rows || []).map(r => [r.playerId, r]));
    const current = (p) => statsById.get(p.id)?.points ?? (Number.isInteger(p.points) ? p.points : 0);
    const value = (p) => (pointDraft[p.id] ?? current(p));
    const dirty = Object.entries(pointDraft).filter(([id, v]) => { const p = players.find(x => x.id === id); return p && Number.isInteger(v) && v !== current(p); });
    const q = nicknameKey(playerQuery);
    const rows = [...players]
      .filter(p => !q || nicknameKey(`${p.nickname} ${p.riotId || ''} ${p.fullName}`).includes(q))
      .sort((a, b) => current(b) - current(a) || (a.riotId || a.nickname).localeCompare(b.riotId || b.nickname, 'hu'));
    const save = async () => {
      const points = Object.fromEntries(dirty.map(([id, v]) => [id, v]));
      const res = await post('SET_POINTS', { leagueId: league.id, points });
      if (!res) return;
      messageApi.success(`${res.changed} játékos pontja elmentve. A weboldalon az „Előnézet és publikálás” után látszik.`);
      setPointDraft({});
      load();
    };
    return (
      <div className="flex flex-col gap-3" data-rb-pontok>
        <Text style={{ color: '#9a8a8c', fontSize: 13 }}>Írd át a játékos összpontját (pl. 13 → 15), majd mentsd el, vagy töltsd fel a verseny állását (CSV), és a pontokat a rendszer számolja ki. Publikálás után a nyilvános ranglistán látszik, hogy +2 pontot kapott, és ha feljebb lépett. A ranglistára csak az kerül fel, akinek legalább 1 pontja van. A játékosok a Riftbound eseményekről maguktól bekerülnek ide.</Text>
        <div className="flex flex-wrap items-center gap-2">
          <Input allowClear size={phone ? 'large' : 'middle'} prefix={<SearchOutlined style={{ color: '#9a8d89' }} />} placeholder="Keresés idézőnévre…" value={playerQuery} onChange={(e) => setPlayerQuery(e.target.value)} style={{ maxWidth: phone ? undefined : 360, flex: 1 }} />
          <Button type="primary" size={phone ? 'large' : 'middle'} block={phone} loading={busy} disabled={dirty.length === 0} onClick={save} style={{ color: '#000', fontWeight: 'bold' }} data-pontok-mentes>{dirty.length ? `Pontok mentése (${dirty.length})` : 'Pontok mentése'}</Button>
          {dirty.length > 0 && <Button size={phone ? 'large' : 'middle'} style={sideBtn} onClick={() => setPointDraft({})}>Mégse</Button>}
          <Button block={phone} size={phone ? 'large' : 'middle'} icon={<UploadOutlined />} style={sideBtn} disabled={dirty.length > 0} title={dirty.length > 0 ? 'Előbb mentsd el vagy vond vissza a kézi változásokat' : undefined} onClick={() => setRbOpen(true)} data-rb-csv-gomb>Versenyállás feltöltése (CSV)</Button>
        </div>
        {players.length === 0 && <Text style={{ color: '#faad14' }}>Még nincs játékos. A Riftbound eseményekre jelentkezők maguktól bekerülnek, vagy a „Játékosok” fülön kézzel is felvehetsz valakit.</Text>}
        <div className="flex flex-col">
          {rows.map(p => {
            const v = value(p);
            const before = pub.get(p.id)?.points ?? 0;
            const diff = v - before;
            const changed = pointDraft[p.id] !== undefined && pointDraft[p.id] !== current(p);
            return (
              <div key={p.id} className="flex items-center gap-3 py-2 border-b border-[#2a2022]" style={{ minHeight: 56 }} data-rb-sor={p.riotId || p.nickname}>
                <span className="flex-1 min-w-0">
                  <b style={{ color: v >= 1 ? '#E5B15D' : '#9a8a8c', overflowWrap: 'anywhere' }}>{p.riotId || p.nickname}</b>
                  {p.riotId && p.nickname && p.nickname !== p.riotId && <span style={{ color: '#a8999b', fontSize: 12, marginLeft: 8 }}>{p.nickname}</span>}
                  <span className="block" style={{ fontSize: 12, color: '#a8999b' }}>
                    {v >= 1 ? (diff !== 0 ? <span style={{ color: diff > 0 ? '#8fd18f' : '#ff9b9b', fontWeight: 700 }}>{diff > 0 ? `+${diff}` : diff} pont a publikálás óta</span> : 'nincs változás a publikálás óta') : 'nincs a ranglistán (0 pont)'}
                  </span>
                </span>
                <InputNumber size={phone ? 'large' : 'middle'} min={0} max={POINTS_MAX} precision={0} value={v}
                  onChange={(n) => setPointDraft(d => ({ ...d, [p.id]: Number.isInteger(n) ? n : 0 }))}
                  style={{ width: phone ? 110 : 120, borderColor: changed ? '#E5B15D' : undefined }} aria-label={`${p.riotId || p.nickname} pontja`} />
                <span style={{ color: '#9a8a8c', width: 34 }}>pont</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // --- Táblázatok ---
  const playerColumns = [
    { title: 'Becenév', dataIndex: 'nickname', render: (t) => <span style={{ color: '#E5B15D', fontWeight: 'bold' }}>{t}</span>, sorter: (a, b) => a.nickname.localeCompare(b.nickname, 'hu') },
    { title: 'Teljes név', dataIndex: 'fullName', render: (t) => (t ? <span style={{ color: '#E0D6C8' }}>{t}</span> : <span style={{ color: '#a3a3ab' }}>—</span>) },
    { title: 'E-mail / azonosító', key: 'contact', render: (_, p) => (
      <span className="flex flex-col">
        {p.email && <a href={`mailto:${p.email}`} style={{ color: '#baaaac' }}>{p.email}</a>}
        {p.riotId && <span style={{ color: '#E0D6C8', whiteSpace: 'nowrap' }}>{p.riotId}</span>}
        {p.popId && <span style={{ color: '#E0D6C8', whiteSpace: 'nowrap' }}>POP: {p.popId}</span>}
        {p.bandaiId && <span style={{ color: '#E0D6C8', whiteSpace: 'nowrap' }}>Bandai: {p.bandaiId}</span>}
        {p.birthDate && <span style={{ color: '#9a8a8c', whiteSpace: 'nowrap' }}>Született: {p.birthDate}</span>}
        {!p.email && !p.riotId && !p.popId && !p.bandaiId && <span style={{ color: '#a3a3ab' }}>—</span>}
      </span>
    ) },
    { title: 'Honnan', dataIndex: 'source', render: (src) => sourceTag(src), filters: [{ text: 'Eseményről', value: 'event' }, { text: 'Riftbound oldal', value: 'rgn' }, { text: 'TDF fájlból', value: 'tdf' }, { text: 'CSV fájlból', value: 'csv' }, { text: 'Kézzel', value: 'manual' }], onFilter: (v, p) => p.source === v },
    { title: 'Jelentkezés', key: 'events', align: 'right', render: (_, p) => p.eventIds.length, sorter: (a, b) => a.eventIds.length - b.eventIds.length },
    { title: 'Alkalom', key: 'sessions', align: 'right', render: (_, p) => statsById.get(p.id)?.sessions ?? 0 },
    { title: 'Pont', key: 'points', align: 'right', render: (_, p) => <b style={{ color: '#E0D6C8' }}>{statsById.get(p.id)?.points ?? 0}</b>, sorter: (a, b) => (statsById.get(a.id)?.points ?? 0) - (statsById.get(b.id)?.points ?? 0) },
    { title: '', key: 'actions', width: 96, render: (_, p) => (
      <span className="flex">
        <Button type="text" icon={<EditOutlined />} onClick={() => openPlayer(p)} aria-label="Szerkesztés" style={{ color: '#E0D6C8' }} />
        <Popconfirm title="Törlöd a játékost?" description="Az alkalmakból is törlődnek a pontjai, és az eseményekről sem kerül vissza automatikusan." onConfirm={() => deletePlayer(p)} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
          <Button type="text" danger icon={<DeleteOutlined />} aria-label="Törlés" />
        </Popconfirm>
      </span>
    ) },
  ];

  const sessionColumns = [
    { title: 'Dátum', dataIndex: 'date', render: (d) => <span style={{ color: '#E0D6C8', whiteSpace: 'nowrap' }}>{formatDay(d)}</span> },
    { title: 'Megnevezés', dataIndex: 'title', render: (t, s) => <span className="flex flex-wrap items-center gap-2" style={{ color: '#baaaac' }}>{t || '—'}{fileTag(s) && <Tag color="gold" style={{ margin: 0 }} title={fileRulesText(s)}>{fileTag(s)}</Tag>}</span> },
    { title: 'Játékos', key: 'att', align: 'right', render: (_, s) => s.results.length },
    { title: 'Kiosztott pont', key: 'pts', align: 'right', render: (_, s) => s.results.reduce((sum, r) => sum + resultPoints(r, league.rules), 0) },
    { title: '', key: 'actions', width: 96, render: (_, s) => (
      <span className="flex">
        <Button type="text" icon={<EditOutlined />} onClick={() => openSession(s)} aria-label="Szerkesztés" style={{ color: '#E0D6C8' }} />
        <Popconfirm title="Törlöd ezt az alkalmat?" description="A benne kiosztott pontok is törlődnek." onConfirm={() => deleteSession(s)} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
          <Button type="text" danger icon={<DeleteOutlined />} aria-label="Törlés" />
        </Popconfirm>
      </span>
    ) },
  ];

  const standingColumns = [
    { title: '#', dataIndex: 'rank', width: 50 },
    { title: 'Becenév', dataIndex: 'nickname', render: (t) => <span style={{ color: '#E5B15D', fontWeight: 'bold' }}>{t}</span> },
    { title: 'Pont', dataIndex: 'points', align: 'right', render: (p) => <b style={{ color: '#E0D6C8' }}>{p}</b> },
    { title: 'Publikálás óta', dataIndex: 'delta', align: 'right', render: (d) => <span style={{ color: deltaColor(d) }}>{signed(d)}</span> },
    { title: 'Alkalom', dataIndex: 'sessions', align: 'right' },
  ];

  // --- Telefonos kártyák ---
  const pq = playerQuery.trim().toLowerCase();
  const shownPlayers = pq ? players.filter(p => `${p.nickname} ${p.fullName} ${p.email} ${p.riotId || ''} ${p.popId || ''} ${p.bandaiId || ''}`.toLowerCase().includes(pq)) : players;
  const emptyBox = (text) => <p className={m.empty}>{text}</p>;
  const sessionCards = () => (sessions.length === 0 ? emptyBox('Még nincs rögzített alkalom.') : (
    <div className={m.list}>
      {sessions.map(x => (
        <div key={x.id} className={m.card}>
          <div className={m.cardTop}><span className={m.cardTitle}>{formatDay(x.date)}</span><span className={m.cardValue}>{x.results.reduce((sum, r) => sum + resultPoints(r, league.rules), 0)} pont</span></div>
          <span className={m.cardSub}>{x.title || 'Megnevezés nélkül'} · {x.results.length} játékos{fileTag(x) ? ` · ${fileTag(x)}: ${fileRulesText(x)}` : ''}</span>
          <div className={m.cardBtns}>
            <button type="button" className={m.cardBtn} onClick={() => openSession(x)}><EditOutlined /> Pontok</button>
            <Popconfirm title="Törlöd ezt az alkalmat?" description="A benne kiosztott pontok is törlődnek." onConfirm={() => deleteSession(x)} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
              <button type="button" className={`${m.cardBtn} ${m.cardBtnDanger}`}><DeleteOutlined /> Törlés</button>
            </Popconfirm>
          </div>
        </div>
      ))}
    </div>
  ));
  const playerCards = () => (shownPlayers.length === 0 ? emptyBox(pq ? 'Nincs találat.' : 'Még nincs játékos.') : (
    <div className={m.list}>
      {shownPlayers.map(p => (
        <div key={p.id} className={m.card}>
          <div className={m.cardTop}><span className={m.cardTitle}>{p.nickname}</span><span className={m.cardValue}>{statsById.get(p.id)?.points ?? 0} pont</span></div>
          {(p.fullName || p.email || p.riotId || p.popId || p.bandaiId || p.birthDate) && <span className={m.cardSub}>{[p.fullName, p.email, p.riotId, p.popId && `POP: ${p.popId}`, p.bandaiId && `Bandai: ${p.bandaiId}`, p.birthDate && `Született: ${p.birthDate}`].filter(Boolean).join(' · ')}</span>}
          <span className={`${m.cardSub} flex flex-wrap items-center gap-2`}>{sourceTag(p.source)} {statsById.get(p.id)?.sessions ?? 0} alkalom · {p.eventIds.length} jelentkezés</span>
          <div className={m.cardBtns}>
            <button type="button" className={m.cardBtn} onClick={() => openPlayer(p)}><EditOutlined /> Szerkesztés</button>
            <Popconfirm title="Törlöd a játékost?" description="Az alkalmakból is törlődnek a pontjai, és az eseményekről sem kerül vissza automatikusan." onConfirm={() => deletePlayer(p)} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
              <button type="button" className={`${m.cardBtn} ${m.cardBtnDanger}`}><DeleteOutlined /> Törlés</button>
            </Popconfirm>
          </div>
        </div>
      ))}
    </div>
  ));
  const standingRows = () => (snapshot.length === 0 ? emptyBox('Még senkinek nincs pontja.') : (
    <div className={m.list}>
      {snapshot.map(r => (
        <div key={r.playerId} className={m.rankRow}>
          <span className={m.rank}>{r.rank}.</span>
          <span className={m.rankName}>{r.nickname}<small>{r.sessions} alkalom</small></span>
          <span className={m.rankPoints}>{r.points}<small style={{ color: deltaColor(r.delta) }}>{signed(r.delta)}</small></span>
        </div>
      ))}
    </div>
  ));
  const logCards = () => (logs.length === 0 ? emptyBox('Nincs naplóbejegyzés.') : (
    <div className={m.list}>
      {logs.map(l => (
        <div key={l.id} className={m.card}>
          <div className={m.cardTop}><span className={m.cardTitle}>{l.adminName}</span><Tag style={{ margin: 0 }}>{l.action}</Tag></div>
          <span className={m.cardSub}>{formatPublishedAt(l.date)}</span>
          <span className={m.cardSub} style={{ overflowWrap: 'anywhere' }}>{l.details}</span>
        </div>
      ))}
    </div>
  ));
  const seasonCards = () => (seasons.length === 0 ? emptyBox('Még nincs lezárt szezon.') : (
    <div className={m.list}>
      {seasons.map(x => (
        <div key={x.id} className={m.card}>
          <div className={m.cardTop}><span className={m.cardTitle}>{x.name}</span><span className={m.cardValue}>{x.players} játékos</span></div>
          <span className={m.cardSub}>Lezárva: {formatPublishedAt(x.closedAt)}{x.closedBy ? ` (${x.closedBy})` : ''} · Győztes: {x.winners.join(', ') || '—'}</span>
          <div className={m.cardBtns}>
            <a className={m.cardBtn} href={`${leagueUrl(league)}?szezon=${encodeURIComponent(x.id)}`} target="_blank" rel="noopener"><EyeOutlined /> Megnyitás</a>
            <Popconfirm title="Törlöd ezt az archív szezont?" description="A végeredménye a nyilvános oldalról is eltűnik." onConfirm={() => deleteSeason(x)} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
              <button type="button" className={`${m.cardBtn} ${m.cardBtnDanger}`}><DeleteOutlined /> Törlés</button>
            </Popconfirm>
          </div>
        </div>
      ))}
    </div>
  ));

  // --- Alkalom szerkesztő sorai: az esemény jelentkezői elöl, aztán akinek már van pontja, végül a többiek ---
  const selectedEvent = sessionEdit?.tournamentId ? events.find(e => e.id === sessionEdit.tournamentId) || { id: sessionEdit.tournamentId, name: 'Korábbi esemény', date: sessionEdit.date } : null;
  const inEvent = (p) => !!selectedEvent && p.eventIds.includes(selectedEvent.id);
  const q = sessionQuery.trim().toLowerCase();
  const editorRows = sessionEdit ? players
    .filter(p => !q || `${p.nickname} ${p.fullName} ${p.riotId || ''}`.toLowerCase().includes(q))
    .filter(p => q || !selectedEvent || !onlyEventPlayers || inEvent(p) || Number.isInteger(sessionEdit.points[p.id]))
    .sort((a, b) => (inEvent(b) - inEvent(a)) || (Number.isInteger(sessionEdit.points[b.id]) - Number.isInteger(sessionEdit.points[a.id])) || a.nickname.localeCompare(b.nickname, 'hu'))
    : [];
  const editorColumns = sessionEdit ? [
    { title: 'Játékos', key: 'name', render: (_, p) => (
      <div>
        <div className="flex flex-wrap items-center gap-2"><span style={{ color: '#E5B15D', fontWeight: 'bold' }}>{p.nickname}</span>{inEvent(p) && <Tag color="green" style={{ margin: 0 }}>jelentkezett</Tag>}</div>
        <div style={{ color: '#9a8a8c', fontSize: 12 }}>{[p.fullName, p.riotId].filter(Boolean).join(' · ')}</div>
      </div>
    ) },
    { title: 'Pont', key: 'points', width: 140, render: (_, p) => (
      <InputNumber size="middle" min={-POINTS_MAX} max={POINTS_MAX} precision={0} value={sessionEdit.points[p.id] ?? null} placeholder="—" onChange={(v) => setPoints(p.id, v)} style={{ width: 110 }} aria-label={`${p.nickname} pontja`} />
    ) },
  ] : [];
  const editorValues = sessionEdit ? Object.values(sessionEdit.points) : [];
  const editorTotal = editorValues.reduce((s, v) => s + v, 0);

  const changed = snapshot.filter(r => r.delta !== 0).length;
  const autoInfo = league.autoStores === null
    ? null
    : league.autoStores.length
      ? `Új játékosok automatikusan: ${storeNames(league.autoStores)} eseményeiről, ${formatDay(league.seasonStart)} óta`
      : 'Automatikus beemelés kikapcsolva';

  return (
    <ConfigProvider theme={adminTheme}>
      {contextHolder}
      <div className="flex flex-col gap-4">
        {gamePicker}
        {leaguePicker}

        {/* Liga fejléc: állapot és publikálás */}
        <div className={`${panel} flex flex-col gap-3`} style={{ borderLeft: `5px solid ${getGameColor({ category: league.category })}` }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <Title level={3} style={{ margin: 0, color: '#f3ece3', fontWeight: 800, fontSize: phone ? 20 : undefined }}>{league.name}</Title>
              {autoInfo && <Text style={{ color: '#9a8a8c', fontSize: 13 }}>{autoInfo}</Text>}
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {league.published
                  ? <Text style={{ color: '#baaaac', fontSize: 13 }}>Utoljára publikálva: {formatPublishedAt(league.published.at)}{league.published.by ? ` (${league.published.by})` : ''}</Text>
                  : <Tag color="default" style={{ margin: 0 }}>Még nincs publikálva</Tag>}
                {unpublished && <Tag color="gold" style={{ margin: 0 }}>Nem publikált változások</Tag>}
              </div>
            </div>
            <div className={m.headerActions}>
              <Button type="primary" icon={<EyeOutlined />} style={{ color: '#000', fontWeight: 'bold' }} onClick={() => setPreviewOpen(true)}>Előnézet és publikálás</Button>
              <Button icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(`${origin}${leagueUrl(league)}`)} disabled={!league.published && seasons.length === 0}>{phone ? 'Link' : 'Link másolása'}</Button>
              <Button icon={<EyeOutlined />} style={sideBtn} href={leagueUrl(league)} target="_blank" rel="noopener" disabled={!league.published && seasons.length === 0}>Nyilvános oldal</Button>
              <Button icon={<SettingOutlined />} style={sideBtn} onClick={() => openSettings()}>Beállítások</Button>
              <Button icon={<FlagOutlined />} style={sideBtn} disabled={totals ? standings.length === 0 : sessions.length === 0} title={(totals ? standings.length === 0 : sessions.length === 0) ? (totals ? 'Még senkinek nincs pontja' : 'Nincs még rögzített alkalom') : 'A szezon végeredményének archiválása és új szezon indítása'} onClick={() => { closeForm.resetFields(); closeForm.setFieldsValue({ newName: '', keepPlayers: true }); setCloseOpen(true); }}>{phone ? 'Szezon zárása' : 'Szezon lezárása'}</Button>
            </div>
          </div>
          {league.autoStores === null && (
            <Alert
              type="info"
              showIcon
              title="Az új játékosok automatikusan is bekerülhetnek"
              description={`Válaszd ki, melyik bolt ${league.category} eseményeiről kerüljenek be a jelentkezők (a szezon kezdetétől). Pontot nem kapnak, azt továbbra is ti írjátok be.`}
              action={<Button size="small" type="primary" style={{ color: '#000', fontWeight: 'bold' }} onClick={() => openSettings(lastSelectedStores())}>Beállítás</Button>}
            />
          )}
        </div>

        <div className={panel}>
          <Tabs
            activeKey={totals && tab === 'sessions' ? 'points' : tab}
            onChange={setTab}
            items={[
              ...(totals ? [{ key: 'points', label: `Pontok (${standings.length})`, children: pointsTab() }] : []),
              ...(totals ? [] : [{
                key: 'sessions',
                label: `Alkalmak (${sessions.length})`,
                children: (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Text style={{ color: '#9a8a8c', fontSize: 13 }}>Alkalmanként írd be, ki hány pontot kapott. Akinél üresen hagyod, az nem vett részt.</Text>
                      <div className="flex flex-wrap gap-2" style={phone ? { width: '100%' } : undefined}>
                        {league.category === TDF_CATEGORY && <Button block={phone} size={phone ? 'large' : 'middle'} icon={<UploadOutlined />} style={sideBtn} onClick={() => setTdfOpen(true)}>TDF feltöltése</Button>}
                        {league.category === OP_CSV_CATEGORY && <Button block={phone} size={phone ? 'large' : 'middle'} icon={<UploadOutlined />} style={sideBtn} onClick={() => setCsvOpen(true)}>CSV feltöltése</Button>}
                        <Button type="primary" block={phone} size={phone ? 'large' : 'middle'} icon={<PlusOutlined />} style={{ color: '#000', fontWeight: 'bold' }} onClick={() => openSession(null)} disabled={players.length === 0}>Új alkalom</Button>
                      </div>
                    </div>
                    {players.length === 0 && <Text style={{ color: '#faad14' }}>Még nincs játékos. Az eseményekre jelentkezők maguktól bekerülnek, vagy a „Játékosok” fülön kézzel is felvehetsz valakit.</Text>}
                    {phone ? sessionCards() : <Table size="small" dataSource={sessions} rowKey="id" columns={sessionColumns} pagination={sessions.length > 15 ? { pageSize: 15 } : false} scroll={{ x: 600 }} locale={{ emptyText: <span style={{ color: '#a3a3ab' }}>Még nincs rögzített alkalom.</span> }} />}
                  </div>
                ),
              }]),
              {
                key: 'players',
                label: `Játékosok (${players.length})`,
                children: (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Text style={{ color: '#9a8a8c', fontSize: 13 }}>A ranglistán csak a becenév látszik, és csak az kerül fel, akinek már van pontja. A teljes nevet, az e-mail címet, a Riot- és POP-azonosítót, valamint a születési dátumot csak a szervezők látják.</Text>
                      <Button type="primary" block={phone} size={phone ? 'large' : 'middle'} icon={<UserAddOutlined />} style={{ color: '#000', fontWeight: 'bold' }} onClick={() => openPlayer({})}>Új játékos</Button>
                    </div>
                    <Input allowClear size={phone ? 'large' : 'middle'} prefix={<SearchOutlined style={{ color: '#9a8d89' }} />} placeholder="Játékos keresése (becenév, név, e-mail, Riot-azonosító)…" value={playerQuery} onChange={(e) => setPlayerQuery(e.target.value)} style={{ maxWidth: phone ? undefined : 420 }} />
                    {phone ? playerCards() : <Table size="small" dataSource={shownPlayers} rowKey="id" columns={playerColumns} pagination={shownPlayers.length > 25 ? { pageSize: 25 } : false} scroll={{ x: 820 }} locale={{ emptyText: <span style={{ color: '#a3a3ab' }}>{pq ? 'Nincs találat.' : 'Még nincs játékos.'}</span> }} />}
                  </div>
                ),
              },
              {
                key: 'standings',
                label: phone ? 'Állás' : 'Állás (piszkozat)',
                children: (
                  <div className="flex flex-col gap-3">
                    <Text style={{ color: '#9a8a8c', fontSize: 13 }}>Ez a jelenlegi, még nem feltétlenül publikált állás. A „Publikálás óta” oszlop mutatja, ki hány pontot kap a következő publikáláskor.</Text>
                    {phone ? standingRows() : <Table size="small" dataSource={snapshot} rowKey="playerId" columns={standingColumns} pagination={false} scroll={{ x: 480 }} locale={{ emptyText: <span style={{ color: '#a3a3ab' }}>Még senkinek nincs pontja.</span> }} />}
                  </div>
                ),
              },
              {
                key: 'seasons',
                label: phone ? `Szezonok (${seasons.length})` : `Korábbi szezonok (${seasons.length})`,
                children: (
                  <div className="flex flex-col gap-3">
                    <Text style={{ color: '#9a8a8c', fontSize: 13 }}>A lezárt szezonok végeredménye a nyilvános oldalon is visszanézhető. Csak becenevek szerepelnek benne.</Text>
                    {phone ? seasonCards() : <Table size="small" dataSource={seasons} rowKey="id" pagination={false} scroll={{ x: 640 }} locale={{ emptyText: <span style={{ color: '#a3a3ab' }}>Még nincs lezárt szezon.</span> }} columns={[
                      { title: 'Szezon', dataIndex: 'name', render: (t) => <span style={{ color: '#E5B15D', fontWeight: 'bold' }}>{t}</span> },
                      { title: 'Lezárva', dataIndex: 'closedAt', render: (d, s) => <span style={{ color: '#baaaac', whiteSpace: 'nowrap' }}>{formatPublishedAt(d)}{s.closedBy ? ` (${s.closedBy})` : ''}</span> },
                      { title: 'Győztes', dataIndex: 'winners', render: (w) => <span style={{ color: '#E0D6C8' }}>{w.join(', ') || '—'}</span> },
                      { title: 'Játékos', dataIndex: 'players', align: 'right' },
                      { title: '', key: 'actions', width: 96, render: (_, s) => (
                        <span className="flex">
                          <Button type="text" icon={<EyeOutlined />} aria-label="Megnyitás" style={{ color: '#E0D6C8' }} href={`${leagueUrl(league)}?szezon=${encodeURIComponent(s.id)}`} target="_blank" rel="noopener" />
                          <Popconfirm title="Törlöd ezt az archív szezont?" description="A végeredménye a nyilvános oldalról is eltűnik." onConfirm={() => deleteSeason(s)} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
                            <Button type="text" danger icon={<DeleteOutlined />} aria-label="Törlés" />
                          </Popconfirm>
                        </span>
                      ) },
                    ]} />}
                  </div>
                ),
              },
              // A napló csak a külön „Liga napló” joggal látszik (a szerver is csak nekik küldi el)
              ...(data.canViewLog ? [{
                key: 'log',
                label: 'Napló',
                children: (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Text style={{ color: '#9a8a8c', fontSize: 13 }}>Ki, mikor és mit változtatott ebben a ligában, a legutóbbi 300 bejegyzés. A pontok minden változása itt látszik, játékosonként a régi és az új értékkel.</Text>
                      <Checkbox checked={onlyPointLogs} onChange={(e) => setOnlyPointLogs(e.target.checked)}>Csak a pontok változásai</Checkbox>
                    </div>
                    {phone ? logCards() : <Table size="small" dataSource={logs} rowKey="id" pagination={logs.length > 25 ? { pageSize: 25, showSizeChanger: false } : false} scroll={{ x: 760 }} locale={{ emptyText: <span style={{ color: '#a3a3ab' }}>Nincs naplóbejegyzés.</span> }} columns={[
                      { title: 'Időpont', dataIndex: 'date', width: 190, render: (d) => <span style={{ color: '#baaaac', whiteSpace: 'nowrap' }}>{formatPublishedAt(d)}</span> },
                      { title: 'Ki', dataIndex: 'adminName', width: 120, render: (t) => <span style={{ color: '#E5B15D', fontWeight: 'bold' }}>{t}</span> },
                      { title: 'Művelet', dataIndex: 'action', width: 140, render: (t) => <Tag style={{ margin: 0 }}>{t}</Tag> },
                      { title: 'Részletek', dataIndex: 'details', render: (t) => <span style={{ color: '#E0D6C8', overflowWrap: 'anywhere' }}>{t}</span> },
                    ]} />}
                  </div>
                ),
              }] : []),
            ]}
          />
        </div>

        <div className={`${panel} flex flex-wrap items-center justify-between gap-2`}>
          <Text style={{ color: '#a8999b', fontSize: 12 }}>A liga törlésekor a játékosai és az alkalmai is véglegesen törlődnek, a nyilvános ranglista eltűnik.</Text>
          <Popconfirm title="Biztosan törlöd a ligát?" description="A játékosok, az alkalmak és a ranglista is törlődik." onConfirm={deleteLeague} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
            <Button danger size="small" icon={<DeleteOutlined />}>Liga törlése</Button>
          </Popconfirm>
        </div>
      </div>

      {tdfOpen && (
        <TdfImportModal
          league={league}
          players={players}
          sessions={sessions}
          busy={busy}
          post={post}
          phone={phone}
          onClose={() => setTdfOpen(false)}
          onSaved={(res) => {
            messageApi.success(`Pontok rögzítve.${res.added ? ` ${res.added} új játékos.` : ''} A ranglista a publikáláskor frissül.`);
            setTdfOpen(false);
            setTab('sessions');
            load();
          }}
        />
      )}

      {csvOpen && (
        <OpCsvImportModal
          league={league}
          players={players}
          sessions={sessions}
          busy={busy}
          post={post}
          phone={phone}
          onClose={() => setCsvOpen(false)}
          onSaved={(res) => {
            messageApi.success(`Pontok rögzítve.${res.added ? ` ${res.added} új játékos.` : ''} A ranglista a publikáláskor frissül.`);
            setCsvOpen(false);
            setTab('sessions');
            load();
          }}
        />
      )}

      {rbOpen && (
        <RbCsvImportModal
          league={league}
          players={players}
          standings={standings}
          busy={busy}
          post={post}
          phone={phone}
          onClose={() => setRbOpen(false)}
          onSaved={(res) => {
            messageApi.success(`${res.players} játékos kapott összesen ${res.total} pontot.${res.added ? ` ${res.added} új játékos.` : ''} A weboldalon az „Előnézet és publikálás” után látszik.`);
            setRbOpen(false);
            setPointDraft({});
            load();
          }}
        />
      )}

      {/* Előnézet: pontosan ez kerül ki a nyilvános oldalra */}
      <Modal
        title={modalTitle('Előnézet – így látják a játékosok')}
        open={previewOpen}
        onCancel={() => setPreviewOpen(false)}
        width={720}
        closeIcon={closeIcon}
        footer={[
          <Button key="cancel" onClick={() => setPreviewOpen(false)}>Mégse</Button>,
          <Button key="publish" type="primary" icon={<CloudUploadOutlined />} loading={busy} onClick={publish} style={{ color: '#000', fontWeight: 'bold' }}>Publikálás</Button>,
        ]}
      >
        <div className="flex flex-col gap-3 pt-2">
          <Text style={{ color: '#baaaac' }}>
            {league.published
              ? (unpublished ? `${changed} játékos pontja változik a legutóbbi publikálás óta.` : 'Nincs változás a legutóbbi publikálás óta. Publikáláskor mindenkinél „+0 pont” jelenik meg.')
              : 'Ez lesz az első publikálás: mindenki mellett az eddigi összes pontja jelenik meg.'}
          </Text>
          <Leaderboard league={league} rows={snapshot} publishedAt={new Date().toISOString()} compact />
        </div>
      </Modal>

      {/* Szezon lezárása: a végeredmény előnézete, az új szezon neve */}
      <Modal
        title={modalTitle('Szezon lezárása')}
        open={closeOpen}
        onCancel={() => setCloseOpen(false)}
        onOk={() => closeForm.submit()}
        okText="Szezon lezárása"
        cancelText="Mégse"
        confirmLoading={busy}
        okButtonProps={{ danger: true }}
        width={720}
        closeIcon={closeIcon}
        forceRender
      >
        <div className="flex flex-col gap-3 pt-2">
          <Text style={{ color: '#baaaac' }}>
            Ez lesz a(z) „{league.name}” végeredménye. Lezárás után archiválódik, és a nyilvános oldalon visszanézhető. Az alkalmak törlődnek, az új szezon nulláról indul, a ranglistája pedig az első publikáláskor jelenik meg. Az új szezonba a lezárás után tartott eseményekre jelentkezők kerülnek be automatikusan.
          </Text>
          <Leaderboard league={league} rows={snapshot} compact hideDelta subtitle="Végeredmény (előnézet)" />
          <Form form={closeForm} layout="vertical" requiredMark={false} onFinish={closeSeason}>
            <Form.Item name="newName" label="Az új szezon neve" rules={[{ required: true, whitespace: true, message: 'Add meg az új szezon nevét!' }]} extra="Pl.: Pokémon liga – 2027 tavasz">
              <Input maxLength={LEAGUE_NAME_MAX} />
            </Form.Item>
            <Form.Item name="keepPlayers" valuePropName="checked" style={{ marginBottom: 0 }} extra="Ha kiveszed a pipát, a játékosok adatai (teljes név, e-mail) is törlődnek; az új szezonban az eseményekre jelentkezők újra bekerülnek.">
              <Checkbox>Játékosok megtartása az új szezonra</Checkbox>
            </Form.Item>
          </Form>
        </div>
      </Modal>

      {/* Liga beállításai */}
      <Modal title={modalTitle('Liga beállításai')} open={settingsOpen} onCancel={() => setSettingsOpen(false)} onOk={() => settingsForm.submit()} okText="Mentés" cancelText="Mégse" confirmLoading={busy} okButtonProps={{ style: { color: '#000', fontWeight: 'bold' } }} closeIcon={closeIcon} forceRender width={600}>
        <Form form={settingsForm} layout="vertical" requiredMark={false} onFinish={saveSettings} className="mt-4">
          <Form.Item name="name" label="Liga neve" rules={[{ required: true, whitespace: true, message: 'Add meg a liga nevét!' }]}>
            <Input maxLength={LEAGUE_NAME_MAX} />
          </Form.Item>
          <StoreInputs />
        </Form>
        {league.ignoredCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2" style={{ background: '#2a2022', border: '1px solid #2a2022' }}>
            <Text style={{ color: '#baaaac', fontSize: 13 }}>A törölt játékosok nem kerülnek vissza automatikusan az eseményekről.</Text>
            <Popconfirm title="Visszaengeded a törölt játékosokat?" description="Ha jelentkeztek a liga eseményeire, újra bekerülnek (pont nélkül)." onConfirm={clearIgnored} okText="Igen" cancelText="Mégse">
              <Button size="small" icon={<UndoOutlined />} style={sideBtn}>Visszaengedés</Button>
            </Popconfirm>
          </div>
        )}
      </Modal>

      {/* Játékos felvétele / szerkesztése */}
      <Modal title={modalTitle(playerEdit?.id ? 'Játékos szerkesztése' : 'Új játékos')} open={playerEdit !== null} onCancel={() => setPlayerEdit(null)} onOk={() => playerForm.submit()} okText={playerEdit?.id ? 'Mentés' : 'Felvétel'} cancelText="Mégse" confirmLoading={busy} okButtonProps={{ style: { color: '#000', fontWeight: 'bold' } }} closeIcon={closeIcon} forceRender zIndex={1100}>
        <Form form={playerForm} layout="vertical" requiredMark={false} onFinish={savePlayer} className="mt-4">
          <Form.Item name="fullName" label="Teljes név" dependencies={['riotId']} rules={[({ getFieldValue }) => ({ required: !['event', 'rgn', 'tdf', 'csv'].includes(playerEdit?.source) && !String(getFieldValue('riotId') || '').trim(), whitespace: true, message: 'Add meg a teljes nevet!' })]} extra="Csak a szervezők látják. Eseményről, TDF vagy CSV fájlból beemelt, illetve Riot-azonosítóval felvett játékosnál nem kötelező.">
            <Input maxLength={120} placeholder="Vezetéknév Keresztnév" autoComplete="off" />
          </Form.Item>
          <Form.Item name="nickname" label="Becenév" rules={[{ required: true, whitespace: true, message: 'Add meg a becenevet!' }, { min: 2, max: 24, message: '2-24 karakter' }]} extra="Ez látszik a ranglistán.">
            <Input maxLength={24} placeholder="Pl.: PikaMester" autoComplete="off" />
          </Form.Item>
          <Form.Item name="email" label="E-mail cím" dependencies={['riotId']} rules={[({ getFieldValue }) => ({ required: !['event', 'rgn', 'tdf', 'csv'].includes(playerEdit?.source) && !String(getFieldValue('riotId') || '').trim(), type: 'email', message: 'Érvényes e-mail címet adj meg!' })]} extra="Csak a szervezők látják. Egy ligában egy e-mail címmel egy játékos lehet; az eseményekre jelentkezőket ez alapján ismeri fel a rendszer. Ha a játékos 12 hónapig egy alkalmon sem vesz részt, az adatai automatikusan törlődnek.">
            <Input type="email" placeholder="nev@pelda.hu" autoComplete="off" />
          </Form.Item>
          <Form.Item name="riotId" label="Riot-azonosító (nem kötelező)" extra="Név#TAG formában, pl. Flagger#7777. A Riftbound oldalas események jelentkezőit ez alapján ismeri fel a rendszer.">
            <Input maxLength={52} placeholder="Név#TAG" autoComplete="off" />
          </Form.Item>
          <Form.Item name="popId" label="POP-azonosító (nem kötelező)" extra="A Play! Pokémon azonosító. A TDF fájlok játékosait ez alapján ismeri fel a rendszer; ha rossz játékoshoz került, itt javítható.">
            <Input maxLength={12} inputMode="numeric" placeholder="Pl.: 1234567" autoComplete="off" />
          </Form.Item>
          {league?.category === OP_CSV_CATEGORY && (
            <Form.Item name="bandaiId" label="Bandai tagsági szám (nem kötelező)" extra="A One Piece versenyek végeredményében (CSV) szereplő Membership Number. A feltöltött fájlok játékosait ez alapján ismeri fel a rendszer; ha rossz játékoshoz került, itt javítható.">
              <Input maxLength={16} inputMode="numeric" placeholder="Pl.: 0000937099" autoComplete="off" />
            </Form.Item>
          )}
        </Form>
      </Modal>

      {/* Alkalom rögzítése: játékosonként a pont */}
      <Modal
        title={modalTitle(sessionEdit?.id ? 'Alkalom szerkesztése' : 'Új alkalom')}
        open={sessionEdit !== null}
        onCancel={() => setSessionEdit(null)}
        width={phone ? '100%' : 760}
        rootClassName={phone ? m.fullModal : undefined}
        closeIcon={closeIcon}
        footer={sessionEdit && (phone ? (
          <div className={m.editorFoot}>
            <span>{editorValues.length} játékos · {editorTotal} pont</span>
            <Button size="large" onClick={() => setSessionEdit(null)}>Mégse</Button>
            <Button size="large" type="primary" loading={busy} onClick={saveSession} style={{ color: '#000', fontWeight: 'bold' }}>Mentés</Button>
          </div>
        ) : [
          <span key="sum" style={{ color: '#9a8a8c', marginRight: 12 }}>{editorValues.length} játékos · {editorTotal} pont összesen</span>,
          <Button key="cancel" onClick={() => setSessionEdit(null)}>Mégse</Button>,
          <Button key="save" type="primary" loading={busy} onClick={saveSession} style={{ color: '#000', fontWeight: 'bold' }}>Mentés</Button>,
        ])}
      >
        {sessionEdit && (
          <div className="flex flex-col gap-3 pt-2">
            <label className="flex flex-col gap-1">
              <span style={{ color: '#baaaac', fontSize: 13 }}>Esemény (nem kötelező)</span>
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder="Válaszd ki az eseményt, a jelentkezői kerülnek előre..."
                value={sessionEdit.tournamentId}
                onChange={(v) => pickEvent(v ?? null)}
                options={[
                  ...(selectedEvent && !events.some(e => e.id === selectedEvent.id) ? [{ value: selectedEvent.id, label: selectedEvent.name }] : []),
                  ...events.map(e => ({ value: e.id, label: `${formatDay(String(e.date).slice(0, 10))} ${String(e.date).slice(11, 16)} – ${e.name} (${STORE_NAMES[e.store] || e.store}, ${players.filter(p => p.eventIds.includes(e.id)).length} jelentkező)` })),
                ]}
                notFoundContent={<span style={{ color: '#a3a3ab' }}>Nincs esemény a szezonban.</span>}
              />
            </label>
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1">
                <span style={{ color: '#baaaac', fontSize: 13 }}>Dátum</span>
                <Input type="date" value={sessionEdit.date} onChange={(e) => setSessionEdit(s => ({ ...s, date: e.target.value }))} style={{ width: phone ? '100%' : 180 }} />
              </label>
              <label className="flex flex-col gap-1 flex-1 min-w-[220px]">
                <span style={{ color: '#baaaac', fontSize: 13 }}>Megnevezés (nem kötelező)</span>
                <Input value={sessionEdit.title} maxLength={SESSION_TITLE_MAX} onChange={(e) => setSessionEdit(s => ({ ...s, title: e.target.value }))} placeholder="Pl.: 3. forduló" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input allowClear prefix={<SearchOutlined style={{ color: '#9a8d89' }} />} placeholder="Játékos keresése..." value={sessionQuery} onChange={(e) => setSessionQuery(e.target.value)} style={{ maxWidth: phone ? undefined : 260 }} />
              {selectedEvent && <Checkbox checked={onlyEventPlayers} onChange={(e) => setOnlyEventPlayers(e.target.checked)}>Csak az esemény jelentkezői</Checkbox>}
              <Button icon={<UserAddOutlined />} style={sideBtn} onClick={() => openPlayer({})}>Új játékos</Button>
            </div>
            {(sessionEdit.tdf || sessionEdit.opCsv) && <Alert type="info" showIcon title={`Ezeket a pontokat a ${sessionEdit.tdf ? 'TDF' : 'CSV'} fájl alapján számolta a rendszer (${fileRulesText(sessionEdit)}). Itt kézzel átírhatod őket, a változás naplózódik.`} />}
            <Text style={{ color: '#a8999b', fontSize: 12 }}>Írd be a pontot (0 is lehet, levonásnál negatív). Akinél üresen marad, az nem vett részt ezen az alkalmon. A pontok minden változása naplózódik.</Text>
            {phone ? (
              editorRows.length === 0 ? <p className={m.empty}>{selectedEvent && onlyEventPlayers && !q ? 'Erre az eseményre még nincs beemelt jelentkező.' : 'Nincs találat.'}</p> : (
                <div className={m.editorList}>
                  {editorRows.map(p => {
                    const v = sessionEdit.points[p.id];
                    return (
                      <div key={p.id} className={m.editorRow}>
                        <span className={m.editorName}>
                          <b>{p.nickname}</b>{inEvent(p) && <Tag color="green" style={{ margin: '0 0 0 6px' }}>jelentkezett</Tag>}
                          {(p.fullName || p.riotId) && <small>{[p.fullName, p.riotId].filter(Boolean).join(' · ')}</small>}
                        </span>
                        {/* Az iPhone számbillentyűzetén nincs mínuszjel: az előjelet ez a gomb váltja */}
                        <button type="button" className={m.sign} onClick={() => setPoints(p.id, -v)} disabled={!v} aria-label={`${p.nickname} pontjának előjele`}>±</button>
                        <InputNumber size="large" inputMode="numeric" min={-POINTS_MAX} max={POINTS_MAX} precision={0} controls={false} value={v ?? null} placeholder="—" onChange={(val) => setPoints(p.id, val)} style={{ width: 92 }} aria-label={`${p.nickname} pontja`} />
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <Table size="small" dataSource={editorRows} rowKey="id" columns={editorColumns} pagination={false} scroll={{ y: 420 }} locale={{ emptyText: <span style={{ color: '#a3a3ab' }}>{selectedEvent && onlyEventPlayers && !q ? 'Erre az eseményre még nincs beemelt jelentkező.' : 'Nincs találat.'}</span> }} />
            )}
          </div>
        )}
      </Modal>
    </ConfigProvider>
  );
}
