# Játékosfiók (belépés Google- vagy Discord-fiókkal)

A projektjegyzet (CLAUDE.md) része: a döntések és a működés részletei ehhez a területhez. A kódot a jelzett fájlokban ellenőrizd.

## Mi ez (2026-12-06, a felhasználó kérése)
- A látogatók és a játékosok fiókot nyithatnak, **jelszó nélkül**: Google- vagy Discord-fiókkal lépnek be. A felhasználó így döntött, mert nem akart jelszavakkal és azok karbantartásával foglalkozni. Ez csak a tesztágon van, élesbe a felhasználó szavára mehet.
- Fiók nélkül minden ugyanúgy megy, mint eddig. Belépve a jelentkezési és az előrendelési űrlapot az oldal kitölti, és a `/fiok` oldalon egy helyen látszanak a jelentkezések és az előrendelések. Lemondani a meglévő tokenes oldalakon lehet: `/leiratkozas`, `/elorendeles/lemondas`.
- **Az első belépés után az oldal megkérdezi, mi érdekli a látogatót** (a felhasználó kérése). Megadhatja, melyik boltok és játékok érdeklik, miről szóljunk (versenyek, előrendelések, hírek), és hogyan: e-mailben vagy telefonos értesítéssel. Ezt a Fiókom oldalon bármikor átírhatja. Az e-mailes hozzájárulás soha nincs előre bejelölve.
- **A Fiókom oldal (2026-12-06, a felhasználó kérése: „nagyon lineáris, legyen kicsit telítettebb”):**
  - fejléc: monogram, a legfontosabb tudnivaló (átvehető előrendelés, különben a következő esemény) és egy számsor (esemény / várólista / előrendelés);
  - a következő esemény kártyája a játék színével és képével (`lib/gameConfig.js`);
  - asztali gépen két oszlop: balra a jelentkezések (dátumlappal) és az előrendelések (képpel, összeggel), jobbra az értesítések, az adatok, a belépési módok és a fiók;
  - az értesítések és az adatok röviden látszanak, a szerkesztés egy kattintásra nyílik, a korábbi események is összecsukva.
- A szövegek rövidek legyenek (a felhasználó szerint a belépési oldal első változata „cringe és fölöslegesen sok infó” volt).

## Működés
- A bejelentkezés saját OAuth-megvalósítás (`lib/playerOAuth.js`):
  - Google: OIDC, PKCE és nonce.
  - Discord: `identify email`.
  - Az állapot egy 10 perces, aláírt sütiben van (`tavern_oauth`).
  - Útvonalak: `app/api/fiok/belepes/[szolgaltato]` és `app/api/fiok/vissza/[szolgaltato]`.
  - A visszatérési címet a `safeReturnPath` ellenőrzi, így nem lehet vele külső oldalra irányítani.
- A munkamenet a `tavern_jatekos` süti (90 nap). Külön kulcsa és audience-e van, ezért az admin munkamenettel nem cserélhető fel. A „Kilépés minden eszközről” a `sessionVersion` emelésével működik.
- A fiókok a `player_accounts` gyűjteményben vannak (`lib/playerAccount.js`).
  - A fiókokat megerősített e-mail-cím alapján köti össze a rendszer. A Fiókom oldalon a másik belépési mód is hozzáköthető.
  - A jelentkezések és az előrendelések `accountId`-t kapnak.
  - Törléskor az `accountId` lekerül róluk, a fiókhoz kötött készülékek törlődnek.
  - A takarítás a 12 hónapja nem használt fiókokat törli (`lib/cleanup.js`).
- Érdeklődés: `lib/playerPrefs.js`. A körüzenetnek témája van (versenyek / előrendelések / hírek; a szervező választja, vagy a link alapján kerül rá).
  - A telefonos értesítés a fiókhoz kötött készülékeknek témára szűrve megy.
  - Az e-mail a feliratkozott fiókoknak megy (`lib/playerMail.js`). Minden levél alján ott a leiratkozó link: `/fiok/leiratkozas`, megerősítő gombbal.
