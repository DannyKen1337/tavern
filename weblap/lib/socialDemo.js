import { withBase } from './basePath.js';

const PAGES = {
  debrecen: 'https://www.facebook.com/taverndebrecen',
  jatekceh: 'https://www.facebook.com/jatekceh',
  miskolc: 'https://www.facebook.com/tavernmiskolc',
};

const AVATARS = {
  debrecen: '/tavern-icon-192.png',
  jatekceh: withBase('/photos/jatekceh-logo.webp'),
  miskolc: '/tavern-icon-192.png',
};

const photo = (name) => withBase(`/photos/${name}`);

const POSTS = [
  {
    store: 'debrecen',
    hours: 3,
    images: ['verseny.webp'],
    text: '🔥 ONE PIECE STORE TOURNAMENT – SZOMBATON! 🔥\n\n\n\nSzombaton 16:30-tól One Piece Store Tournament a Tavern Debrecenben! A nevezés a helyszínen 3000 Ft, a díjazás a létszámtól függ, az első három helyezett promó lapot kap, és mindenki visz haza egy Don!! kártyát.\n\n\nA regisztráció a Bandai TCG+ appban kötelező: https://www.bandai-tcg-plus.com/event/123456?utm_source=facebook&utm_medium=post.\n\nA regisztráció 16:00-kor zárul, kérünk, érkezz időben, mert a párosítás pontosan indul.\n\n\n#OnePieceCardGame #OPTCG #TavernDebrecen #StoreTournament #Debrecen #TCG #OnePiece #Bandai',
  },
  {
    store: 'miskolc',
    hours: 9,
    images: ['pakli-bontas.webp', 'klub-asztal.webp', 'bolt-asztalok.webp'],
    text: 'Megérkezett a Mega Evolution! ⚡ Booster box, ETB és a különleges kollekciók is a pultnál várnak.\n\nAki előrendelte, péntek estig veheti át, utána a maradék darabok szabad eladásba kerülnek. Ha kérdésed van, írj nekünk üzenetben!\n\n#Pokemon #PokemonTCG #MegaEvolution #TavernMiskolc',
  },
  {
    store: 'debrecen',
    hours: 26,
    images: [],
    text: 'Kedd esti Commander: hozd a paklid, van hely bőven! Kezdés 18:00.',
  },
  {
    store: 'jatekceh',
    hours: 30,
    images: ['jatekceh_storefront.webp'],
    text: 'Ünnepi nyitvatartás: december 24–26. zárva, 27-től a megszokott rendben várunk.\n\n\nBoldog karácsonyt mindenkinek! 🎄',
  },
  {
    store: 'miskolc',
    hours: 50,
    images: [],
    text: 'Riftbound Nexus Night jövő héten, a részletek hamarosan. Kövessétek az oldalt! https://riftbound.leagueoflegends.com/hu-hu/',
  },
  {
    store: 'jatekceh',
    hours: 74,
    images: ['csapat.webp'],
    text: 'Köszönjük mindenkinek a hétvégi Flesh and Blood Armoryt! 18-an voltatok, ez rekord. 🙌 A következő forduló jövő szombaton 14:00-kor, a nevezés 2500 Ft.\n\nAz eredmények és a fotók hamarosan felkerülnek.\n\n#FleshAndBlood #FaBTCG #JátékCéh',
  },
  {
    store: 'debrecen',
    hours: 98,
    images: ['klub-asztal.webp'],
    text: 'Új asztalok a játéktérben! Mostantól 48 hely vár a versenyeken és a klubnapokon.',
  },
];

export function demoFacebookPosts(now = Date.now()) {
  return POSTS.map((p, i) => {
    const images = p.images.map(photo);
    return {
      source: 'facebook',
      store: p.store,
      avatar: AVATARS[p.store],
      id: `demo_${i + 1}`,
      parentId: null,
      text: p.text,
      image: images[0] || null,
      images,
      url: PAGES[p.store],
      date: new Date(now - p.hours * 3600000).toISOString(),
    };
  });
}
