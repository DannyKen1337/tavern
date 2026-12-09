@AGENTS.md

# Tavern naptár és weboldal – projektjegyzet

Rövid összefoglaló a munkához. **A részletek témánként a `docs/jegyzet/` mappában vannak**: mielőtt egy területhez nyúlsz, olvasd el a hozzá tartozó jegyzetet, és a kódot a jelzett helyeken ellenőrizd. Új döntést vagy funkciót a megfelelő jegyzetbe írj (dátummal, „a felhasználó kérése”); ide csak a mindenhol érvényes szabály és a nyitott teendő kerüljön, röviden.

## Jegyzetek (docs/jegyzet/)
| Fájl | Miről |
|---|---|
| `weboldal.md` | A tavern.hu weboldal (`weblap/`): főoldal, fejléc, mozgások, betűk, Galéria, képek a Blobon, Hírek / Facebook-posztok, „Írj nekünk”, szerkesztő, előnézet és kirakás |
| `jogi.md` | ÁSZF, adatkezelési tájékoztató, impresszum, a tulajdonosok válaszai, megőrzési idők |
| `nyilvanos-naptar.md` | Telefonos alkalmazás (PWA: telepítés, service worker, alsó menü) és a bemutató posztja; Pokémon prerelease; nyilvános naptár (havi / heti / lista), betöltő (booster, kocka), eseményoldal, Google-eseményadatok, várólista-levél |
| `admin.md` | Admin felület (`AdminApp`), telefonos nézet, check-in, személyes adatok szintjei, betöltő / üdvözlés, teljes név, fiók szerkesztése, felhívás az új teendőkre |
| `levelezes-ertesitesek.md` | Értesítés a látogatóknak; levélküldés (SMTP / Resend), Üzenetek, postafiók és Beérkezett levelek, mellékletek, válasz, körlevél, telefonos értesítés és riasztás |
| `jatekosfiok.md` | Játékosfiók: belépés Google- vagy Discord-fiókkal, érdeklődés és értesítések (e-mail, telefon), Fiókom oldal, beállítás |
| `elorendeles.md` | Előrendelés: boltonként, Stripe „Megveszem most”, kérdés, „Megérkezett” értesítő, űrlapok |
| `asztalfoglalas-telitettseg.md` | Asztalfoglalás (kérés, döntés, szerkeszthető levél) és a napi telítettség modul |
| `liga-jatekosok.md` | Ligák (TDF, One Piece CSV, Riftbound pontok, több liga) és a játékos bázis |
| `uzemeltetes.md` | Vercel, régió, Atlas-felhasználók, mentés és visszatöltés, takarítás, gyorsítótár, hibaösszesítő, oldaltérkép, leállásfigyelő |
| `biztonsag.md` | CSRF, CSP, munkamenet, belépési korlátok, rejtett admin, jelszószabály, e-mail-ellenőrzés |
| `tesztkornyezet.md` | A helyi tesztkörnyezet (asztali indítók Macen és Windowson, TavernTeszt adatbázis, `TEST_ENV`) |
| `allapot.md` | Korábbi élesítések és állapotjegyzetek (napló) |