- Teszt: `lib/playerOAuth.test.mjs`, `lib/playerPrefs.test.mjs`, e2e `jatekosfiok` (hamis OAuth-szerver a 25878-as porton, `OAUTH_TEST_BASE`; csak nem éles buildben működik).

## Beállítás
- **Kész a tesztkörnyezetben (2026-12-06):**
  - Google: OAuth-kliens „Tavern weboldal” a TavernDB Cloud-projektben (Google Auth Platform, External, In production; a belépési képernyőn a név „Tavern”, az adatkezelés és az ÁSZF linkje beírva).
  - Discord: alkalmazás „Tavern”.
  - Mindkettőben megvan a helyi és az éles visszahívási cím; a kódok a `%APPDATA%\TavernTeszt\env`-ben vannak.
  - A TavernDB projekt eddig csak a tavern.naptar@gmail.com fiókhoz tartozott: társtulajdonos lett a dannyken1337@gmail.com (a meghívót el kell fogadni). Enélkül a Gmail-fiók törlése a projektet és a Google-belépést is vinné.
  - Élesben (2026-12-11 este): a négy változó titkosként (Sensitive) a Vercel Production környezetében. A felhasználó egy Asztalra tett fájlba másolta őket, egy szkript írta be, az értékeket Claude nem látta; a fájl utána törlődött. Ha a Google-nél új client secret készült („Add secret”), a régi is él, a tesztkörnyezet nem változik; a Discordnál a Reset a régit érvényteleníti (akkor a teszt env-et is át kell írni).
- Google Cloud: OAuth-kliens (webalkalmazás). Discord Developer Portal: alkalmazás, OAuth2. Visszahívási címek:
  - `http://localhost:3100/api/fiok/vissza/google`
  - `http://localhost:3100/api/fiok/vissza/discord`
  - `https://www.tavern.hu/api/fiok/vissza/google`
  - `https://www.tavern.hu/api/fiok/vissza/discord`
- Környezeti változók: `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET`. Helyük a tesztkörnyezetben a `%APPDATA%\TavernTeszt\env`, élesben a Vercel. Az értékük nem kerülhet a repóba és a jegyzetekbe.
- Élesítés előtt: az adatkezelési tájékoztatóba új pont kell a játékosfiókról. Bele kell írni:
  - milyen adatot kapunk a Google-től és a Discordtól,
  - az e-mailes hozzájárulást,
  - a `tavern_jatekos` és a `tavern_oauth` sütit,
  - a 12 hónapos megőrzést.
  
  A tulajdonosoknak át kell nézniük.

## Audit (2026-12-06, a felhasználó kérése)
- **Lighthouse** (éles build helyben, `/fiok`, belépve és kilépve, mobil és asztal): teljesítmény 99–100, akadálymentesség 100, bevált gyakorlatok 100.
  - Egy hiba volt: a következő esemény kártyáján a halvány szöveg kontrasztja 4.24:1 volt. A javítás: `.next .rowSub` (`PlayerAccountPage.module.css`).
  - A SEO 63–66, mert az oldal szándékosan `noindex`. A bf-cache azért nem működik, mert az oldal szándékosan `no-store`. Ez a kettő marad így.
  - Választható javítás: a játéklogók kisebb változata (kb. 15 KiB megtakarítás).
- **Biztonsági próbák**, mind rendben:
  - másik oldalról küldött POST: 403;
  - nincs nyílt átirányítás;
  - hiányzó state esetén `hiba=lejart`;
  - a `javascript:` visszatérési cím nem kerül az oldalra;
  - a hamisított (`alg=none`) süti nem érvényes;
  - játékossütivel az admin 401-et ad;
  - hibás leiratkozási token: 404;
  - `no-store` a `/api/fiok`-on;
  - a `tavern_oauth` süti `HttpOnly`, `Secure`, `SameSite=lax`, és 10 percig él.
