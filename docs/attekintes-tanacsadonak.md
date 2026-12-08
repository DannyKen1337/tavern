# Tavern naptár és weboldal – műszaki áttekintés

Állapot: a `weblap-szerkesztes` ág, 2026-12-08. Az élő oldal (`master`, www.tavern.hu) 62 committal le van maradva ettől az ágtól. Titkot és környezeti változó értékét ez a leírás nem tartalmaz, csak a változók nevét.

## 1. Tech stack

| Terület | Megoldás |
|---|---|
| Keretrendszer | Next.js 16.4 (App Router; a middleware itt `proxy.js`), React 19.2 |
| Nyelv | JavaScript (JSX). Van `tsconfig.json` (`allowJs`, `checkJs` nélkül), csak a layout `.tsx`. |
| Adatbázis | MongoDB Atlas M0 (megosztott), hivatalos `mongodb` driver 7.5, **ODM és séma-validáció nincs**. Az ellenőrzés a route handlerekben és a `lib/` függvényekben történik. |
| Hosting | Vercel Pro, egy régió (fra1). Cron: `vercel.json` (napi mentés, heti takarítás, napi RGN-szinkron, 2 percenként postafiók, napi hibaösszesítő). Költségkorlát: 1 USD túllépésnél leáll. |
| Felület | A naptárban és az adminban Tailwind 4 és antd 6, a weboldalon CSS Modules és GSAP. PWA: Serwist (service worker). |
| Hitelesítés | `jose` (HS256 JWT sütiben), `bcryptjs` (szervezői jelszó). Játékosoknál saját OAuth 2.0 / OIDC kód (Google, Discord), külső auth-szolgáltató nélkül. |
| Levelezés | `nodemailer` (SMTP), opcionálisan Resend; `imapflow` és `mailparser` a beérkező levelekhez; `web-push` a push értesítésekhez. |
| Fájlok | Vercel Blob (képek, mellékletek, napi mentés), `sharp` (képméretezés), `pdfjs-dist` (PDF-előnézet). |
| Fizetés | Stripe Payment Link termékenként (`stripeUrl` mező). API-integráció és webhook nincs. |
| Teszt | Unit: `node --test` (45 fájl, néhány memóriabeli MongoDB-vel). E2E: saját futtató (`tests/e2e/run.mjs`) `mongodb-memory-server-core`, `next dev` és `puppeteer-core` (headless Chrome) eszközökkel, 91 fájl. Lint: ESLint 9 (`eslint-config-next`). |

## 2. Könyvtárszerkezet

```
app/
  (naptar)/            nyilvános naptár, esemény- és jelentkezési oldal, előrendelés, asztalfoglalás, ligák,
                       Pokémon prerelease, játékosfiók (/fiok), admin (/admin, rejtett címen); saját root layout
  (weblap)/            tavern.hu weboldal (főoldal, hírek, galéria, jogi oldalak, szerkesztő: /weblapteszt/*)
  api/                 ~45 route handler, főbb csoportok:
    actions/           admin műveletek egy végponton; handlers/{events,registrations,users,bookings,system}.js
    admin-*/           admin adatok (felhasználók, ligák, előrendelés, statisztika, rendszer, mentés, körlevél)
    auth/              szervezői belépés, kilépés, munkamenet
    fiok/              játékosfiók: belepes/[szolgaltato], vissza/[szolgaltato], fiók-API, leiratkozás
    cron/              időzített feladatok (CRON_SECRET)
    public-data, live, export   nyilvános adatok, változásjelző, ICS-export
  global-not-found.js, sitemap.js, robots.js, sw.js
components/            React komponensek (Admin*, Public*, Player*, Preorder*, ...); components/calendar/ közös elemek
lib/                   üzleti logika és infrastruktúra:
  mongodb.js           kapcsolat és indexek létrehozása futáskor
  auth.js              szervezői munkamenet; permissions.js, userAccess.js: jogok, csoportok
  playerOAuth.js, playerAccount.js, playerIndexes.js   játékosfiók
  csp.js, requestGuard.js, adminGate.js, rateLimit.js, cronAuth.js   biztonság
  mailer.js, mailbox*.js, push.js, broadcast.js        értesítések
  calendar/*Actions.js kliensoldali admin műveletek (az app/useCalendar.js hook részei)
weblap/                a weboldal komponensei és segédfüggvényei (külön stílusrendszer)
proxy.js               minden kérés előtt: régi domain átirányítása, tesztkörnyezet kapuja, rejtett admin, CSRF, CSP nonce
tests/e2e/             e2e forgatókönyvek; lib/*.test.mjs unit tesztek
scripts/               tesztkörnyezet-indítók (Windows/Mac), mentés-visszatöltés, képgenerálás
docs/jegyzet/          témánkénti fejlesztői jegyzetek (lásd 5. pont)
vercel.json            régió, cron, a nem-master ágak deployjának kikapcsolása
```

