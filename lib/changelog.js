// Újdonságok az admin felülethez. Nagyobb frissítésnél ide kell egy új bejegyzést tenni a lista ELEJÉRE:
// az adminok a következő belépéskor egy felugró ablakban látják (felhasználónként egyszer, az adatbázisban jegyezzük).
// id: egyedi, időrendben növekvő azonosító (dátum); ownerOnly: csak a tulajdonos (Admin2) látja az adott pontot.

export const CHANGELOG = [
  {
    id: '2026-12-16a',
    date: '2026. december 16.',
    title: 'Nevezési díj az eseményeknél',
    items: [
      {
        icon: '🎟️',
        title: 'Nevezési díj (nem kötelező)',
        text: 'Az esemény létrehozásakor és szerkesztésekor új mező van: „Nevezési díj”. Ha beírod (forintban), a játékosok látják a naptárban, az esemény oldalán és a jelentkezésnél, és a Google-keresés is megmutatja. Ha üresen hagyod, nem jelenik meg semmi. A Riftbound eseményeknél nincs ilyen mező, mert ott az ár a Riftbound oldalán látszik.',
      },
    ],
  },
  {
    id: '2026-12-12a',
    date: '2026. december 12.',
    title: 'Üzenet egy esemény minden résztvevőjének',
    items: [
      {
        icon: '📣',
        title: 'Üzenet mindenkinek',
        text: 'A Jelentkezők ablakban és az esemény menüjében új gomb van: „Üzenet mindenkinek”. Egyszerre írhatsz a jelentkezőknek, a várólistásoknak és azoknak, akik elmentették az eseményt. Választhatsz e-mailt, telefonos értesítést vagy mindkettőt, és van kész szöveg is (elmarad, változott az időpont, fontos tudnivaló, felszabadult egy hely). Küldés előtt látod, mit kapnak és hányan. Egy eseményről naponta legfeljebb 3 üzenet mehet. Ha valaki válaszol, a válasz az Üzenetek között jelenik meg.',
      },
      {
        icon: '🔖',
        title: 'A játékosok elmenthetik az eseményeket',
        text: 'A játékosok a fiókjukba menthetnek egy eseményt akkor is, ha nincs rá jelentkezés (például kötetlen létszámú vagy külső oldalon jelentkezős esemény). Hogy kik mentették, azt a Jelentkezők ablak „Mentették” részében látod. Ha törlöd az eseményt vagy megváltoztatod az időpontját, a rendszer felajánlja, hogy szólj nekik.',
      },
    ],
  },
  {
    id: '2026-12-01a',
    date: '2026. december 1.',
    title: 'Értesítés a várólistáról előlépőknek',
    items: [
      {
        icon: '📬',
        title: 'Aki felkerül a várólistáról, levelet kap',
        text: 'Ha valaki leiratkozik egy telt házas eseményről, vagy megemeled a létszámot, a várólistáról előlépő játékos mostantól e-mailt kap („Felkerültél”), az esemény adataival és a leiratkozó linkkel. Így tudja, hogy mégis játszhat, és ha nem jön, átadhatja a helyét a következőnek.',
      },
    ],
  },
  {
    id: '2026-11-26b',
    date: '2026. november 26.',
    title: 'Előrendelések és levelek',
    items: [
      {
        icon: '🏪',
        title: 'Előrendelés boltonként',
        text: 'A termék szerkesztésében megadhatod, melyik boltban vehető át (ha üresen hagyod, mindegyikben). Az Előrendelések tetején minden boltnak saját linkje van: ezt a helyi közösségnek küldheted, és csak az ott átvehető termékeket mutatja. Az összesítő linken minden bolt előrendelése látszik, a termékeknél az átvétel helyével.',
      },
      {
        icon: '↩️',
        title: 'Válasz a beérkezett levelekre',
        text: 'A Beérkezett levelek oldalon a megnyitott levél alatt válaszolni is tudsz. A válasz a naptár postafiókjából megy, a te neveddel aláírva, alatta az eredeti levéllel. Az előrendelő oldalról jött kérdéseknél a válasz egyenesen a kérdezőhöz megy. A listában a „Megválaszolva” címke mutatja, mire válaszoltatok már.',
      },
      {
        icon: '📦',
        title: 'Megérkezett a termék: értesítő egy gombbal',
        text: 'Az Előrendeléseknél a termék alatt új „Megérkezett” gomb: egy előre megírt levelet nyit (a termék nevével), amit átírhatsz, és mellette látod, pontosan hogyan kapják meg. A „Kiküldés” gombbal minden feliratkozó külön levelet kap a saját nevével és darabszámával. Akinek már átadtad, és aki már megkapta, alapból kimarad; a terméken az „Értesítve” címke mutatja, hány embernek ment ki.',
      },
      {
        icon: '💳',
        title: 'Azonnali fizetés előrendelésnél',
        text: 'Az Előrendeléseknél a termék szerkesztésében megadhatsz egy Stripe fizetési linket (https://buy.stripe.com/…). Ilyenkor a vásárló a „Megveszem most” gombbal rögtön fizethet. A gombra kattintva bekerül a jelentkezők közé akkor is, ha végül nem fizet; nála a „Stripe-ra ment” címke látszik. Hogy tényleg fizetett-e, a Stripe-ban nézd meg, és jelöld a „Fizetve” gombbal. A link később is hozzáadható, átírható, vagy üresre törölve kivehető.',
      },
    ],
  },
  {
    id: '2026-11-26',
    date: '2026. november 26.',
    title: 'Biztonságosabb belépés',
    items: [
      {
        icon: '🔒',
        title: 'Kijelentkezés minden eszközről',
        text: 'A Továbbiak fül alján, a Fiók részben: ha elveszett a telefonod, vagy egy másik gépen bent maradtál, egy gombbal mindenhonnan kijelentkezhetsz. Ha a tulajdonos új ideiglenes jelszót ad neked, a régi belépéseid is megszűnnek.',
      },
      {
        icon: '⏳',
        title: 'Túl sok hibás jelszó',
        text: 'Ha egy fiókkal 15 percen belül tízszer rossz jelszót adnak meg, a fiókba 15 percig nem lehet belépni. Ilyenkor várj egy kicsit, és próbáld újra.',
      },
    ],
  },
  {
    id: '2026-11-25',
    date: '2026. november 25.',
    title: 'Megérkeznek a válaszok',
    items: [
      {
        icon: '✉️',
        title: 'Az üzeneteid kimennek, a válaszok visszajönnek',
        text: 'A jelentkezőknek és az előrendelőknek írt üzenet most már valódi e-mailként megy ki. Ha válaszolnak, a válasz megjelenik az Üzeneteknél „Új válasz” jelzéssel (az admin megnyitásakor, utána percenként frissül). A választ továbbra is csak te és a tulajdonos látjátok.',
      },
      {
        icon: '📥',
        title: 'Beérkezett levelek',
        text: 'Új jogosultság: akinek a tulajdonos megadja, a Továbbiak fülön a „Beérkezett levelek” menüpontban olvashatja a rendszer postafiókjába érkezett összes levelet.',
      },
      {
        icon: '🔔',
        title: 'Értesítés a telefonodra',
        text: 'A Továbbiak fül alján, a Fiók részben bekapcsolhatod: ha valaki válaszol az üzenetedre, a telefonod értesítést kap, és koppintásra megnyílik a beszélgetés. Eszközönként külön kell bekapcsolni. iPhone-on előbb tedd az admint a kezdőképernyőre (Safari → Megosztás → Főképernyőhöz adás), és onnan nyisd meg.',
      },
    ],
  },
  {
    id: '2026-11-23',
    date: '2026. november 23.',
    title: 'Több liga egy játékban, gyorsabb check-in',
    items: [
      {
        icon: '🏆',
        title: 'Boltonként külön liga',
        text: 'Egy játékhoz most több liga is futhat egyszerre, például Debrecenben és Miskolcon külön. A Ligák oldalon a játék alatt választhatod ki a ligát, vagy indíthatsz újat az „Új liga” gombbal. Mindegyiknek saját ranglistája és linkje van.',
      },
      {
        icon: '⏳',
        title: '„Hamarosan indul”',
        text: 'A publikált, de még eredmény nélküli liga is megjelenik a weboldalon, „Hamarosan indul” felirattal. Az első alkalom publikálása után ranglistára vált.',
      },
      {
        icon: '🌀',
        title: 'Riftbound liga: csak a pontot írod át',
        text: 'A Riftbound ligában nincsenek alkalmak: a „Pontok” fülön minden játékos mellett ott az összpontja (pl. DannyKen#1337 13 pont), ezt írod át (pl. 15-re), és mented. Publikálás után a nyilvános ranglistán látszik, hogy +2 pontot kapott, és ha feljebb lépett. A ranglistán csak az van, akinek legalább 1 pontja van. A többi játék ligája nem változott.',
      },
      {
        icon: '✅',
        title: 'Check-in pipa',
        text: 'Telefonon a „Megjelent” pipa már nem tűnik el és jelenik meg újra pár másodperc múlva: azonnal és véglegesen ott marad.',
      },
    ],
  },
  {
    id: '2026-11-18',
    date: '2026. november 18.',
    title: 'Liga: One Piece eredmény CSV-ből',
    items: [
      {
        icon: '🏴‍☠️',
        title: 'One Piece liga pontok a Bandai végeredményéből',
        text: 'A One Piece liga Alkalmak fülén a „CSV feltöltése” gombbal a Bandai versenyoldaláról letöltött végeredményből (…_standing.csv) kerülnek be a pontok: mindenki annyi pontot kap, amennyi Win Point a fájlban áll mellette (pl. 9 Win Point = 9 pont). A verseny napját meg kell adni. Feltöltés után látszik, ki hány pontot kapna; rögzíteni csak a jóváhagyás után lehet. Akinek a neve vagy tagsági száma már szerepel a ligában, annak a meglévő pontjaihoz adódik az új pont, nem kerül be másodszor.',
      },
      {
        icon: '✏️',
        title: 'A pont feltöltéskor is átírható',
        text: 'A CSV és a TDF feltöltésnél az előnézetben bárkinek átírható a pont, mielőtt jóváhagyod. Az átírás naplózódik a fájlból jött és a beírt ponttal. A Pokémon TDF pontozása nem változott. A már rögzített alkalmak pontjai minden ligában továbbra is a „Pontok” gombbal szerkeszthetők.',
      },
    ],
  },
  {
    id: '2026-11-17b',
    date: '2026. november 17.',
    title: 'Játékos bázis',
    items: [
      {
        icon: '👥',
        title: 'Játékosok játékonként',
        text: 'Továbbiak › Játékosok: minden játékhoz egy lista azokról, akik valaha jelentkeztek. Magától bővül: akit még nem ismer (e-mail cím vagy név alapján), azt felveszi. Riftboundnál csak az idézőnév számít. Csak azoknak a játékoknak a listáját látod, amelyeket kezelhetsz.',
      },
      {
        icon: '✏️',
        title: 'Szerkeszthető',
        text: 'Bárkit szerkeszthetsz, kézzel felvehetsz vagy törölhetsz, és megjegyzést írhatsz mellé. Pokémonnál a Player ID is beírható.',
      },
    ],
  },
  {
    id: '2026-11-17',
    date: '2026. november 17.',
    title: 'Üzenet a jelentkezőknek, személyes adatok',
    items: [
      {
        icon: '✉️',
        title: 'Írj a jelentkezőknek a rendszeren keresztül',
        text: 'A Jelentkezők ablakban és az előrendeléseknél új „Üzenet” gomb van: a levelet a rendszer küldi el, a választ a Továbbiak › Üzenetek között látod. A beszélgetést csak te és a tulajdonos látjátok.',
      },
      {
        icon: '🔒',
        title: 'Ki mit lát?',
        text: 'Minden szervező megkapta a „Személyes adatok: 1. szint” jogot: a jelentkezőknek és az előrendelőknek a felhasználónevét és a teljes nevét látod, és üzenetet írhatsz nekik, de az e-mail címüket és a telefonszámukat nem látod. Az összes megadott adatot a „Személyes adatok: 2. szint” jogot kapott szervezők látják; ezt a tulajdonos adja meg.',
      },
    ],
  },
  {
    id: '2026-11-11',
    date: '2026. november 11.',
    title: 'Közösségi esemény, előrendelés játékonként',
    items: [
      {
        icon: '🎃',
        title: 'Helyet foglal, jelentkezés nélkül',
        text: 'Az esemény típusánál választható a „Közösségi esemény” (például Pokeween). Meg kell adni, hány helyet foglal le: ennyi hely azonnal foglalt lesz a bolt napi telítettségében. Jelentkezni nem lehet rá.',
      },
      {
        icon: '👀',
        title: 'Mit látnak a játékosok?',
        text: 'A nyilvános naptárban csak az esemény neve és leírása látszik (világító kerettel), a lefoglalt helyek száma nem. Azt csak az adminban látod, a kártyán: „N hely lefoglalva”.',
      },
      {
        icon: '🔗',
        title: 'Előrendelés játékonként',
        text: 'Az előrendeléseknél a termékek mellett új „Játék linkje” gomb van: olyan linket másol, amely annak a játéknak az összes nyitott előrendelését mutatja. A „Nyilvános link másolása” továbbra is az összesítő, ahol minden játék látszik. Az előrendelő és a jelentkezési űrlap új, áttekinthetőbb kinézetet kapott.',
      },
    ],
  },
  {
    id: '2026-11-10',
    date: '2026. november 10.',
    title: 'Átláthatóbb események és foglalások',
    items: [
      {
        icon: '📊',
        title: 'Telítettség egy pillantással',
        text: 'Minden esemény kártyáján (gépen a táblázatban is) egy sáv mutatja, mennyire telt meg: arany a jelentkezők, szürke a várólista. Mellette az állapot (Nyitva, Betelt, Lezárva), a mai nap pedig „MA” jelölést kap.',
      },
      {
        icon: '✅',
        title: 'A Check-in a fő gomb',
        text: 'A kártyákon és a táblázatban a Check-in kiemelt gomb, a Jelentkezők és a Lezárás mellette. Az esemény lapján nagyban látszik a létszám, a szabad helyek és a várólista.',
      },
      {
        icon: '➕',
        title: 'Helyszám −/+ gombbal',
        text: 'Asztalfoglalás elfogadásakor a helyek számát −/+ gombbal is állíthatod, nem kell begépelni. A Továbbiak fül sorai ikont kaptak, így gyorsabban megtalálod, amit keresel.',
      },
    ],
  },
  {
    id: '2026-11-05',
    date: '2026. november 5.',
    title: 'Liga: TDF feltöltés és napló',
    items: [
      {
        icon: '📄',
        title: 'Pokémon liga pontok TOM fájlból',
        text: 'A Pokémon liga Alkalmak fülén a „TDF feltöltése” gombbal a TOM fájlból számolódnak a pontok. Minden feltöltés előtt be kell írni, hány pont jár a megjelenésért, a győzelemért és a döntetlenért. Mentés előtt látszik a végeredmény és a játékosok párosítása, a ranglista pedig továbbra is a publikáláskor frissül. A ranglistán a nevek rövidítve jelennek meg (K. Levente), a teljes nevet, a POP-azonosítót és a születési dátumot csak a szervezők látják.',
      },
      {
        icon: '✍️',
        title: 'Kézi javítás naplózással',
        text: 'A pontok kézzel is átírhatók az alkalom szerkesztésével, a TDF-ből jött alkalmaknál is. Minden változás naplózódik játékosonként, a régi és az új ponttal. A liga naplóját a külön „Liga napló” joggal lehet megnézni.',
      },
      {
        icon: '🔗',
        title: 'A ranglista linkkel érhető el',
        text: 'A nyilvános naptár alján már nincs liga gomb. A ranglistát a liga „Link másolása” gombjával lehet elküldeni, a link publikálás után működik.',
      },
    ],
  },
  {
    id: '2026-11-02-3',
    date: '2026. november 2.',
    title: 'Új admin felület',
    items: [
      {
        icon: '✨',
        title: 'Megújult az admin',
        text: 'Egyszerűbb, gyorsabb felületet kaptál: telefonon alul fülek (Események, Továbbiak, és ha be van kapcsolva, Telítettség), gépen bal oldali menü és áttekinthető táblázat. A gyors gombok az Események fül tetején vannak, a Kijelentkezés és az Újdonságok a Továbbiak fülön.',
      },
      {
        icon: '📅',
        title: 'Események egy helyen',
        text: 'A lista a mai eseménnyel kezdődik, vagy ha ma nincs, a legközelebbivel. Telefonon a kártyáról egy koppintással elérhető a Check-in, a Jelentkezők és a Lezárás; az esemény nevére koppintva alulról felcsúszik a többi teendő (szerkesztés, másolás, megosztás, törlés). A lapot lefelé húzva bezárhatod.',
      },
      {
        icon: '🔎',
        title: 'Keresés és szűrés',
        text: 'Telefonon a felső nagyítóval kereshetsz. A lista fölött egy koppintással szűrhetsz boltra, játékra, a saját játékaidra és az általad tartott eseményekre.',
      },
      {
        icon: '📱',
        title: 'Telefonon, mint egy app',
        text: 'Új eseményt a jobb alsó „+” gombbal hozhatsz létre, a lista tetején lefelé húzva frissül az oldal, a szerkesztő és a jelentkezők ablaka pedig kitölti a képernyőt, a Mentés gomb mindig alul látszik. Tipp: iPhone-on a Safari Megosztás → Főképernyőhöz adás menüjével saját ikonról indítható.',
      },
      {
        icon: '🔒',
        title: 'A jogaid nem változtak',
        text: 'Továbbra is minden eseményt látsz, és azokat kezelheted, amelyekhez jogod van. A többinél a „csak megtekintés” felirat látszik.',
      },
    ],
  },
  {
    id: '2026-11-02',
    date: '2026. november 2.',
    title: 'A mai esemény van felül',
    items: [
      {
        icon: '📅',
        title: 'A mai esemény van felül',
        text: 'Belépéskor a lista a mai eseménnyel kezdődik, vagy ha ma nincs, a legközelebbivel. A korábbi eseményeket a lista fölötti „Előző események betöltése” gomb mutatja: a legutóbbi 5 napot, amikor volt esemény, a lista alatti gombbal pedig ötösével tölthetsz be továbbiakat (ez váltja a korábbi jelölőnégyzetet).',
      },
    ],
  },
  {
    id: '2026-10-30-2',
    date: '2026. október 30.',
    title: 'Gyors gombok',
    items: [
      {
        icon: '⚡',
        title: 'Új gyors gombok',
        text: 'Az admin oldalsávban a gombok ikonos csempékké váltak, és csak azok látszanak, amelyekhez jogod van (pl. az Előrendelés és a Ligák a csoportod szerint, a Napi telítettség, ha be van kapcsolva).',
      },
    ],
  },
  {
    id: '2026-10-30',
    date: '2026. október 30.',
    title: 'Megújult admin oldalak, Ligák telefonon',
    items: [
      {
        icon: '🧭',
        title: 'Egységes admin oldalak',
        text: 'A Generátor, a Check-in, az Előrendelés, a Ligák, a Statisztika és a többi admin oldal új, egyszerűbb kinézetet kapott: felül a „‹ Admin” gombbal léphetsz vissza, és telefonon sem lóg ki semmi a képernyőről.',
      },
      {
        icon: '📱',
        title: 'Ligák telefonon',
        text: 'A Ligák oldal telefonon kártyás listákat mutat táblázatok helyett, a játékosok között kereshetsz. A pontbeíró teljes képernyőn nyílik, nagy mezőkkel; a ± gombbal válthatsz negatív pontra, mert a telefon számbillentyűzetén nincs mínuszjel.',
      },
    ],
  },
  {
    id: '2026-10-26',
    date: '2026. október 26.',
    title: 'Ismétlődő események szerkesztése egyszerre',
    items: [
      {
        icon: '🔁',
        title: 'Sorozat szerkesztése',
        text: 'Ha egy ismétlődő eseményt (pl. a generátorral létrehozott heti klubnapot) szerkesztesz, kiválaszthatod, hogy a mentés csak erre az alkalomra, erre és a következőkre, vagy a sorozat összes jövőbeli alkalmára vonatkozzon. A többi alkalomnál csak az változik, amit átírtál; a napjuk és a külső linkjük megmarad.',
      },
      {
        icon: '🗑️',
        title: 'Sorozat törlése',
        text: 'Ugyanitt egy gombbal törölheted az alkalmat és a következőket, vagy az egész sorozatot.',
      },
    ],
  },
  {
    id: '2026-10-25',
    date: '2026. október 25.',
    title: 'Liga: kézi pontok, automatikus játékosok',
    items: [
      {
        icon: '✍️',
        title: 'A pontokat ti írjátok be',
        text: 'Az alkalmaknál játékosonként közvetlenül a pontszámot írjátok be (0 vagy negatív is lehet). Akinél üresen marad, az nem vett részt. A korábban rögzített alkalmak pontjai megmaradnak.',
      },
      {
        icon: '🔄',
        title: 'Új játékosok maguktól',
        text: 'A liga játékának eseményeire jelentkezők a szezon kezdetétől automatikusan bekerülnek a játékosok közé, pont nélkül. A liga beállításaiban választhatjátok ki, melyik bolt eseményei számítsanak. A ranglistán csak az szerepel, akinek már van pontja.',
      },
      {
        icon: '📋',
        title: 'Alkalom eseményből',
        text: 'Új alkalomnál kiválaszthatjátok az eseményt: a jelentkezői kerülnek előre, a dátum és a megnevezés pedig kitöltődik.',
      },
    ],
  },
  {
    id: '2026-10-20',
    date: '2026. október 20.',
    title: 'Fizetés jelölése az előrendelésnél',
    items: [
      {
        icon: '💳',
        title: 'Fizetve',
        text: 'Az előrendelések jelentkezőinél az átadás mellett azt is jelölhetitek, ki fizetett már („Fizetve” gomb, visszavonható). A termékkártyán látszik, hányan fizettek és mennyi folyt be, az Excelben pedig a fizetés ideje és a rögzítő neve is. Ha valaki még nem fizetett, átadáskor a rendszer rákérdez.',
      },
    ],
  },
  {
    id: '2026-10-19-2',
    date: '2026. október 19.',
    title: 'Liga és esemény összekötése (Riftbound)',
    items: [
      {
        icon: '🔗',
        title: 'Játékosok beemelése eseményből',
        text: 'Riftbound ligánál a Játékosok fül „Játékosok eseményből” gombjával kiválaszthattok egy Riftbound linkes eseményt, és a rendszer a jelentkezőit beemeli a ligába (becenév és Riot-azonosító alapján). Aki már a ligában van, azt felismeri. Kérésre az esemény napjára alkalom is készül, a jelentkezők megjelentként. Az összekötött eseményekből később az újonnan jelentkezettek is beemelhetők.',
      },
      {
        icon: '🎮',
        title: 'Riot-azonosító a játékosoknál',
        text: 'A liga játékosainál megadható a Riot-azonosító (Név#TAG). Ha meg van adva, a teljes név és az e-mail cím nem kötelező, így a Riftbound eseményből beemelt játékosok is felvehetők.',
      },
    ],
  },
  {
    id: '2026-10-19',
    date: '2026. október 19.',
    title: 'Riftbound jelentkezők a naptárban',
    items: [
      {
        icon: '🌀',
        title: 'Riftbound jelentkezők',
        text: 'Ha egy esemény külső linkje a Riftbound oldalára mutat (rgn.playriftbound.com), a naptár magától kiolvassa onnan a jelentkezőket. Az eseménykártya „Jelentkezők (Riftbound)” gombjával láthatjátok, ki jelentkezett (Riot-azonosítóval, időponttal), ki van várólistán és ki jelentkezett le, az „Előzmények” fülön pedig minden változást. A lista legfeljebb 5 percenként magától frissül, a „Frissítés most” gombbal azonnal is.',
      },
      {
        icon: '👥',
        title: 'Létszám a nyilvános naptárban',
        text: 'A Riftbound eseményeknél a nyilvános naptárban a „Külső oldal” helyett a valós létszám látszik (pl. 5 / 16). A játékosok nevei csak az admin felületen jelennek meg.',
      },
    ],
  },
  {
    id: '2026-10-18',
    date: '2026. október 18.',
    title: 'Időpontok a szerver ideje szerint',
    items: [
      {
        icon: '🕐',
        title: 'Esemény létrehozása a szerver ideje szerint',
        text: 'Az esemény létrehozásakor és a generátorban az időpontokat a rendszer mindig magyar idő szerint kezeli, a saját gépetek órájától és időzónájától függetlenül. Ha egy esemény időpontja már elmúlt (a szerver ideje szerint), mentés előtt rákérdez.',
      },
    ],
  },
  {
    id: '2026-10-15',
    date: '2026. október 15.',
    title: 'Átadás és élő frissítés',
    items: [
      {
        icon: '🤝',
        title: 'Előrendelés átadása',
        text: 'A jelentkezők listájában az „Átadás” gombbal jelölhetitek, ki vette már át a terméket. Az átadott jelentkezések halványan, a lista aljára kerülnek, és visszavonhatók. Az Excelben a jelentkezők név szerinti sorrendben maradnak, az átadás ideje és az átadó neve külön oszlopban látszik.',
      },
      {
        icon: '🔄',
        title: 'Élő frissítés',
        text: 'Az új jelentkezések és előrendelések oldalfrissítés nélkül, néhány másodpercen belül megjelennek a naptárban, az admin felületen, a check-innél és az előrendeléseknél.',
      },
    ],
  },
  {
    id: '2026-10-14-6',
    date: '2026. október 14.',
    title: 'Ár az előrendelésnél',
    items: [
      {
        icon: '💰',
        title: 'Termékár',
        text: 'Az előrendelhető termékeknél megadhatjátok a darabárat forintban (nem kötelező). A vásárló a termék mellett, a kiválasztott darabszám szerint és a végösszegnél is látja, a megosztott termék-link előnézetében is megjelenik. Az admin kártyán és az Excelben a várható összeg is látszik.',
      },
    ],
  },
  {
    id: '2026-10-14-5',
    date: '2026. október 14.',
    title: 'Jogosultság boltonként',
    items: [
      {
        icon: '🏪',
        title: 'Bolt szerinti jogosultság',
        text: 'A tulajdonos szervezőnként beállíthatja, mely boltok eseményeit kezelheti (Szervezők, Jogosultságok). A többi bolt eseményei továbbra is látszanak a naptárban, de nem szerkeszthetők, és a jelentkezőik sem látszanak. A meglévő szervezők alapból minden boltot kezelhetnek, amíg a tulajdonos nem korlátozza őket.',
      },
    ],
  },
  {
    id: '2026-10-14-4',
    date: '2026. október 14.',
    title: 'Szezonok, részletesebb ranglista és kisebb fejlesztések',
    items: [
      {
        icon: '🏁',
        title: 'Liga szezonok',
        text: 'A liga „Szezon lezárása” gombjával a végeredmény archiválódik, és új néven, nulláról indul a következő szezon. A játékosok megtarthatók. A korábbi szezonok a „Korábbi szezonok” fülön és a nyilvános ligaoldalon is visszanézhetők.',
      },
      {
        icon: '📈',
        title: 'Részletesebb ranglista',
        text: 'A nyilvános ranglistán kis nyíl jelzi, ki hány helyet lépett előre vagy esett vissza az előző publikálás óta. Egy sorra koppintva látszanak a játékos alkalmai, győzelmei, döntetlenjei és vereségei. Megosztáskor (Facebook, Discord) az előnézeti képen az első öt helyezett látszik.',
      },
      {
        icon: '🃏',
        title: 'Decklist eseményenként',
        text: 'A decklist jelölés mostantól csak azoknál az eseményeknél jelenik meg, ahol az esemény űrlapján vagy a generátorban bekapcsoljátok. Ahol korábban már jelöltetek decklistet, ott továbbra is látszik.',
      },
      {
        icon: '🔗',
        title: 'Linkek a naptár alján',
        text: 'A nyilvános naptár alján megjelenik a „Ligák ranglistája” és az „Előrendelés” gomb, ha van publikált liga, illetve nyitott előrendelés.',
      },
      {
        icon: '🧹',
        title: 'Automatikus adattörlés',
        text: 'A lezárt előrendelési termékek a jelentkezőikkel együtt a lezárás után 6 hónappal törlődnek, a 12 hónapja nem aktív ligajátékosok adatai pedig automatikusan törlődnek. Előtte érdemes Excelbe menteni, ami kell.',
      },
    ],
  },
  {
    id: '2026-10-14-3',
    date: '2026. október 14.',
    title: 'Ligák és külön jogosultságok',
    items: [
      {
        icon: '🏆',
        title: 'Ligák',
        text: 'Az oldalsáv „Ligák” gombjával játékonként egy ligát hozhattok létre. Felvehettek játékosokat teljes névvel, becenévvel és e-mail címmel, és alkalmanként rögzíthetitek a megjelenést, a győzelmeket, döntetleneket, vereségeket és a bónuszpontokat. A pontokat a liga pontozása alapján a rendszer számolja.',
      },
      {
        icon: '👀',
        title: 'Előnézet és publikálás',
        text: 'A játékosok csak a nyilvános ranglistát látják (/liga), azon is csak a becenevet és a pontot. A ranglista csak az „Előnézet és publikálás” gombbal frissül; az előnézet pontosan azt mutatja, ami kikerül, a sor végén azzal, hogy ki hány pontot kapott az előző publikálás óta.',
      },
      {
        icon: '🔐',
        title: 'Külön jog az előrendeléshez és a ligához',
        text: 'Az Előrendelés és a Ligák modult csak az használhatja, akinek a tulajdonos engedélyt ad (Felhasználók, Jogosultságok). Ott is csak a saját játékait kezelheti. Az előrendeléseknél játékonként is letölthető Excel.',
      },
    ],
  },
  {
    id: '2026-10-14-2',
    date: '2026. október 14.',
    title: 'Előrendelés: mennyiség és limit',
    items: [
      {
        icon: '🔢',
        title: 'Elérhető mennyiség és személyenkénti limit',
        text: 'Termék felvételekor megadhatjátok, összesen hány darab rendelhető elő. Ez nem kötelező. Ha betelik, a termék „Elfogyott” jelzést kap. A személyenkénti limitet kötelező megadni, a 0 korlátlant jelent. A limitnél az azonos e-mail cím és az azonos telefonszám is egy vásárlónak számít. A korábban felvett termékeknél a limit szerkesztéssel állítható be, addig korlátlan.',
      },
    ],
  },
  {
    id: '2026-10-14',
    date: '2026. október 14.',
    title: 'Előrendelések',
    items: [
      {
        icon: '🛒',
        title: 'Előrendelési feliratkozás',
        text: 'Az oldalsáv „Előrendelések” gombjával játékonként vehettek fel előrendelhető termékeket és kiegészítőket. A vásárlók a /elorendeles oldalon iratkozhatnak fel névvel, e-mail címmel, telefonszámmal és darabszámmal. Egy termék „Link másolása” gombja olyan linket ad, amely csak azt a terméket mutatja, így egy-egy meghirdetéshez is használható.',
      },
      {
        icon: '📄',
        title: 'Jelentkezők és Excel',
        text: 'A beérkezett jelentkezéseket termékenként a „Jelentkezők” gombbal nézhetitek meg, vagy letölthetitek Excelben. Az Excel első lapja termékenként összesíti a darabszámokat. Lezárás után a termék nem látszik a nyilvános oldalon, de a jelentkezések megmaradnak. Mindenki csak az általa kezelt játékok termékeit látja.',
      },
    ],
  },
  {
    id: '2026-10-11',
    date: '2026. október 11.',
    title: 'Decklist jelölés és mai program',
    items: [
      {
        icon: '🃏',
        title: 'Decklist leadásának jelölése',
        text: 'A „Jelentkezők” ablakban és a mobilos check-in nézetben a megjelenés mellett azt is jelölhetitek, hogy a játékos leadta-e a decklistet (✓) vagy nem (✗). Újrakattintással a jelölés visszavonható. Ez csak az admin felületen látszik.',
      },
      {
        icon: '📅',
        title: 'Mai program a nyilvános naptárban',
        text: 'A nyilvános naptár alján külön blokk mutatja az adott helyszín aznapi eseményeit kezdési idő szerint.',
      },
    ],
  },
  {
    id: '2026-10-09-3',
    date: '2026. október 9.',
    title: 'Nyitvatartás figyelése',
    items: [
      {
        icon: '🕒',
        title: 'Figyelmeztetés nyitvatartáson kívüli időpontra',
        text: 'Az esemény űrlap és a generátor szól, ha egy esemény nyitás előtt vagy a nyitás utáni fél órán belül kezdődne, illetve ha a bolt aznap zárva van vagy már bezárt. A mentés így is lehetséges, csak megerősítést kér. Egyelőre Debrecen és a JátékCéh nyitvatartását figyeli.',
      },
    ],
  },
  {
    id: '2026-10-09-2',
    date: '2026. október 9.',
    title: 'Statisztika, mobilos check-in és kényelmi funkciók',
    items: [
      {
        icon: '📊',
        title: 'Statisztika oldal',
        text: 'Az oldalsáv „Statisztika” gombjával megnézhetitek a check-in adatokat: a megjelenési arányt, a havi részvételt, a játékonkénti bontást és a legaktívabb játékosokat. Mindenki csak az általa kezelt játékok adatait látja.',
      },
      {
        icon: '📱',
        title: 'Mobilos check-in',
        text: 'Az oldalsáv „Check-in” gombjával vagy az eseménykártya telefon ikonjával telefonra szabott nézet nyílik: nagy gombok, névkeresés és szűrés a még nem jelölt játékosokra. A helyszínen jelentkezőket is fel lehet itt venni.',
      },
      {
        icon: '🧙',
        title: 'Általam tartott események',
        text: 'Az oldalsáv „Általam tartott” gombjával csak azokat az eseményeket látjátok, amelyeknél ti vagytok a szervezők. A kereső a szervezők nevére is talál.',
      },
      {
        icon: '⚠️',
        title: 'Ütközés figyelmeztetés',
        text: 'Ha egy szervező ugyanabban az időben két eseményt is tartana, az űrlap jelzi, és mentés előtt rákérdez.',
      },
      {
        icon: '📋',
        title: 'Esemény másolása',
        text: 'Az eseménykártya másolás gombjával ugyanazokkal az adatokkal hozhattok létre új eseményt, csak az időpontot kell megadni.',
      },
    ],
  },
  {
    id: '2026-10-09',
    date: '2026. október 9.',
    title: 'Ki tartja az eseményt?',
    items: [
      {
        icon: '🧙',
        title: 'Szervezők az eseményeknél',
        text: 'Az esemény létrehozásakor és szerkesztésekor megadhatjátok, ki tartja az eseményt, akár több szervezőt is. Azok közül lehet választani, akik az adott játékot kezelhetik. A mező nem kötelező, és csak az admin felületen látszik, a látogatók nem látják.',
      },
    ],
  },
  {
    id: '2026-10-08',
    date: '2026. október 8.',
    title: 'Szett megjelenések és különleges események',
    items: [
      {
        icon: '🚀',
        title: 'Új eseménytípusok',
        text: 'Az esemény űrlapon kiválaszthatjátok az esemény típusát: Verseny, Szett megjelenés, Expo vagy Különleges esemény. A nem verseny típusú események színes, fénylő megjelenést kapnak a naptárban, és mindig elöl jelennek meg, így zsúfolt napokon sem sikkadnak el.',
      },
      {
        icon: '🔗',
        title: 'Megosztás az admin felületen',
        text: 'Az eseménykártyákon a megosztás ikonra kattintva az esemény linkje azonnal a vágólapra kerül.',
      },
      {
        icon: '📅',
        title: 'Hónaponkénti lapozás',
        text: 'Az admin felület egyszerre egy hónap eseményeit mutatja. Az év- és hónapválasztóval 2026-tól bármelyik hónapra ugorhattok, a „Saját játékaim” gombbal pedig egy kattintással a saját játékaitokra szűrhettek.',
      },
    ],
  },
  {
    id: '2026-10-07-2',
    date: '2026. október 7.',
    title: 'Versenyzők felvétele',
    items: [
      {
        icon: '➕',
        title: 'Versenyző hozzáadása',
        text: 'A „Jelentkezők” ablak tetején közvetlenül felvehettek versenyzőt, pl. ha a helyszínen vagy telefonon jelentkezik. Az e-mail cím nem kötelező, és lezárt jelentkezésnél is működik. Ha az esemény betelt, várólistára kerül, vagy bejelölhetitek, hogy létszámon felül is aktív legyen. A „Megjelent” jelölővel a check-in is azonnal megtörténik.',
      },
      {
        icon: '👀',
        title: 'Jelentkezési oldal megtekintése',
        text: 'Az eseménykártyákon és a „Jelentkezők” ablakban egy gombbal megnyithatjátok a jelentkezési oldalt úgy, ahogy a játékosok látják.',
      },
    ],
  },
  {
    id: '2026-10-07',
    date: '2026. október 7.',
    title: 'Nagy frissítés',
    items: [
      {
        icon: '🖥️',
        title: 'Új admin felület',
        text: 'A vezérlőpult most kitölti a teljes képernyőt. Bal oldalon a műveletek, a szűrők és egy rövid statisztika, jobbra az események napokra csoportosítva. A múltbeli események alapból rejtve vannak, a „Múltbeli események mutatása” kapcsolóval jeleníthetők meg.',
      },
      {
        icon: '📝',
        title: 'Új jelentkezési oldal',
        text: 'A jelentkezés külön, a játékhoz illő oldalon történik. A játékosok felhasználónevet, teljes nevet és e-mail címet adnak meg. Nyilvánosan csak a felhasználónév látszik, a teljes nevet és az e-mail címet csak ti látjátok a „Jelentkezők” ablakban.',
      },
      {
        icon: '✅',
        title: 'Check-in a helyszínen',
        text: 'A „Jelentkezők” ablakban ✓ / ✗ gombbal jelölhetitek, ki jelent meg. Minden név alatt látszik, hányszor nem jött el az illető eddig (pl. „Nem jött el: 3 / 10 alkalom”).',
      },
      {
        icon: '⏫',
        title: 'Automatikus várólista',
        text: 'Ha valaki leiratkozik, ti töröltök egy jelentkezőt, vagy megemelitek a létszámot, a várólista első embere automatikusan aktív lesz. Ez bekerül a tevékenységnaplóba is.',
      },
      {
        icon: '🔗',
        title: 'Megosztható eseménylink',
        text: 'Minden eseménynek saját oldala van. A „Megosztás” gombbal a link Facebookon vagy Discordon előnézeti képpel jelenik meg.',
      },
      {
        icon: '🛒',
        title: 'Naptár a webshopban',
        text: 'A naptár beágyazható a webshopba, a jelentkezés is ott, a webshop oldalán belül működik.',
      },
      {
        icon: '🔒',
        title: 'Biztonság',
        text: 'A műveletek csak akkor írnak ki sikert, ha tényleg elmentődtek. Ha valakinek megváltozik vagy megszűnik a jogosultsága, az azonnal érvényes, nem csak a következő belépéskor.',
      },
      {
        icon: '🎮',
        title: 'Játékonkénti jogosultság',
        text: 'A „Szervezők” ablakban beállíthatod, melyik szervező milyen játékok eseményeit kezelheti. A többi eseményt ők is látják, de „Csak megtekintés” módban, és a jelentkezőiket sem látják.',
        ownerOnly: true,
      },
      {
        icon: '💾',
        title: 'Mentések és tiltás',
        text: 'A „Teljes adatbázis mentés” most tényleg mindent lement, a szűrt export külön gomb. A „Jelentkezők” ablakból egy kattintással feketelistára tehetsz valakit, az indoklás automatikusan kitöltődik.',
        ownerOnly: true,
      },
    ],
  },
];

export const LATEST_CHANGELOG_ID = CHANGELOG[0]?.id || null;
export const isValidChangelogId = (id) => CHANGELOG.some(r => r.id === id);

// Azok a kiadások, amiket a felhasználó még nem látott (a legújabb elöl).
// Aki még semmit nem jelölt meg (pl. új szervező), annak csak a legutóbbi jelenik meg, nem a teljes előzmény.
export function unseenReleases(lastSeenId) {
  if (!lastSeenId) return CHANGELOG.slice(0, 1);
  return CHANGELOG.filter(r => r.id > lastSeenId);
}
