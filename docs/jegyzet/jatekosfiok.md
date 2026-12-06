# Játékosfiók (belépés Google- vagy Discord-fiókkal)

A projektjegyzet (CLAUDE.md) része: a döntések és a működés részletei ehhez a területhez. A kódot a jelzett fájlokban ellenőrizd.

## Mi ez (2026-12-06, a felhasználó kérése)
- A látogatók és a játékosok fiókot nyithatnak, **jelszó nélkül**: Google- vagy Discord-fiókkal lépnek be. A felhasználó így döntött, mert nem akart jelszavakkal és azok karbantartásával foglalkozni. Ez csak a tesztágon van, élesbe a felhasználó szavára mehet.
- Fiók nélkül minden ugyanúgy megy, mint eddig. Belépve a jelentkezési és az előrendelési űrlapot az oldal kitölti, és a `/fiok` oldalon egy helyen látszanak a jelentkezések és az előrendelések. Lemondani a meglévő tokenes oldalakon lehet: `/leiratkozas`, `/elorendeles/lemondas`.
- **Az első belépés után az oldal megkérdezi, mi érdekli a látogatót** (a felhasználó kérése). Megadhatja, melyik boltok és játékok érdeklik, miről szóljunk (versenyek, előrendelések, hírek), és hogyan: e-mailben vagy telefonos értesítéssel. Ezt a Fiókom oldalon bármikor átírhatja. Az e-mailes hozzájárulás soha nincs előre bejelölve.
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

## Beállítás (a felhasználó teszi, még nincs kész)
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