## 3. Adatmodell (MongoDB, egy adatbázis)

Az indexeket a `getTavernDb()` hozza létre első használatkor, többnyire a háttérben (`lib/mongodb.js`, `lib/playerIndexes.js`). Migrációs eszköz nincs. U = egyedi, P = részleges (csak string értékre), TTL = lejáró.

| Kollekció | Főbb mezők | Indexek |
|---|---|---|
| `tournaments` (események) | `id` (string) és `_id`, `name`, `category` (játék), `store`, `date` (helyi idő stringként), `max_players`, `current_players`, `queue_count`, `is_open`, `eventType`, `hosts`, `seriesId`, `rgn.*` (külső RGN-szinkron), `isExternalEvent` | csak `_id` |
| `registrations` (jelentkezés és várólista) | `tournamentId`, `name`, `username`, `email`, `status` (pl. várólista), `cancelToken`, `attended`, `attendanceAt`, `accountId` | `tournamentId+email` (U,P), `accountId` |
| `attendance_history` | `registrationId`, `tournamentId`, `email`, `attended`, `category`, `store`, `recordedBy` | `registrationId` (U), `email` |
| `external_registrations`, `external_registration_events` | RGN-ből szinkronizált jelentkezők és előzményeik | `tournamentId+rgnId`, `tournamentId+at` |
| `users` (szervezők) | `username`, `email`, `fullName`, `password` (bcrypt), `role`, `allowedCategories`, `allowedStores`, `features`, `accessMode`, `groupIds`, `sessionVersion`, `mustChangePassword`, `tempPasswordExpires` | csak `_id` |
| `user_groups` | `name`, `allowedCategories`, `allowedStores`, `features` | – |
| `player_accounts` (játékosfiók) | `email`, `name`, `nick`, `google.{id,email,name}`, `discord.{id,username,nick,email}`, `prefs.{stores,games,topics,email,push}`, `emailConsentAt`, `mailToken`, `sessionVersion` | `google.id`, `discord.id`, `email`, `mailToken` (mind U,P) |
| `players` (játékos bázis, rendezvényekből gyűjtve) | `name`, `username`, `email`, `category`, `aliases`, `events`, `lastSeen` | `category+lastSeen` |
| `leagues`, `league_players`, `league_sessions`, `league_seasons` | liga szabályai (`rules.*`), `slug`, `published.rows`; játékosok pontjai (`points`, `riotId`, `bandaiId`, `popId`) | `leagues.slug` (U,P), `leagueId` indexek |
| `preorder_products`, `preorders` | termék: `price`, `stock`, `perPersonLimit`, `stores`, `isOpen`, `stripeUrl`, `arrivalNotice`; rendelés: `productId`, `email`, `phone`, `quantity`, `paidAt`, `handedOverAt`, `accountId` | `preorders.productId+email` (U), `accountId` |
| `table_bookings`, `store_bookings` | asztalfoglalási kérés (`store`, `date`, `from`, `to`, `status`, `decidedBy`); a napi telítettség | – |
| `message_threads`, `inbox_mails`, `sent_mails` | levélszálak (válasz-token), beérkezett levelek, elküldött levelek naplója | `token` (U), `createdById+lastAt`; `inbox_mails.date`; `sent_mails` TTL |
| `push_subscriptions`, `public_push` | szervezői, illetve látogatói push-feliratkozások | – |
| `audit_logs` | `adminName`, `action`, `details`, `date` | `date` |
| `system_errors`, `system_runs` | hibanapló (TTL), cron-futások | TTL, `job+at` |
| `rate_limits`, `blacklist`, `settings` | korlátozás (TTL, 1 nap), tiltólista, kulcs–érték beállítások (változásszámláló, karbantartás, VAPID, IMAP-állapot, mentés) | `rate_limits.at` TTL |
| `website_content`, `website_posts`, `website_post_flags` (és `_live` párjaik) | a weboldal szerkeszthető tartalma, Facebook-posztok | `website_posts.published+date` |