## Felépítés
- Egy Next.js 16 app (lásd AGENTS.md: olvasd a `node_modules/next/dist/docs/` leírását), a Vercelen (Pro csomag, Frankfurt / fra1), adatbázis: MongoDB Atlas (M0, „Tavern_DB” projekt, `cluster0.o2okayn`; az élő oldal a `tavern-elo`, a tesztkörnyezet a `tavern-teszt` felhasználóval; részletek: `uzemeltetes.md`).
- **Ágak:** a fejlesztés a `weblap-szerkesztes` ágon megy (ez a Vercelen nem települ: `vercel.json` `ignoreCommand`), az élő oldal a `master` (push → deploy, fast-forward a `weblap-szerkesztes`-ről). A commitok a DannyKen1337 GitHub-profilhoz kötődnek (helyi git e-mail: a GitHub noreply címe).
- **Költségkeret:** a felhasználó kérésére a havi benne foglalt kereten felül 1 dollárnál a Vercel minden projektet leállít (Spend Management, `vercel billing budgets`). Ha az oldal hirtelen nem elérhető, először ezt nézd (újraindítás: Spend Management › „Resume Project”).
- Két gyökér-layout (route group): `app/(naptar)` a naptár (Tailwind + antd, Cinzel / Manrope a `--font-cinzel` / `--font-manrope` változókban), `app/(weblap)` a weboldal; a 404-es oldal közös: `app/global-not-found.js`.
- **Címek:** a `www.tavern.hu` főoldala a weboldal (`/`, `/hirek`, `/galeria`, jogi oldalak), a nyilvános naptár a `/naptar`; a weboldal szerkesztője `/weblapteszt/admin` és `/weblapteszt/elonezet`. A `tavern.hu` a `www`-re irányít; a DNS a Vercelnél (MX `mail.dtank.hu`, SPF, Google-ellenőrző TXT). A régi `taverncalendar.vercel.app` minden oldala a www.tavern.hu ugyanazon útjára költözik (`oldHostRedirect` a `proxy.js`-ben); a felhasználó később törölni akarja ezt a domaint. Az admin csak a titkos `ADMIN_PATH` címen nyílik (az értéke csak a Vercelen van).
- **Kódszerkezet (2026-12-01 óta):** az admin műveletek (`POST /api/actions`) témánként a `app/api/actions/handlers/` mappában (events, registrations, users, bookings, system), a közös segédfüggvények a `app/api/actions/common.js`-ben, a route csak eloszt. Az `app/components.jsx` csak továbbad: a naptár és az admin közös elemei a `components/calendar/` mappában; **onnan közvetlenül importálj** (`@/components/calendar/<modul>`), mert a továbbadó fájl az összes modult a csomagba húzza (lassabb oldal). Az `app/useCalendar.js` hook műveletei a `lib/calendar/*Actions.js` saját hookokban (a hook végén hívja őket, név szerinti ctx-szel). Új műveletet a megfelelő témafájlba tegyél.
- A boltok neve mindenhol: **Tavern Debrecen, JátékCéh, Tavern Miskolc** (`STORE_NAMES` a `lib/permissions.js`-ben, a weboldalon `STORE_LABELS`).
- A régi `tavern-web` repó (külön mappa) már nem szinkronban van ezzel a másolattal.

## Szabályok
- **Élesítés csak kérésre (2026-11-27, a felhasználó kérése):** ha a felhasználó nem mondja kifejezetten, hogy menjen élesbe („mehet élesbe”, „prodba”), minden változás először csak a tesztkörnyezetbe megy: commit és push a `weblap-szerkesztes` ágra (ez a Vercelen nem települ), a felhasználó a helyi tesztkörnyezetben nézi meg. A `master` ágra (élő oldal, www.tavern.hu) csak a felhasználó szavára kerül (fast-forward a `weblap-szerkesztes`-ről).
- **Az Újdonságok közé (`lib/changelog.js`) csak az kerül, ami minden szervezőt érint** (2026-12-01, a felhasználó kérése): ami csak egy jog birtokosait (pl. asztalfoglalás, beérkezett levelek, felhasználókezelés), a tulajdonost vagy a weboldalt érinti, arról nincs bejegyzés.
- Játékképek: `public/jatekok/*.png` (arányosan kicsinyített helyi másolatok, max. 320×320); a naptár, a jelentkezési oldal és a weboldal is ezeket használja (`lib/gameConfig.js`).
- A boltok legkésőbb 21:00-kor zárnak, az események addig tartanak (a felhasználó szerint, 2026-11-29): éjfélen átnyúló esemény nincs, a heti program „csak a mai naptól” szűrése így helyes.
- Nyitvatartás: `lib/storeHours.js` (a naptár időpont-ellenőrzése) és a weboldal Boltok füle külön van, változáskor mindkettőt át kell írni. A rendkívüli zárva napokat az admin Nyitvatartás oldala adja (`store_closures`, `lib/storeClosures.js`; `admin.md`).
- Tesztelés: a tesztszerveren a weboldal a helyi naptárt használja (`CALENDAR_URL=http://localhost:3179` a `tests/e2e/server.mjs`-ben), nem az élest. `npm test` (unit: `node --test` a `*.test.mjs` fájlokra; e2e: `tests/e2e/run.mjs` – memóriabeli MongoDB + `next dev` a 3179-es porton + headless Chrome, `CHROME_PATH`-szal felülírható; egy fájl: `npm run test:e2e -- naptar-havi`). Közben ne fusson másik `next dev` ebben a mappában. iPhone méret 402×874. A haladás egy sávval: `npm run test:folyamat` (a felhasználó kérése, 2026-12-04: hosszabb futásnál nyisd meg neki külön Terminál-ablakban). Új funkcióhoz új e2e fájl a `tests/e2e/` mappába, és a `run.mjs` ROUNDS listájába.
- A felhasználók (tulajdonosok, szervezők) nem értenek a technikához: a felület és a levelek szövegei legyenek egyszerűek, magyarul.
- **A személyes levelek aláírása mindenhol** (`lib/mailSignature.js`): „Üdv:” / a küldő neve (teljes név, ha van) / „Tavern”. Az automatikus visszaigazolások nincsenek személlyel aláírva.
- Titok (jelszó, kulcs, az `ADMIN_PATH` értéke, adatbázis-cím) nem kerülhet a repóba, a jegyzetekbe és a memóriába.
- Kétlépcsős belépés (TOTP) nem kell (a felhasználó döntése, 2026-11-26); kérés nélkül ne építsd újra és ne ajánld (`biztonsag.md`).
- Képes tesztbeszámolót (`tests/e2e/gallery.mjs`) csak kérésre készíts (sok tokenbe kerül).

