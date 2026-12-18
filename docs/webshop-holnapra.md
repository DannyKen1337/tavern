# Webshop – holnapra maradt feladatok (2026-12-18)

A felhasználó kérése: ami nem fért bele a mai keretbe, annak a leírása ide került. Ma elkészült (a `weblap-szerkesztes` ágon): az 1. fázis (Stripe Checkout Session, webhook, 30 perces készletfoglalás, Billingo-számlázás, próbafizetés kulcs nélkül) és az admin „Rendelések” nézete (`orders` jog). Lásd `docs/jegyzet/elorendeles.md` › „Webshop”.

**Felületnél kötelező (a felhasználó kérése, 2026-12-18):** a `ui-ux-pro-max`, a taste (`design-taste-frontend`) és az unslop skill. A mai admin „Rendelések” nézet (`components/OrdersAdmin.jsx`) még a kérés előtt készült, ezért holnap egy körben ezzel is át kell nézni.

Sorrend: előbb a 3. (termékszerkesztő és képfeltöltés), utána a 4. (nyilvános bolt), mert a 4. a 3. mezőire (`images`, `kind`) épül.

---

## 3. Termékszerkesztő és képfeltöltés – KÉSZ (2026-12-18 este)

Elkészült: `app/api/admin-preorders/image` (sharp → WebP, max 1200 px, metaadat nélkül, `products/` a Blobon), `lib/shop/productImages.js`, `lib/shop/productInput.js`, `components/ProductImagesField.jsx`, a `PreorderAdmin` űrlapja (típus, online fizetés, aktív/rejtett, súly, méret). Teszt: `lib/shop/product.test.mjs` (7), e2e `termekszerkeszto` (11). Eltérés: a Vercel kéréshatára 4,5 MB, ezért a 4 MB-nál nagyobb képet a böngésző előbb kicsinyíti (max 2400 px), a szerver 8 MB-ig fogad. A régi termékek „0 db” készlete eddig korlátlant jelentett, mostantól elfogyottat (`productStock`).

<details><summary>Az eredeti leírás</summary>


Vizsgáld meg a meglévő Vercel Blob képfeltöltést (pl. a galéria / weboldal szerkesztő megoldását és a sharp használatát), valamint a meglévő preorder_products szerkesztőjét (components/Admin*, app/api/admin-*).

Bővítsd ki az admin termékkezelőt úgy, hogy teljes értékű webshop-termék létrehozásra és képfeltöltésre is alkalmas legyen (továbbra is a preorder_products kollekcióra építve, kommentek nélkül):

1. Biztonságos képfeltöltés (API route):
   - Csak megfelelő jogosultsággal (verifyAdmin() + preorders vagy orders jog) legyen hívható.
   - Fogadjon el csak képformátumokat (image/jpeg, image/png, image/webp), max. 8 MB.
   - A szerveren sharp-pal méretezd át (max 1200x1200, fit: inside), távolítsd el a metaadatokat, és alakítsd WebP-re (minőség 82).
   - Töltsd fel Vercel Blob-ra `products/` előtaggal, és add vissza az URL-t.
   - Termék törlésekor vagy kép eltávolításakor töröld a régi fájlt a Vercel Blob-ról is (csak ha a mi Blob domainünkről származik).

2. Termék űrlap bővítése (antd 6 + Tailwind 4):
   - Drag & drop / fájl-választó képfeltöltés előnézettel, több kép támogatással (az első a borítókép, lehessen törölni és sorrendet állítani).
   - Mezők: név, rövid leírás, játék/kategória, típus (előrendelés vs. készletről), ár (egész Ft), készlet (stock), max db/fő, elérhető boltok, aktív/rejtett kapcsoló, opcionális súly (gramm) és méretek (szállításhoz előkészítve).
   - A szerveroldalon szigorúan validálj minden mezőt (ár > 0 egész szám, készlet >= 0, csak engedélyezett mezők mentése).

3. Írj unit teszteket a validációra és a jogosultság-ellenőrzésre, majd futtasd a teszteket és az ESLintet.

Megjegyzés a mai munkából: a webshopban az a termék vehető meg online, amelyiknél `shopEnabled: true`, van ára és nyitott (`lib/shop/pricing.js` `purchasable`). Ezt a kapcsolót a szerkesztőbe is fel kell venni (a „típus” és az „aktív/rejtett” mező mellé). A készletfoglalás a `reservedStock` mezőt használja (`lib/shop/stock.js`).

</details>

---

## 4. Nyilvános bolt: terméklista, termékkártya, terméklap – KÉSZ (2026-12-18 este)

Elkészült: `/bolt` (lista szűrőchipekkel és rendezéssel), `/bolt/[id]` (galéria, termékadatok, telefonon ragadós vásárlási sáv, `generateMetadata` Open Graph képpel), `/bolt/kosar` (kosár, bolti átvétel, adatok, ÁSZF, „Tovább a fizetéshez”), a kosár a böngészőben (`lib/shop/cart.js`, csak `productId` + `quantity`), fizetés után a köszönő oldal üríti. Modulok: `lib/shop/catalog.js`, `lib/shop/catalogView.js`, `components/Shop*.jsx`, `components/Shop.module.css`. Teszt: `lib/shop/catalog.test.mjs` (5), e2e `bolt` (26). Még nincs: link a weboldalról és a naptárból a bolthoz, `/bolt` a sitemapben (élesítéskor).