## 4. Hitelesítés és jogosultság

**Két teljesen külön fiókrendszer van.**

*Szervezők (admin felület)*
- Belépés felhasználónévvel és jelszóval (`/api/auth`): bcrypt, IP alapú és fiókonkénti korlátozással (`rate_limits`), ideiglenes jelszó kötelező cserével.
- Munkamenet: `tavern_session` süti (HS256 JWT, 14 nap, httpOnly). Tartalma `id` és `sv` (session version).
- Minden kérés a `getCurrentUser()`-en át az adatbázisból olvassa a szerepet és a jogokat. Ha a `sessionVersion` nem egyezik, a régi süti érvénytelen (jelszócsere, „kilépés mindenhol”).
- Szerepkörök (`users.role`):
  - `owner`: mindent lát és kezel; tulajdonosi szerepet az API-n át nem lehet adni.
  - `admin`: szervező.
  - `customer`: alapszerep jóváhagyás előtt, admin hozzáférés nélkül; az első fiók `owner` lesz.
- Finomhangolás:
  - `allowedCategories` (játékok), `allowedStores` (boltok);
  - `features` (preorders, leagues, users, tableBookings, prerelease, broadcast, website, personalBasic, personalData, mailbox);
  - csoportok (`user_groups`, `accessMode: 'groups'`).
- Ellenőrzés a szerveren: `verifyAdmin()` / `verifyOwner()` minden admin route elején. Az `/api/actions` csak 3 nyilvános műveletet enged belépés nélkül, a handlerek műveletenként nézik a játék- és boltjogot.
- Rejtett admin (`lib/adminGate.js`): az `/admin`, a weboldal szerkesztője és a belépő API csak a titkos `ADMIN_PATH` címen kapott kapu-süti mellett érhető el, különben 404.

*Játékosok (nyilvános oldalak)*
- Csak Google- vagy Discord-belépés, jelszó nélkül.
- OAuth 2.0 authorization code: PKCE (S256), `state`, Google-nél `nonce` és az id_token mezőinek ellenőrzése. Az állapot aláírt, 10 perces `tavern_oauth` sütiben van (path `/api/fiok`).
- A visszatérési cím élesben az `APP_URL`-hez rögzített, a `vissza` paraméter csak saját relatív út lehet.
- Munkamenet: `tavern_jatekos` süti (HS256 JWT, 90 nap, saját kulcs és audience, `sessionVersion`).
- Szerepköre nincs, admin felületet semmilyen hibából nem érhet el.
- Fiók-összekötés csak a belépett fiók oldaláról. Külön belépés foglalt e-mail-címmel nem köt össze, hanem üzenetet ad.
- E-mail nélküli (Discord) fiók megengedett.

*Közös védelem (`proxy.js` és `lib/`)*
- CSRF: más origin-ről érkező írási kérés az `/api/*`-on 403.
- CSP kérésenkénti nonce-szal és `strict-dynamic`-kal. A `/admin` és a `/fiok` oldalakon `X-Frame-Options: DENY`. HSTS.
- A cron végpontok `CRON_SECRET`-tel, a Resend webhook Svix-aláírással védettek.
- Tesztkörnyezet (`TEST_ENV`): külön adatbázis, és belépés nélkül minden oldal a teszt-belépőre irányít.

## 5. Funkciók állapota

