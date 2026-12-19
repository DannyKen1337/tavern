# Folytatás (2026-12-19, a felhasználó kérése: elfogyott a token, mentsd el, ami nincs kész)

## 1. Riftbound liga: versenyállás (CSV) feltöltése – KÓD KÉSZ, E2E MÉG NEM FUTOTT
A felhasználó kérése szó szerint: „Mostmár lehet letölteni ilyet a riftbound ligához. Csináld meg, hogy magától tudja adni a pontokat, de az elején kérdezze meg, mennyi pont jár a győzelemért, döntetlenért, megjelenésért és loseért.”
Minta: `tavern-évzáró-nexus-night-bo3-standings-round-4.csv` (fejléc: `Rank,Player Name,Record,Score,OMW%,GW%,OGW%,Deck Legend`; Record `="W-L-D"` = győzelem-vereség-döntetlen; Player Name = Riot-azonosító).

Kész (commitolva a tesztágon):
- `lib/csvRows.js` (közös CSV-olvasó + ujjlenyomat, az `opCsv.js` is ezt használja), `lib/rbCsv.js` (parser, pontozás, fájlnévből cím/forduló), `lib/rbCsvMatch.js` (párosítás Riot-azonosító, majd név szerint), unit: `lib/rbCsv.test.mjs` (4/4 zöld).
- `UPLOAD_RB_CSV` az `app/api/admin-leagues/route.js`-ben: a pont = megjelenés + W×győzelem + D×döntetlen + L×vereség, az összpontokhoz adódik; ujjlenyomat a ligán (`rbImports`, kétszer nem tölthető fel), a legutóbbi pontozás `rbRules` (előtölti az ablakot); napló `LIGA PONTOK` „CSV feltöltve (Riftbound)”.
- `components/RbCsvImportModal.jsx` (1. négy pont, 2. fájl, 3. előnézet átírható ponttal, régi → új összpont), gomb a Pontok fülön (`components/LeagueAdmin.jsx`, „Versenyállás feltöltése (CSV)”).
- E2E: `tests/e2e/liga-riftbound-csv.mjs`, a `run.mjs` ROUNDS-ban a `liga-riftbound` után.

Hátravan:
- Az e2e lefuttatása (3181-es porton: `E2E_PORT=3181 node tests/e2e/server.mjs` háttérben, aztán `E2E_PORT=3181 node tests/e2e/liga-riftbound-csv.mjs`), a hibák javítása; a `liga-riftbound` és a `ligak-tobb` újrafuttatása.
- `npm run test:unit` és ESLint (az új fájlokra már 0 hiba volt).
- Jegyzet: `docs/jegyzet/liga-jatekosok.md` Riftbound része (új bekezdés: CSV-feltöltés, 2026-12-19, a felhasználó kérése).
- Changelog nem kell (csak a liga kezelőit érinti).

## 2. Előrendelés átköltöztetése a webshopba – MÉG NINCS KÓD
A felhasználó kérése: „Az előrendelés oldalt engedjük el, maradjon a webshopon belül.” Válaszai: „csak a webshopon belül legyen külön előrendelés fül, ami úgy nézzen ki mint a webshop. Az eddigi előrendelés oldal szűnjön meg.” / „A webshopban is a stripeos fizetés legyen előtérbe helyezve, akik utólag fizetnek nem biztos hogy el tudják nekik tenni.”

Terv (külön commit):
- Új fül `/webshop/elorendeles` (statikus route a `app/(naptar)/webshop/[jatek]` mellett), webshopos kártyákkal (`ShopList`/`ShopProductCard`), fejlécben a kérdés gomb (PreorderContact).
- A `ShopList` „Előrendelés” szegmense erre a címre vigyen.
- A régi `/elorendeles` oldal → átirányítás: `?termek=ID` → a termék webshop-linkje, különben `/webshop/elorendeles` (a `?jatek`/`?bolt` szűrőként). A `/elorendeles/lemondas` MARAD (levelekből linkelve).
- Linkek frissítése: `app/sitemap.js`, `app/global-not-found.js`, `components/ShopList.jsx` (üres állapot), `PlayerAccountPage.jsx`, `BroadcastAdmin.jsx`, `PreorderAdmin.jsx` („Megnyitás”), `AppBar.jsx`, `lib/storeInfo.js` (`preorderUrl`), `lib/preorders.js` (`preorderLink`, `preorderGameLink`, `preorderStoreLink`), `lib/playerPrefs.js`, `lib/csp.js`, `weblap/components/Overlays.jsx` (iframe embed), `weblap/lib/calendar.js` (`PREORDER_URL`).
- Kosár: a Stripe „Tovább a fizetéshez” elsődleges; ha minden tétel előrendelés, alatta csendesebb „Előrendelem, átvételkor fizetek” (a meglévő `/api/preorders`-szel), figyelmeztetéssel: fizetés nélkül nem biztos, hogy félre tudjuk tenni. (Értelmezés, a végén jelezni a felhasználónak.)
- Jelezni: a nem webshopba kapcsolt (`shopEnabled`) előrendelések így nem látszanak.
- Kb. 30 e2e teszt nyitja a régi oldalt (elorendeles-*, urlapok, esemeny-leiras, weblap-elorendeles, kerdes-animacio, nevezesi-dij, telefon-ablakok, termekszerkeszto, fokusz, akadalymentesseg, gombok-lib, stilus-lib, csp, linkek, hiba-oldal, gyorsitotar, alkalmazas(-offline), admin-udvozlo, admin-uzenetek, utc-szerver, regi-vercel-cim, weblap-fooldal, weblap-jogi, elorendelok): átírni.
- Jegyzet: `docs/jegyzet/elorendeles.md`. Élesbe csak a webshoppal együtt, a Stripe-kulcsok után.

## 3. Korábbról
- A `925716d` (naptár/előrendelés/webshop letisztítás) visszavonható: `git revert 925716d`, ha nem tetszik.
- Webshop: link a bolthoz, Stripe/Billingo kulcsok, jogi szövegek (`docs/webshop-holnapra.md`).