- **Kis kockázatok, maradhatnak:**
  - Discord-belépésnél a `prompt=none` miatt nincs kérdés. Ez csak a saját fiókot léptetheti be. Összekötéskor `consent` van (lásd lent).
  - A `POST /api/fiok` módosításai (SAVE, PREFS, UNLINK) 2026-12-08 óta fiókonként óránként legfeljebb 60-szor mennek át (utána 429, magyar üzenettel); a kijelentkezés és a fiók törlése mindig működik. E2E: `jatekosfiok` 10b.
  - Időzóna (2026-12-08): a Fiókom oldal az eseményidőt („2026-12-10T17:00”, magyar idő, időzóna nélkül) falióraként írja ki (`when()`), a valódi időbélyegeket Budapest szerint; korábban a Vercel UTC-s szerverén a verseny egy órával később látszott, amíg a böngésző ki nem javította (hydration-hiba). A `lib/playerData.js` „mai napja” (közelgő / lezajlott) is Budapest szerinti (korábban UTC: éjfél után 1–2 óráig a tegnapi verseny még közelgőnek látszott). E2E: `utc-szerver`.
  - A Google id_token aláírását nem ellenőrizzük. Ez az OIDC 3.1.3.7 szerint rendben van, mert közvetlenül a token végponttól jön TLS-en.
  - Az ellenőrzött e-mail cím alapján a fiókok automatikusan összekapcsolódnak.
- **npm audit:**
  - A `cross-spawn`-t (kritikus, csak Windowson; a `@vercel/blob` hozza be) az `npm audit fix` frissítette 7.1.2-re. Az éles függőségekben most 0 hiba van.
  - Két hiba maradt, a `basic-ftp` és az `extract-zip`. Mindkettőt csak a tesztekhez használt `puppeteer-core` hozza be, ezért nem kerül ki a szerverre.

## OAuth-ellenőrzés (2026-12-08, a felhasználó kérése)
- Supabase nincs a projektben. A belépés saját kód: `lib/playerOAuth.js`, `app/api/fiok/belepes|vissza/[szolgaltato]`, a süti a `lib/playerAccount.js`-ben. A `middleware.ts` helyett `proxy.js` van, ez a `/fiok`-ot nem irányítja, így átirányítási kör nem lehet.
- Javítva:
  - `safeReturnPath`: a visszatérési címet URL-ként értelmezi, és csak ugyanarra az oldalra engedi. Kiszűri a vezérlőkaraktereket, a nagybetűs `/API`-t és a `/x/../api` alakot is. A címet normalizált formában adja vissza.
  - PKCE (S256) most a Discordnál is van, nem csak a Google-nél.
  - Discord-összekötésnél `prompt=consent`: a játékos látja, melyik Discord-fiókot köti be (sima belépésnél marad a `none`).
  - Összekötés közben a visszatéréskor ellenőrzi, hogy még ugyanaz a játékos van-e belépve. Ha közben kilépett vagy fiókot váltott, `hiba=lejart` lesz az eredmény.
- Engedélyek: Google `openid email profile`, Discord `identify email`. Ez a legkevesebb, ami a névhez és az ellenőrzött e-mail-címhez kell.
- Tesztek: `lib/playerOAuth.test.mjs` (új nyílt átirányítási esetek, Discord PKCE, prompt) és `tests/e2e/jatekosfiok.mjs`. A hamis szolgáltató a Discordnál is ellenőrzi a PKCE-t.