Hátravan: az admin „Rendelések” nézet (`components/OrdersAdmin.jsx`) átnézése a felületi skillekkel.

<details><summary>Az eredeti leírás</summary>


Készítsd el a nyilvános webshop terméklistázó, termékkártya és részletes terméklap komponenseit a `weblap-szerkesztes` ágon, kifejezetten mobil-first szemlélettel.

Először nézd meg a meglévő nyilvános előrendelési oldalakat (`app/(naptar)/`, `components/Preorder*`), a `preorder_products` sémát (beleértve az `images`, `stock`, `reservedStock`, `perPersonLimit`, `kind`, `stores` mezőket) és a kosár állapotkezelését.

1. Termékkártya (`components/ShopProductCard.jsx`):
   - Mobil-first, kártyás elrendezés, a projekt meglévő sötét tónusú dizájnjához illeszkedve.
   - 1:1 vagy 4:5 képarányú borítókép (`images[0]`, `next/image` vagy optimalizált `img` fallback ikonnal, ha nincs kép), kerekített sarkokkal.
   - Egyértelmű jelvények a kép sarkában: típus ("Előrendelés" vs. "Készletről"), illetve ha kevés maradt (pl. 1–3 db) vagy elfogyott ("Elfogyott").
   - Tartalom: kategória/játék címke, termék neve (max. 2 sor, csonkolással), ár egész forintban tagolva (pl. `12 990 Ft`).
   - Elérhetőség: szabad készlet (`stock - reservedStock`) alapú állapotjelzés.
   - Egy kattintásos, jól érinthető (min. 44px magas) "Kosárba" gomb a kártya alján, ami elfogyott terméknél letiltott ("Elfogyott"), és figyelembe veszi a `perPersonLimit` korlátot is. Ha a termék már a kosárban van, mutassa a darabszámot és legyen rajta +/- léptető.

2. Részletes terméklap (önálló aloldal vagy dinamikus útvonal, pl. `/bolt/[id]` vagy a meglévő routing konvenció szerint):
   - **Mobilos képgaléria (`components/ShopImageGallery.jsx`):**
     - Swipe-olható / vízszintesen görgethető (CSS `scroll-snap-type: x mandatory`) nagy képnézet mobilon, pöttyös (dot) indikátorral és aktuális sorszámmal (`1 / 4`).
     - Asztali nézetben és több kép esetén alatta kattintható bélyegkép (thumbnail) sáv.
     - Képre koppintva teljes képernyős nagyítás / lightbox bezárás gombbal.
   - **Termékadatok:** név, ár (Ft), típus jelvény, játék/kategória, rövid leírás, átvételi boltok listája (`stores`), szabad készlet és vásárlási limit (`perPersonLimit`).
   - **Mennyiségválasztó és "Kosárba teszem" CTA:**
     - Mobilon a képernyő aljához rögzített (**sticky bottom bar** `env(safe-area-inset-bottom)` támogatással), hogy görgetés közben is mindig kéznél legyen az ár és a "Kosárba teszem" gomb.
     - Sikeres hozzáadáskor adjon rövid, nem tolakodó magyar nyelvű visszajelzést (pl. toast vagy "Kosárban ✓" állapot), és kínálja fel a kosár megnyitását.
   - **Véletlen dupla kattintás elleni védelem** és megfelelő `touch-action` / `user-select` szabályok a gombokon és a galérián.

3. Szűrők és rendezés a listaoldalon:
   - Kategóriaszűrő (játékok szerint), boltszűrő (`stores`), valamint kapcsoló: "Csak készleten" és "Előrendelések".
   - Mobilon vízszintesen görgethető szűrőchipek (`overflow-x-auto`, elrejtett scrollbar).

4. Biztonság, SEO és stílus:
   - A kliensről a kosárba csak `productId` és `quantity` kerülhet (az árat mindig a szerver számolja újra checkoutnál).
   - Dinamikus `generateMetadata` a terméklaphoz (cím, rövid leírás, `images[0]` mint Open Graph kép), hogy Discordon/Messengeren szépen jelenjen meg a link.
   - Minden felületi szöveg természetes, tegeződő magyar nyelvű legyen.
   - A kódba ne írj kommenteket, ne vezess be felesleges külső npm csomagot (a képgalériát és a swipe-ot tiszta CSS scroll-snappel és Reacttel oldd meg).
   - Futtasd a releváns teszteket és az ESLintet.

Megjegyzés a mai munkából: kosár még nincs (a mai fázisban csak a `POST /api/shop/checkout` API készült el: `{ items: [{ productId, quantity }], shipping: { type: 'pickup', store }, customer: { name, email, phone }, acceptTerms: true }`, válasz `{ checkoutUrl, orderNumber }`). A kosarat (localStorage) és a „Tovább a fizetéshez” lépést is ebben a körben kell megépíteni. A fizetés utáni oldal: `/rendeles/koszonjuk?rendeles=<szám>`.

</details>