## Nyitott teendők
- **Csak a tesztágon vár, a felhasználó szavára mehet élesbe (2026-12-04):** Pokémon prerelease, alkalmazás (PWA), látogatói értesítések, előrendelés-lemondás és előrendelők ablaka. Előtte a teljes `npm test`, és a felhasználó nézze át az adatkezelési tájékoztatót (4.13., 5. pont). Egyetlen funkció külön élesítése: ideiglenes munkamappa (`git worktree`) az `origin/master`-ről, cherry-pick, ott tesztelni, push a `master`-re, majd `git merge -s ours origin/master` a tesztágba (így ment ki a galéria, a levélmelléklet, a várólista-hely és az admin gyorsgombjai; `allapot.md`).
- **Játékosfiók (2026-12-06, csak a tesztágon):** a felhasználó állítja be a Google- és a Discord-alkalmazást (`jatekosfiok.md` › „Beállítás”). Élesítés előtt új pont kell az adatkezelési tájékoztatóba, a tulajdonosok nézzék át. A Fiókom oldal új elrendezése, a Lighthouse- és a biztonsági audit kész (`jatekosfiok.md` › „Audit”). A `POST /api/fiok` korlátja kész (2026-12-08). Javasolt még: kisebb játéklogók. **Tesztek (2026-12-08 éjjel):** az `admin-jatekosfiokok`, `jatekosfiok`, `weblap-fooldal`, `naptar-havi/-oldalak/-esemeny/-booster`, `esemeny-kep`, `admin-gyorsgombok`, `admin-jatekosok`, `alkalmazas`, `gombok-admin`, `gombok-admin2` rendben; unit 187/188 (a mailAttachments CRLF, ismert). **Teljes `npm test` (2026-12-08 délután):** unit 188/188 (a CRLF-hiba javítva: `.gitattributes`), e2e mind rendben, miután javítva: a főoldal ablakának dupla Esc-je kétszer lépett vissza (`weboldal.md`), a `gombok` saját 20 perces kerete és külön köre, a naptár a főoldal CSS-ét is letöltötte (`cssChunking: "graph"`; `uzemeltetes.md`). **Második teljes futás (2026-12-08 este, az új `esemeny-leiras`, `stilus-felvetel`, `stilus` tesztekkel):** minden rendben, csak a `gombok-admin` lépte túl a 10 percet a `gombok` után; azóta mindhárom `gombok*` saját körben, 20 perces kerettel. **Harmadik teljes futás (2026-12-08 éjjel, a felhívás és a fókusz javítása után):** minden rendben, csak a `stilus` jelzett hamisan (éjfél utáni dátumváltás); javítva (`uzemeltetes.md`).
- **Folytatni (2026-12-09):** az admin feltűnőbb foglalás- és levélfelhívása kész a tesztágon (`admin.md`), az `admin-felhivas`, `alkalmazas`, `alkalmazas-offline` és a kapcsolódó tesztek rendben. A `fokusz` teszt hamis jelzése (a képkészítés átméretezte a lapot) és az általa talált valódi hiba (az admin fejléce eltakarta a fókuszált elemet) javítva, a teszt 280 vezérlővel rendben (`uzemeltetes.md`). A látványterv többi része (napi összegzés, három szám, mai események, hét a boltokban, várólista, ma dolgozik, felső kereső és boltválasztó, csoportosított oldalsáv) 2026-12-09-én elkészült a tesztágon (`admin.md`, teszt: `admin-kezdooldal`).
- Az alkalmazás Facebook-posztja kész; csak az élesítése után mehet ki, előtte friss adatokkal újra: `node scripts/app-poszt/keszit.mjs` (`nyilvanos-naptar.md`). A QR-kód nem kell rá (a felhasználó döntése). Az egyszerűbb, hatképes poszt (app + játékosfiók) is kész: `node scripts/jatekos-app-poszt/keszit.mjs`, szintén csak a két funkció élesítése után.
- A régi pokemon-debrecen.vercel.app prerelease oldal átirányítása a www.tavern.hu/pokemon/prerelease-debrecen címre, élesítés után (a felhasználó teszi; `nyilvanos-naptar.md` › „Pokémon prerelease oldalak”).
- **Levelezés (élesben 2026-12-05 óta: info@ és organized.play@tavern.hu, DTank):** a régi Gmail 2026-12-06-án kikerült a kódból (élesben is; `levelezes-ertesitesek.md` › „Élesben”). A felhasználóra vár: a Vercelben az `SMTP_USER` / `SMTP_PASS` törlése (a CLI emberi jóváhagyást kér) és a Gmail-fiók törlése. Nyitott: DKIM (a DTanknál nincs bekapcsolva; csak ha a levelek spambe kerülnek), az „Írj nekünk” visszaigazoló levele a feladónak (felajánlva, a felhasználó még nem döntött), egy hibás postafiók ne lassítsa a többit (fiókonkénti szünet, javasolt).
- A `taverncalendar.vercel.app` domain törlése (a felhasználó szavára).
- Search Console: az oldaltérkép beküldése (a felhasználó teszi), később a keresési adatok átnézése.
- Ajánlott, még nem kérte: nevezési díj mező az eseményekhez (a Google `offers.price`-hoz), emlékeztető a jelentkezőknek a verseny előtti napon (a levelezésváltás után), a napi telítettség modul bekapcsolása (előtte kipróbálni), a JátékCéh Facebook-oldalához jogosultság.
- A Facebook-hozzáférés (Meta token) 2027-02-26-án lejár: a napi hibaösszesítő január elejétől szól; csere után a Vercelen a `META_ACCESS_EXPIRES`-t át kell írni.

## Látványterv
- Design vászon: https://claude.ai/artifact/9hsmk9SxJqsNa3B5pJERRh (nyilvános naptár, esemény/jelentkezés, admin, napi telítettség).

## Vektoros index
- Fájlok tömeges olvasása vagy kereső ügynök indítása előtt, és korábbi döntések felidézéséhez először ezt futtasd: `node --disable-warning=ExperimentalWarning .claude/hooks/vectordb.mjs search "kérdés" [db]`. A találat csak kiindulópont: a kódot a jelzett soroknál ellenőrizd, mert az index az előző session végén készült.
- Minden session végén magától újraépül (SessionEnd hook). Helye a repón kívül van: `~/.claude/projects/<projekt>/vectordb/`. A hibákat a `build.log` mutatja.
- A `docs/jegyzet/` jegyzetekben is érdemes keresni (`grep`), ha nem tudod, hol van egy korábbi döntés.