## Fiókok és összekapcsolás az adatbázisban (2026-12-08, a felhasználó kérése)
- Indexek a `player_accounts`-on (`lib/mongodb.js`): egyedi, részleges index a `google.id`, a `discord.id` és az `email` mezőn. Új: a `mailToken` (leiratkozó link) is egyedi indexet kapott, mert eszerint keres a leiratkozás.
- Összekapcsolás: 2026-12-08 óta nincs automatikus összekötés e-mail-cím alapján (lásd lent, „Összekötés csak a Fiókom oldalról”).
- Javítva:
  - Ha egyszerre érkezett az első Google- és Discord-belépés, két fiók keletkezhetett. Most az ütközés után a meglévő fiókhoz köti.
  - Összekötéskor egy már bekötött szolgáltatót (pl. egy másik Discord-fiókot) csendben felülírt. Most `kotve` hibát ad, és előbb le kell választani. A mentés feltételes: csak akkor ír, ha ott még nincs ilyen szolgáltató, vagy ugyanaz van.
  - `cleanProfile` (`lib/playerOAuth.js`): a szolgáltatótól kapott adatokat a mentés előtt megtisztítja.
    - Vezérlő- és irányjelző karakterek ki.
    - Név legfeljebb 120, becenév és felhasználónév legfeljebb 32 karakter.
    - Az e-mail-cím formáját ellenőrzi, rossz formánál `null`.
    - Az azonosító csak betű, szám, `_` vagy `-` lehet.
    - Más mezőt (pl. `role`) nem visz tovább.
- Szerepkör: a játékosfióknak nincs szerepköre. A szervezői fiókok (`users`) külön gyűjteményben, külön sütivel és kulccsal vannak. A jogot a `verifyAdmin` / `verifyOwner` minden kérésnél az adatbázisból olvassa. Tulajdonosi szerepet az API-n át nem lehet adni. A `POST /api/fiok` csak a megnevezett mezőket írja (`nick`, `name`, a `cleanPrefs`-en átszűrt `prefs`), így nincs mass assignment.
- Profilkép: nem tároljuk (adattakarékosság). A név és a becenév belépéskor csak akkor töltődik ki, ha üres, a játékos saját beállítását nem írja felül. A szolgáltatói adatok (`google.*`, `discord.*`) minden belépéskor frissülnek.
- Teszt: `lib/playerAccount.test.mjs` (memóriabeli MongoDB).

## Felület és éles beállítás (2026-12-08, a felhasználó kérése)
- Dupla kattintás ellen: a belépés és az összekötés gombja (`useOAuthStart`, `components/PlayerLogin.jsx`) az első kattintás után minden gombot letilt (`aria-disabled`), és „Átirányítás…” felirat jelenik meg. Ha a játékos visszalép a böngészővel (bfcache, `pageshow`), a gombok újra használhatók. A Leválasztás gomb is tiltva van, amíg fut.
- Megszakított belépés: a szolgáltató `error=…` válasza (pl. `access_denied`) a `/fiok?hiba=megszakitva` oldalra visz érthető üzenettel, az OAuth-süti törlődik.
- Kilépés a sávból: `logoutPlayer` sikert vagy hibát jelez vissza. Hiba esetén nem tölti újra az oldalt, hanem azt írja ki: „Nem sikerült kilépni”.
- A visszatérési cím alapja élesben az `APP_URL` (`oauthOrigin`, `lib/playerOAuth.js`; a Vercelen be van állítva). Ha a belépés más címen indul (pl. egy `*.vercel.app` címen), előbb átirányít az `APP_URL`-re, mert a süti címhez kötött. Nem éles buildben a kérés saját címe számít (`localhost:3100`). Preview deploy nincs (a tesztág nem települ), és a Google meg a Discord nem fogad el helyettesítő karakteres visszatérési címet.
- `npx tsc --noEmit`: hibátlan. A projekt JS, `checkJs` nincs, ezért az ESLint is lefutott a módosított fájlokon: 0 hiba.
- Teszt: `tests/e2e/jatekosfiok.mjs` (dupla kattintás, `access_denied`), `lib/playerOAuth.test.mjs` (`oauthOrigin`).