**Élesben (master):**
- weboldal (főoldal, hírek, galéria Blobon, „Írj nekünk”, jogi oldalak, szerkesztő);
- nyilvános naptár (havi, heti, lista), eseményoldal, jelentkezés és várólista, ICS;
- admin felület (események, check-in, felhasználók és csoportok, statisztika, rendszer, mentés);
- ligák (TDF, One Piece CSV, Riftbound pontok);
- előrendelés (Stripe link, „Megérkezett” értesítő), asztalfoglalás;
- levelezés két saját postafiókkal (info@, organized.play@), mellékletek, válasz, körlevél, szervezői push;
- napi mentés és hibaösszesítő, leállásfigyelő.

**Csak a tesztágon, élesítésre vár** (a tulajdonos szavára, előtte teljes `npm test`, és az adatkezelési tájékoztató átnézése):
- Pokémon prerelease oldalak;
- telefonos alkalmazás (PWA);
- látogatói értesítések;
- előrendelés-lemondás és az előrendelők ablaka;
- **játékosfiók**: Google/Discord belépés, Fiókom oldal, érdeklődés és értesítések. Biztonsági és Lighthouse-audit kész (2026-12-06/08), az OAuth-alkalmazások a tesztkörnyezethez beállítva. Élesítés előtt kell: a négy OAuth változó a Vercelbe, a Google consent screen „In production” állapotba, és új pont az adatkezelési tájékoztatóba.

**Nyitott teendők a jegyzetekből** (`CLAUDE.md`, `docs/jegyzet/*.md`):
- élesítés után: az alkalmazás Facebook-posztja, a régi prerelease domain átirányítása;
- eseményoldal telefonon: hosszú link kilóg a leírásból;
- levelezés: régi SMTP változók törlése a Vercelből, DKIM csak szükség esetén, hibás postafiók ne lassítsa a többit;
- javasolt: korlát a `POST /api/fiok`-ra, kisebb játéklogók, nevezési díj mező (Google `offers.price`), emlékeztető levél a verseny előtt, napi telítettség modul bekapcsolása;
- a Meta (Facebook) token 2027-02-26-án lejár;
- a régi `taverncalendar.vercel.app` domain törlése; Search Console oldaltérkép.

## 6. Megfigyelések a tanácsadónak

1. **Séma és indexek kódban, migráció nélkül.** Az indexek futáskor, többnyire a háttérben jönnek létre (kivétel a játékosfiók, ott a belépés megvárja őket). Nincs séma-validáció és nincs ODM.
2. **Hiányzó indexek:**
   - a `tournaments` (a fő lekérdezések dátum, bolt és játék szerint mennek) csak `_id`-t indexel;
   - a `users.username` / `users.email` egyedisége csak az alkalmazáskódban van biztosítva.
3. **Kettős azonosító az eseményeken:** `id` (string, régi) és `_id`. A lekérdezések `$or`-ral keresnek mindkettőre.
4. **Három „személy” jellegű kollekció közös kulcs nélkül:** `player_accounts`, `players` (játékos bázis), `league_players`. Az összekapcsolás e-mail-cím vagy név alapján történik.
5. **Régi kollekciók** a tesztadatbázisban, amelyekre a kód már nem hivatkozik: `orders`, `products`, `posts`, `logs`, `aktiv_naplo`, `transactions`, `tournament_registrations`.
6. **Dátumok helyi idő stringként** (`"2026-10-05T18:00"`, Europe/Budapest). Az ICS-export és a szűrés ezt kezeli.
7. **Atlas M0 korlátai:** kapcsolatszám, nincs beépített mentés (saját napi mentés megy a Blobra), megosztott erőforrás.
8. **Típusbiztonság:** az alkalmazáskód JS, a `tsc` gyakorlatilag nem ellenőrzi. A minőséget az ESLint, kb. 180 unit és 91 e2e forgatókönyv biztosítja.
9. **Két stílusrendszer** (naptár: Tailwind és antd; weboldal: CSS Modules). Az `app/components.jsx` csak továbbad, közvetlenül a modulokból kell importálni (csomagméret).
