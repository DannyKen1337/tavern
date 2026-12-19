"use client";
import { useMemo, useRef, useState } from 'react';
import { Modal, Button, InputNumber, Input, Select, Alert, Typography, Popconfirm } from 'antd';
import { CloseOutlined, UploadOutlined } from '@ant-design/icons';
import { POINTS_MAX, normalizeNickname, nicknameKey, uniqueNickname, riotIdKey } from '@/lib/leagues';
import { parseRbCsv, sanitizeRbRules, rbPoints, rbRoundFromFileName, RB_RULE_FIELDS, RB_RULE_MAX, RB_CSV_MAX_BYTES } from '@/lib/rbCsv';
import { matchRbPlayers, defaultRbNickname } from '@/lib/rbCsvMatch';
import ImportPointsInput from './ImportPointsInput';
import m from './LeagueAdmin.module.css';

const { Text } = Typography;
const EMPTY_RULES = { win: null, draw: null, loss: null, attendance: null };
const formatDay = (d) => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' }); };

export default function RbCsvImportModal({ league, players, standings, busy, post, onClose, onSaved, phone }) {
  const inputRef = useRef(null);
  const [rules, setRules] = useState(league.rbRules ? { ...EMPTY_RULES, ...league.rbRules } : EMPTY_RULES);
  const [upload, setUpload] = useState(null);
  const [error, setError] = useState('');
  const [choices, setChoices] = useState({});
  const [overrides, setOverrides] = useState({});

  const pickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUpload(null);
    if (file.size > RB_CSV_MAX_BYTES) { setError('A fájl túl nagy, ez nem a verseny állása.'); return; }
    const csv = await file.text();
    const parsed = parseRbCsv(csv);
    if (parsed.error) { setError(parsed.error); return; }
    setError('');
    const matches = matchRbPlayers(parsed.players, players);
    const taken = new Set(players.map(p => nicknameKey(p.nickname)));
    const next = {};
    for (const p of parsed.players) {
      const playerId = matches.get(p.name);
      const nickname = playerId ? '' : uniqueNickname(defaultRbNickname(p), taken);
      if (nickname) taken.add(nicknameKey(nickname));
      next[p.name] = { playerId, nickname };
    }
    setChoices(next);
    setOverrides({});
    setUpload({ fileName: file.name, csv, parsed, round: rbRoundFromFileName(file.name) });
  };

  const parsed = upload?.parsed || null;
  const validRules = sanitizeRbRules(rules);
  const duplicate = parsed ? (league.rbImports || []).find(i => i.fingerprint === parsed.fingerprint) : null;
  const usedPlayers = useMemo(() => new Set(Object.values(choices).map(c => c.playerId).filter(Boolean)), [choices]);
  const byId = useMemo(() => new Map(players.map(p => [p.id, p])), [players]);
  const totalNow = useMemo(() => new Map(standings.map(r => [r.playerId, r.points])), [standings]);

  const nicknameProblem = (name) => {
    const nick = choices[name]?.nickname;
    if (!normalizeNickname(nick)) return 'A becenév 2-24 karakter (betű, szám, szóköz, pont, aláhúzás, kötőjel).';
    if (players.some(p => nicknameKey(p.nickname) === nicknameKey(nick))) return 'Ez a név már szerepel a ligában: ha ő az, válaszd ki fent, különben adj meg másik becenevet.';
    if (Object.entries(choices).some(([id, c]) => id !== name && !c.playerId && nicknameKey(c.nickname) === nicknameKey(nick))) return 'Ezt a becenevet másnak is beírtad.';
    return null;
  };
  const hasNicknameProblem = parsed ? parsed.players.some(p => !choices[p.name]?.playerId && nicknameProblem(p.name)) : false;
  const computedOf = (p) => (validRules ? rbPoints(p, validRules) : null);
  const pointsOf = (p) => overrides[p.name] ?? computedOf(p) ?? 0;
  const beforeOf = (p) => { const id = choices[p.name]?.playerId; if (!id) return 0; const lp = byId.get(id); return totalNow.get(id) ?? (Number.isInteger(lp?.points) ? lp.points : 0); };
  const outOfRange = parsed ? parsed.players.some(p => { const after = beforeOf(p) + pointsOf(p); return after < 0 || after > POINTS_MAX; }) : false;
  const canSave = !!parsed && !!validRules && !duplicate && !hasNicknameProblem && !outOfRange;
  const setOverride = (name, v) => setOverrides(o => { const next = { ...o }; if (v === undefined) delete next[name]; else next[name] = v; return next; });
  const setChoice = (name, patch) => setChoices(c => ({ ...c, [name]: { ...c[name], ...patch } }));

  const save = async () => {
    const res = await post('UPLOAD_RB_CSV', {
      leagueId: league.id,
      csv: upload.csv,
      fileName: upload.fileName,
      rules: validRules,
      assignments: parsed.players.map(p => ({ name: p.name, playerId: choices[p.name].playerId || null, nickname: choices[p.name].nickname, ...(overrides[p.name] !== undefined ? { points: overrides[p.name] } : {}) })),
    });
    if (res) onSaved(res);
  };

  const total = parsed && validRules ? parsed.players.reduce((sum, p) => sum + pointsOf(p), 0) : 0;
  const existingCount = parsed ? parsed.players.filter(p => choices[p.name]?.playerId).length : 0;
  const summary = parsed ? `${parsed.players.length} játékos${validRules ? ` · +${total} pont` : ''}` : '';
  const saveBtn = (
    <Popconfirm
      key="save"
      title="Jóváhagyod a pontokat?"
      description={parsed ? `${parsed.players.length} játékos kap összesen ${total} pontot (${existingCount} meglévő, ${parsed.players.length - existingCount} új játékos). A pontok az összpontjukhoz adódnak.` : ''}
      okText="Igen, rögzítsd"
      cancelText="Mégse"
      onConfirm={save}
      disabled={!canSave}
      zIndex={1200}
    >
      <Button size={phone ? 'large' : 'middle'} type="primary" loading={busy} disabled={!canSave} style={canSave ? { color: '#000', fontWeight: 'bold' } : { fontWeight: 'bold' }} data-rb-csv-mentes>{phone ? 'Jóváhagyás' : 'Jóváhagyás és rögzítés'}</Button>
    </Popconfirm>
  );
  const cancelBtn = <Button key="cancel" size={phone ? 'large' : 'middle'} onClick={onClose}>Mégse</Button>;

  return (
    <Modal
      title={<span style={{ fontWeight: 800, color: '#f3ece3' }}>Versenyállás feltöltése (CSV)</span>}
      open
      onCancel={onClose}
      width={phone ? '100%' : 760}
      rootClassName={phone ? m.fullModal : undefined}
      closeIcon={<CloseOutlined style={{ color: '#b8aca7' }} />}
      footer={phone
        ? <div className={m.editorFoot}><span>{summary}</span>{cancelBtn}{saveBtn}</div>
        : [<span key="sum" style={{ color: '#9a8a8c', marginRight: 12 }}>{summary}</span>, cancelBtn, saveBtn]}
    >
      <div className="flex flex-col gap-3 pt-2" data-rb-csv>
        <Text style={{ color: '#baaaac', fontWeight: 700 }}>1. Hány pont jár ezen a versenyen?</Text>
        <div className="flex flex-wrap gap-3">
          {RB_RULE_FIELDS.map(([key, label]) => (
            <label key={key} className="flex flex-col gap-1">
              <span style={{ color: '#baaaac', fontSize: 13 }}>{label}</span>
              <InputNumber
                size={phone ? 'large' : 'middle'}
                inputMode="numeric"
                min={0}
                max={RB_RULE_MAX}
                precision={0}
                controls={false}
                value={rules[key]}
                placeholder="pont"
                status={parsed && rules[key] === null ? 'warning' : undefined}
                onChange={(v) => setRules(r => ({ ...r, [key]: Number.isInteger(v) ? v : null }))}
                style={{ width: phone ? 92 : 110 }}
                aria-label={`${label}: pont`}
                data-rb-szabaly={key}
              />
            </label>
          ))}
        </div>
        <Text style={{ color: '#a8999b', fontSize: 12 }}>
          {league.rbRules ? 'A legutóbbi feltöltés pontozását írtuk be, nézd át, hogy most is ez jár-e. ' : ''}
          Egy játékos pontja: megjelenés + győzelmenként, döntetlenenként és vereségenként járó pont. A megjelenésért járó pontot mindenki megkapja, aki a fájlban szerepel.
        </Text>

        <Text style={{ color: '#baaaac', fontWeight: 700, marginTop: 4 }}>2. Az állás fájlja</Text>
        <Text style={{ color: '#a8999b', fontSize: 12 }}>A verseny végén a versenyoldalról letöltött …-standings-round-….csv fájl. Az utolsó forduló utáni állást töltsd fel.</Text>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={inputRef} type="file" accept=".csv,text/csv" onChange={pickFile} style={{ display: 'none' }} aria-label="CSV fájl" />
          <Button icon={<UploadOutlined />} size={phone ? 'large' : 'middle'} onClick={() => inputRef.current?.click()}>{upload ? 'Másik fájl' : 'Fájl kiválasztása'}</Button>
          {upload && <Text style={{ color: '#9a8a8c', fontSize: 13, overflowWrap: 'anywhere' }}>{upload.fileName}</Text>}
        </div>
        {error && <Alert type="error" showIcon title={error} />}

        {parsed && (
          <>
            {upload.round && <Text style={{ color: '#a8999b', fontSize: 13 }}>A fájl a {upload.round}. forduló utáni állás. Ha a versenyen több forduló volt, töltsd le újra a végén.</Text>}
            {duplicate && <Alert type="error" showIcon title={`Ezt az állást már feltöltötték (${formatDay(duplicate.at)}${duplicate.by ? `, ${duplicate.by}` : ''}). Ha valakinek mégis rossz lett a pontja, a Pontok fülön írd át.`} />}
            {!validRules && <Alert type="warning" showIcon title="Írd be fent mind a négy pontot (0 is lehet), utána látod, ki mennyit kap." />}

            <Text style={{ color: '#baaaac', fontWeight: 700, marginTop: 4 }}>3. Ki hány pontot kap?</Text>
            <Text style={{ color: '#a8999b', fontSize: 12 }}>Nézd át, és ha minden jó, hagyd jóvá. A pontot bárkinél átírhatod. Akinek a Riot-azonosítója vagy a neve már szerepel a ligában, annak az összpontjához adódik; ha rossz játékost választott ki a rendszer, itt átírhatod. Akit nem talál, új játékosként kerül be.</Text>
            <div className={m.list}>
              {parsed.players.map(p => {
                const choice = choices[p.name] || {};
                const target = choice.playerId ? byId.get(choice.playerId) : null;
                const problem = choice.playerId ? null : nicknameProblem(p.name);
                const before = beforeOf(p);
                const after = before + pointsOf(p);
                return (
                  <div key={p.name} className={m.card} data-rb-csv-sor={p.name}>
                    <div className={m.cardTop}>
                      <span className={m.cardTitle} style={{ overflowWrap: 'anywhere' }}>{p.place}. {p.name}</span>
                      <ImportPointsInput computed={computedOf(p)} value={overrides[p.name]} onChange={(v) => setOverride(p.name, v)} phone={phone} label={p.name} />
                    </div>
                    <span className={m.cardSub} style={{ fontVariantNumeric: 'tabular-nums' }}>{p.wins} győzelem · {p.draws} döntetlen · {p.losses} vereség</span>
                    <span className={m.cardSub} style={{ color: target ? '#8fd18f' : '#E5B15D', fontVariantNumeric: 'tabular-nums' }}>
                      {target ? `Már a ligában: ${target.riotId || target.nickname}` : 'Új játékos'}{validRules ? ` · összpont: ${before} → ${after}` : ''}
                    </span>
                    {(after < 0 || after > POINTS_MAX) && <Text style={{ color: '#ff7875', fontSize: 12 }}>Az összpont 0 és {POINTS_MAX} között lehet.</Text>}
                    <div className="flex flex-wrap gap-2 mt-1">
                      <Select
                        showSearch
                        optionFilterProp="label"
                        value={choice.playerId || ''}
                        onChange={(v) => setChoice(p.name, v ? { playerId: v } : { playerId: null, nickname: choice.nickname || uniqueNickname(defaultRbNickname(p), new Set([...players.map(x => nicknameKey(x.nickname)), ...Object.values(choices).map(c => nicknameKey(c.nickname))])) })}
                        options={[
                          { value: '', label: 'Új játékos' },
                          ...players.map(lp => ({
                            value: lp.id,
                            label: `${lp.riotId || lp.nickname}${lp.riotId && lp.nickname !== lp.riotId ? ` – ${lp.nickname}` : ''}`,
                            disabled: (usedPlayers.has(lp.id) && choice.playerId !== lp.id) || (!!lp.riotId && riotIdKey(lp.riotId) !== riotIdKey(p.name)),
                          })),
                        ]}
                        style={{ flex: '1 1 220px', minWidth: 0 }}
                        aria-label={`${p.name} párosítása`}
                      />
                      {!choice.playerId && (
                        <Input
                          value={choice.nickname}
                          maxLength={24}
                          status={problem ? 'error' : undefined}
                          onChange={(e) => setChoice(p.name, { nickname: e.target.value })}
                          placeholder="Becenév"
                          style={{ flex: '1 1 160px', minWidth: 0 }}
                          aria-label={`${p.name} beceneve`}
                        />
                      )}
                    </div>
                    {problem && <Text style={{ color: '#ff7875', fontSize: 12 }}>{problem}</Text>}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