## Összekötés csak a Fiókom oldalról (2026-12-08, a felhasználó döntése)
- A felhasználó döntése: ha valaki külön belépéssel (nem a Fiókom oldalról) olyan e-mail-címmel jön, amely már egy másik fiókhoz tartozik, a kód nem köti össze a kettőt.
  - Nem lép be, és nem jön létre második fiók.
  - A `/fiok?hiba=letezik_google|letezik_discord` oldalon ez áll: „Ezzel az e-mail-címmel már van Tavern-fiókod. Lépj be Google-lel / Discorddal, utána a Fiókom oldalon kösd össze …”.
  - Ha a meglévő fiókhoz egy másik, azonos típusú fiók van kötve: `letezik_mas`.
  - Ez egyszerre érkező kéréseknél is így van, mert az e-mail egyedi indexe miatt csak az egyik kérés hozhat létre fiókot.
- A felhasználó döntése: ha a Discord nem ad megerősített e-mail-címet, a játékos e-mail nélkül beléphet.
  - A Fiókom oldalon sárga sáv jelenik meg (`data-fiok-nincs-email`): e-mailes értesítéshez erősítse meg a címét a Discordban, és lépjen be újra, vagy kössön be Google-fiókot.
  - A következő belépéskor az e-mail-cím pótlódik, ha közben megerősítette, és nincs másik fiókon.
- Indexek: `lib/playerIndexes.js` (`ensurePlayerIndexes`). A `getTavernDb` a háttérben indítja. A `loginWithProfile` meg is várja az első fióklétrehozás előtt, így egyedi index nélkül nem jöhet létre fiók. Ha nem sikerül létrehozni, a hibaösszesítőbe kerül.
  - A tesztadatbázisban megvan a `google.id`, a `discord.id` és az `email` egyedi index, ismétlődés nincs.
- Jogosultság: az összes `app/api` útvonalat átnéztem.
  - Az admin útvonalak `verifyAdmin` / `verifyOwner` / jogellenőrzéssel indulnak.
  - Az `/api/actions` csak három nyilvános műveletet enged belépés nélkül.
  - A cron útvonalak titokkal védettek, a webhook aláírással.
  - Ami ellenőrzés nélkül fut, az szándékosan nyilvános: naptárexport, a saját munkamenet, frissítésjelző, jelentkezés, CSP-jelentés.
- Teszt: `lib/playerAccount.test.mjs` (9 eset), `tests/e2e/jatekosfiok.mjs` (38 ellenőrzés).
- Az adatkezelési tájékoztató új pontjába ez is kerüljön bele: az e-mail-cím csak a fiók azonosítására szolgál, és nem köt össze fiókokat.

## Admin: Játékosfiókok nézet (2026-12-08, a felhasználó kérése)
- Hol érhető el: `/admin/jatekosfiokok` (`components/PlayerAccountsAdmin.jsx`), API: `/api/admin-player-accounts`. A logika a `lib/playerAccountsAdmin.js`-ben, a kliensoldali szűrő a `lib/playerAccountFilter.js`-ben van (a kliens ne húzza be a `mongodb` csomagot).
- Különválik a szervezők „Felhasználók” listájától: csak a `player_accounts` fiókokat mutatja.
- Jogosultság:
  - Csak a „Személyes adatok: 2. szint” (`personalData`) joggal érhető el, ezt csak a tulajdonos osztja ki. A tulajdonos mindig látja.
  - A szerver minden kérésnél a `verifyAdmin()` segítségével az adatbázisból olvassa a jogot.
  - Kijelentkeztetni minden eszközről (`sessionVersion` növelése) a 2. szinttel lehet. Fiókot törölni csak a tulajdonos tud.
  - Mindkét művelet megerősítő ablakot kér, és bekerül a naplóba: `audit_logs`, `JÁTÉKOSFIÓK`, becenév és rövid azonosító, e-mail-cím nélkül.
