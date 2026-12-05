# Élesítések és állapot

A projektjegyzet (CLAUDE.md) része: a döntések és a működés részletei ehhez a területhez. A kódot a jelzett fájlokban ellenőrizd.

## Élesítések és állapot (napló)
- **Élesben (2026-12-06, a felhasználó szavára: „a javítások mehetnek élesbe. Spam is mehet élesbe. Elküldött levelek is látszódjanak az admin felületen”, külön a várakozó újdonságoktól):** a telefonos gombátfedések javítása (`12e29b2`, `dd0e6e1`), az „Elküldött” fül, a 2 hetes törlés és a spamjelölés (`ef7d7e4`, a tesztág `40d9f25` + `7d36dce` a prerelease részek nélkül). Előtte unit 135/136 (a bukás a PDF-segédfájl Windows-os sorvége, nem valódi hiba), e2e 12 teszt, 257 ellenőrzés, hiba nélkül. Utána `git merge -s ours origin/master` a tesztágba.
- **Élesben (2026-12-05 éjjel, a felhasználó szavára: „próbáljuk ki élesbe”, külön a várakozó újdonságoktól):** a levelezés átállása a tavern.hu postafiókjaira (`f5bc3ec`, előtte `7336306`, `5c96912`, `8827252`): két postafiók (info@ az alap, organized.play@ a versenyeké), a régi Gmail 30 napig csak olvasásra, a jogi szövegekben info@tavern.hu és a DomainTank. Munkamappa az `origin/master`-ről, cherry-pick (a prerelease részei nélkül, az az élő oldalon nincs), a jogi szövegek az élő változatból újra átírva; unit rendben (kivéve a PDF-segédfájl sorvég-eltérése ezen a Windowson), 18 levelezési / jelentkezési e2e kör zöld. Vercel: `SMTP_HOST`, `SMTP_PORT` frissítve (a CLI a törlést emberi jóváhagyáshoz köti, a frissítést nem: `vercel env update`), `IMAP_HOST`, `SMTP_INFO_USER`, `SMTP_OP_USER` új. A felhasználó szerint élesben működik (Üzenet ablak kipróbálva). Utána `git merge -s ours origin/master` a tesztágba.
- **Élesben (2026-12-04, a felhasználó szavára, külön a várakozó újdonságoktól):** a galéria albumoldala (`2237c84`) a levélmellékletek (`01546be`), a várólista helye és az admin gyorsgombjai telefonon (`f0716cd`). A tesztágon marad: prerelease, alkalmazás (PWA), látogatói értesítések, előrendelés-lemondás, előrendelők ablaka.
- **Élesben (2026-11-29 este):** a jogi oldalak, az ÁSZF-pipa, a képek a Blobon (albumonként 10), az FB-képek továbbítója, a postafiók-takarítás, az 1 éves megőrzés és a mentések a zárt Vercel-tárhelyen; a régi `GOOGLE_DRIVE_*`, az `IMGBB_API_KEY` és a Preview `TEST_USERS` / `TEST_SETUP_SECRET` env 2026-12-01-én törölve a Vercelről. Holnapi teendő (a felhasználó kérése): a Macen is mind a 4 tesztkörnyezeti indító (Indítás, Admin, Weboldal, iPhone-os nézetek), mint a Windowson.

## Élesítések és állapot (napló)
- **Élesben (2026-11-29 16:34, a felhasználó kérésére, a teljes tesztsor után: unit 89/89, e2e zöld):** a Hírek blokk (megosztások kiszűrése, felül a Facebook-gombok, nagy első poszt, profilképek, belépő mozgás, kiemelés időtartammal) és a `META_PAGES` a Vercel Productionben (Debrecen + Miskolc, sensitive). Ellenőrizve a www.tavern.hu-n: 7 poszt, a legújabb nagyban, CSP-hiba nincs, `fra1::fra1`. A régi telepítés üres hírlistája még legfeljebb 5 percig látszhat egy új beállítás után (adat-gyorsítótár). Felajánlva, még nem kérte: a Facebook-frissítés 15 percről rövidebbre.

## Élesítések és állapot (napló)
- **Nyitott (2026-11-27):** a helyi tesztkörnyezethez a felhasználónak be kell írnia az Atlas címét (`MONGODB_URI`) a `~/Library/Application Support/TavernTeszt/env` fájlba (a Vercel a titkos értéket nem adja ki), utána az első másolás: `POST /api/test-env` a fájlban lévő `TEST_SETUP_SECRET`-tel. Ajánlva, még nem kérte: hibás Gmail-jelszónál a postafiók-figyelés fél óráig ne próbálkozzon; Vercel Web Analytics (kód kell hozzá); a taverncalendar.vercel.app domain törlése a közeljövőben; a cron-job.org időzítő törölhető (a Vercel időzítője nézi a postafiókot). A Vercel költségkerete: a benne foglalt kereten felül 1 dollárnál leáll.

## Élesítések és állapot (napló)
- Élesben ellenőrizni az új nyilvános naptárat és a tulajdonosi admint (telefonon is), a telítettség modult bekapcsolás előtt kipróbálni.

## Élesítések és állapot (napló)
- Weboldal élesítése a tavern.hu-n: lásd a `tavern-web` README-t (DNS a DTank-nál, a webshop előbb aldomainre).
