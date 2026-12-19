// A Riftbound állás játékosainak párosítása a liga játékosaival: Riot-azonosító, ennek hiányában egyértelmű névegyezés
// (a # előtti név a becenévvel vagy a teljes névvel, olyan játékossal, akinek még nincs Riot-azonosítója).
// Nincs találat: null, azaz új játékos.
import { nicknameKey, riotIdKey, nicknameFromRiotName } from '@/lib/leagues';

export function matchRbPlayers(csvPlayers, leaguePlayers) {
  const used = new Set();
  const result = new Map();
  for (const p of csvPlayers) {
    const hit = leaguePlayers.find(lp => lp.riotId && riotIdKey(lp.riotId) === riotIdKey(p.name));
    if (hit) { result.set(p.name, String(hit.id)); used.add(String(hit.id)); }
  }
  for (const p of csvPlayers) {
    if (result.has(p.name)) continue;
    const keys = new Set([nicknameKey(p.displayName), nicknameKey(p.name)]);
    const hits = leaguePlayers.filter(lp => !lp.riotId && !used.has(String(lp.id)) && (keys.has(nicknameKey(lp.nickname)) || keys.has(nicknameKey(lp.fullName))));
    if (hits.length === 1) { result.set(p.name, String(hits[0].id)); used.add(String(hits[0].id)); } else result.set(p.name, null);
  }
  return result;
}

export const defaultRbNickname = (p) => nicknameFromRiotName(p.displayName, p.tag) || 'Játékos';