- A válasz egy engedélyezett mezőlistából épül (`accountRow`). Nincs benne a `mailToken`, a `sessionVersion`, a Google- és Discord-azonosító, és a részletekben a lemondó linkek (tokenek) sem.
- A jelentkezések és előrendelések darabszáma `accountId` és ellenőrzött e-mail-cím alapján számolódik, kettős számolás nélkül. A részletnézet a Fiókom oldal adatbetöltőjét (`loadOwnData`) használja.
- Felület:
  - Keresés névre, becenévre, e-mail-címre és Discord-névre.
  - Szűrő: Mind / Google / Discord / Nincs e-mail.
  - Az e-mail nélküli fiókoknál narancs jelvény: „Nincs megerősített e-mail”.
  - A részletek oldalsó panelen nyílnak (Drawer): adatok, belépési módok, értesítések (boltok, játékok, témák), jelentkezések, előrendelések.
  - Gépen táblázat, telefonon kártyák.
- Navigáció: gyors gomb (telefonon „Játékosfiók”), oldalsáv, Továbbiak › Események. Újdonságok-bejegyzés nem kell, mert csak a 2. szint birtokosait érinti.
- Teszt: `lib/playerAccountsAdmin.test.mjs`, `tests/e2e/admin-jatekosfiokok.mjs` (a `run.mjs` első körében).
- **A tulajdonos szerkesztheti a játékos adatait (2026-12-08, a felhasználó kérése):**
  - Mi írható: becenév, teljes név, e-mail-cím (a részletek panel „Szerkesztés” gombja, csak a tulajdonosnál: `canEdit`).
  - A „Mentés” után jelszót kér. Csak helyes tulajdonosi jelszóval megy át minden változtatás, egyetlen `updateOne`-nal; hibás jelszónál semmi nem változik.
  - Korlát: 10 próbálkozás 15 percenként. Napló: `Adatok módosítva: <címke> – <mezők>`.
  - E-mail-cserénél az e-mailes értesítés kikapcsol, a `mailToken` és az `emailConsentAt` törlődik (a hozzájárulás a régi címre szólt). Másik fiók címe nem adható meg (409).
  - A jelszóablak `zIndex` 1100: a részletek panele (Drawer) fölött kell nyílnia, különben a panel takarója elkapja a kattintást (a felhasználó jelezte, javítva).
  - Az üres játéklista azt jelenti: minden játék („Mindegyik (az újak is)”).

## A Fiókom oldal elrendezése (2026-12-08, a felhasználó kérése: „gépen nagyon lineáris”)
- A taste skill app-szabályai szerint készült (true-black-flat stílus, Tavern-színekkel). A UI UX Pro Max skill nincs telepítve, ezért az nem futott.
- **Nézetek** (`components/PlayerAccountPage.jsx`), a cím `#` részében (vissza gomb, könyvjelző):
  - Áttekintés: elöl a következő esemény (hány nap múlva) és „A következő négy hét” mini naptár. A jelentkezések napján pont jelöli a játék színével, várólistán üres karika, és a nap az eseményre visz. Alatta két oszlopban a többi jelentkezés és az előrendelések.
  - Értesítések (`#ertesitesek`).
  - Fiók és belépés (`#fiok`): adatok, belépési módok, kilépés, végül a fiók törlése.
  - Összekötés után (`?osszekotve=`) magától a Fiók nézet nyílik.
