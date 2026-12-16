import { SITE_URL, preorderUrl } from '@/lib/storeInfo';
import { getOpenPreorderProducts } from '@/lib/preorderData';
import { getPublicCalendarData } from '@/lib/publicCalendar';
import { getPublishedLeagues } from '@/lib/leagueData';
import { leagueUrl } from '@/lib/leagues';
import { getContent } from '@/weblap/lib/content';
import { getFeed } from '@/weblap/lib/posts';
import { visibleAlbums, albumSlugs } from '@/weblap/lib/albums';
import { budapestNow } from '@/weblap/lib/calendar';

// A Google-nek (és a többi keresőnek): az oldal nyilvános címei (/sitemap.xml, a robots.txt mutat rá). A főbb oldalak,
// a mai és későbbi események oldala, a kirakott hírek és a Galéria albumai. Óránként frissül; ha
// az adatbázis nem érhető el, a főbb oldalak akkor is benne vannak. Az admin, az API és a tesztkörnyezet kimarad. A ligák
// 2026-12-01 óta benne vannak (kikerültek az „árnyékból”). 2026-12-16 óta a nyitott előrendelések termékoldalai is
// (/elorendeles?termek=<id>; az áruk a termék oldalán, a Google-jelölésben: lib/storeInfo.js preorderJsonLd), az
// események áráról (nevezési díj) az eseményoldal jelölése szól.
export const revalidate = 3600;

const url = (path) => `${SITE_URL.replace(/\/$/, '')}${path}`;

export default async function sitemap() {
  const now = new Date();
  const pages = [
    { path: '/', priority: 1, changeFrequency: 'daily' },
    { path: '/naptar', priority: 0.9, changeFrequency: 'daily' },
    { path: '/elorendeles', priority: 0.8, changeFrequency: 'weekly' },
    { path: '/asztalfoglalas', priority: 0.6, changeFrequency: 'monthly' },
    { path: '/liga', priority: 0.6, changeFrequency: 'weekly' },
    { path: '/hirek', priority: 0.6, changeFrequency: 'weekly' },
    { path: '/galeria', priority: 0.6, changeFrequency: 'weekly' },
    { path: '/aszf', priority: 0.2, changeFrequency: 'yearly' },
    { path: '/adatkezeles', priority: 0.2, changeFrequency: 'yearly' },
    { path: '/impresszum', priority: 0.2, changeFrequency: 'yearly' },
  ].map(p => ({ url: url(p.path), lastModified: now, changeFrequency: p.changeFrequency, priority: p.priority }));

  const safe = (p, fallback) => p.catch((err) => { console.error('sitemap:', err?.message || err); return fallback; });
  const [calendar, content, feed, leagues, preorders] = await Promise.all([
    safe(getPublicCalendarData(), { tournaments: [] }),
    safe(getContent(), null),
    safe(getFeed(60), []),
    safe(getPublishedLeagues(), []),
    safe(getOpenPreorderProducts(), []),
  ]);

  const today = budapestNow().day;
  const events = (calendar?.tournaments || [])
    .filter(e => String(e.date || '').slice(0, 10) >= today)
    .map(e => ({ url: url(`/esemeny/${encodeURIComponent(e._id || e.id)}`), changeFrequency: 'daily', priority: 0.7 }));
  const preorderPages = (preorders || []).map(p => ({ url: preorderUrl(p), changeFrequency: 'weekly', priority: 0.6 }));
  const leaguePages = (leagues || []).map(l => ({ url: url(leagueUrl(l)), changeFrequency: 'weekly', priority: 0.5 }));
  const news = (feed || []).filter(p => p.source === 'manual' && p.id).map(p => ({ url: url(`/hirek/${p.id}`), lastModified: p.date ? new Date(p.date) : undefined, priority: 0.5 }));
  const shown = visibleAlbums(content?.albums?.albums);
  const slugs = albumSlugs(shown);
  const albums = shown.map(a => ({ url: url(`/galeria/${slugs.get(a.id)}`), priority: 0.4 }));

  return [...pages, ...events, ...preorderPages, ...leaguePages, ...news, ...albums];
}