- **Keret:** fent 56 px-es sáv (Tavern, Fiókom, Naptár / Előrendelés / Főoldal, a játékos neve). Gépen bal oldali menü (Kilépés és Adatkezelés alul). 980 px alatt a menü fülekké válik a sáv alatt.
- **Színek:** meleg, majdnem fekete alap (#0e0d0c), a kártyák egy tónussal világosabbak, keret és árnyék nélkül. Az arany csak az adatokon van, a fő gomb fehér, fekete szöveggel. Ugyanez a `PlayerPrefs.module.css`-ben is: a kiválasztott gomb fehér.
- **A felhasználónév mező alatt élő előnézet:** „Így látszol a jelentkezők között”.
- Az e-mail-cím itt nem írható át (a belépési mód adja); a tulajdonos az adminban átírhatja.
- Teszt: `tests/e2e/jatekosfiok.mjs` (nézetváltás, négy hét, név előnézete, vissza gomb).
- **Vissza a fiókomba (2026-12-08, a felhasználó kérése):** ha a játékos a Fiókom oldalról kattint a naptárba (bármelyik `/naptar` link, az alkalmazás alsó sávja is), a naptár fejléce fölött fehér „‹ Vissza a fiókomba” gomb jelenik meg. Oda visz vissza, ahonnan jött (a nézet `#`-ével). `lib/fromAccount.js`: sessionStorage, két óráig, kattintásra törlődik; beágyazott naptárban és belépés nélkül nincs. A naptár fejlécének „Fiókom” gombja ettől függetlenül mindig ott van.
- **Az esemény oldalán is (2026-12-08, a felhasználó kérése):** a Fiókomból egy eseményhez lépve (`/esemeny/...` link) az esemény oldalán is ott a „Vissza a fiókomba” gomb, a „Vissza a naptárhoz” fölött. Közös elem: `components/BackToAccount.jsx` (a naptár és az esemény oldala is ezt használja).

## Mentett események (2026-12-12, a felhasználó kérése)
- A játékos bármelyik közelgő eseményt elmentheti a fiókjába, főleg azt, amire nem lehet jelentkezni (kötetlen létszám, külső jelentkezés, lezárt, prerelease). Tárolás: `saved_events` `{ accountId, eventId, at, remindedAt? }`, egyedi index fiókonként és eseményenként (`lib/playerIndexes.js`). A logika: `lib/savedEvents.js`; a végpont: `app/api/fiok/mentes` (GET: a saját mentések és belépés nélkül a belépési módok; POST: mentés vagy kivétel, óránként 120).
- A gomb (`components/SaveEventButton.jsx`): az eseményoldalon a dátum és a helyszín alatt, és a naptár esemény-ablakában. A külső jelentkezésű eseményeknél a naptár lista nézetének kártyáján is van egy kisebb Mentés gomb (`compact`, a „Tovább a weboldalra” alatt; 2026-12-12, a felhasználó kérése). A weboldal heti programjában nincs. Belépés nélkül a Google- és Discord-belépést kínálja, utána az eseményoldalra tér vissza (`?mentes=1`), és magától ment. A gomb alatt ez áll: „A szervezők látják, hogy elmentetted, és üzenhetnek az eseményről.” A mentések egy közös tárban vannak, a kérések sorban mennek, hogy gyors koppintásnál se érjenek fordított sorrendben a szerverre.
- A Fiókom oldalon (`components/PlayerAccountPage.jsx`, „Eseményeim”) a mentett események egy listában vannak a jelentkezésekkel. A mentett esemény „Mentve” jelölést kap, alatta az áll, miért nincs jelentkezés. Ha lehet jelentkezni, „Jelentkezem” gombot kap; a „Kiveszem” gomb szürke, mert nem végleges. Ha a játékos jelentkezik is, az esemény egy sorban marad, a jelentkezés állapotával. A rendezés: „Időrendben” (alap) és „Legutóbb hozzáadott” (a jelentkezés, illetve a mentés ideje szerint); a böngésző megjegyzi (localStorage `tavern-fiok-rendezes`). A négy hét naptárában a mentett esemény kis rombusz.
- Emlékeztető: az este 18-kor induló kör (`lib/eventReminder.js` `remindSaved`) a holnapi mentett eseményekről is szól, bármilyen típusúról, a fiókhoz kötött készülékekre. Ha a fiók jelentkezett is, csak a jelentkezés emlékeztetője megy. Ha még lehet jelentkezni, a szöveg ezt mondja.
- Törlés: a mentés törlődik a fiók törlésekor, az esemény (vagy sorozat) törlésekor, és a heti takarítással a régi eseményekkel együtt (`lib/cleanup.js`, mentés nélkül).
- Az adatkezelési tájékoztató 4.16. pontjába és az 5. pont böngészőben tárolt beállításai közé bekerült (a PDF is újra elkészült). **A tulajdonosoknak élesítés előtt át kell nézniük.**
- Tesztek: `lib/savedEvents.test.mjs`, `tests/e2e/esemeny-mentes.mjs` (a játékosfiókos körben).

## Értesítési előzmények (2026-12-16, a felhasználó kérése: „ha valaki kap push értesítést és rányom, utána eltűnik”)
- A Fiókom › Értesítések nézet tetején „Előzmények”: a fiókhoz kötött készülékekre küldött telefonos értesítések, napok szerint (Ma, Tegnap, dátum), a legújabb elöl, először 8, a többi a „Korábbiak (n)” gombbal (legfeljebb 30). Az egész sor link: oda visz, ahová az értesítés (`data-fiok-elozmenyek`, `data-ertesites=<fajta>`).
- Fajták a tag eleje szerint (`kindOfTag`): Emlékeztető (`emlekezteto-`), Bejutottál (`bejutott-`), Mentett esemény (`mentett-`), Üzenet a szervezőtől (`uzenet-`), Hír a Taverntől (`tavern-`, a körüzenet). Saját SVG-ikon és tónus fajtánként, a fajta neve szövegként is ott van.
- „Új”: ami a fiók `notifSeenAt`-je után jött. Arany pötty és „Új” felirat (nem csak szín), a blokk fejlécében „N új”, az Értesítések fülön arany számláló. A nézet megnyitásakor `POST /api/fiok` `NOTIFS_SEEN` (a jelölés az aktuális látogatásra marad, újratöltés után eltűnik).
- Üres állapot: magyarázat; ha a telefonos értesítés nincs bekapcsolva, „Bekapcsolom” gomb, ami a beállításokhoz görget.
- **Megőrzés: 30 nap (a felhasználó kérése, 2026-12-16).** TTL index az `at` mezőn (`lib/playerIndexes.js`), és a lista is csak az utolsó 30 napot mutatja (`KEEP_DAYS` a `lib/playerNotifications.js`-ben). Fiókonként egy értesítés egyszer (egyedi `accountId + tag`).
- Rögzítés (`logNotifications`): `lib/broadcast.js` (körüzenet: a célzott, fiókhoz kötött készülékek fiókjai), `lib/eventReminder.js` (verseny-emlékeztető és „Bejutottál” a `pushTo`-ban, mentett esemény emlékeztetője), `lib/eventBulk.js` (a szervező üzenete, `devicesFor().accounts`). A célzás számít, nem a sikeres kézbesítés. A fiók nélküli, jelentkezéshez kötött készülék (`remindPush`) nem kerül bele. A tesztkörnyezet nem küld pusht, így ott nem is rögzít (kivéve a Push próbát).
- Törlés: a fiók törlésekor és a takarításkor a fiókkal együtt; a tesztkörnyezet másolata nem viszi át (`app/api/test-env` SKIP).
- Az adatkezelési tájékoztató 4.16. pontja kiegészült (értesítési előzmények, 30 nap). **A tulajdonosoknak át kell nézniük.**
- Dizájn: UI UX Pro Max (az adatbázisban nincs értesítési előzmény minta; az üres állapot, 44 px-es érintési felület, kontraszt szabályai) és a taste skill mozgásszabályai (a sor hoverre 2 px-et emelkedik, a nyíl elcsúszik, kattintásra besüpped; görgetésre nincs beúszás; csökkentett mozgásnál semmi).
- Tesztek: `lib/playerNotifications.test.mjs`, e2e `ertesitesi-elozmenyek` (a játékosfiókos körben).
