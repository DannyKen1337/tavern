import { postDate } from '@/weblap/lib/posts';
import { tidyPost } from '@/weblap/lib/postText';
import PostText from '@/weblap/components/PostText';
import s from '@/weblap/fooldal.module.css';
import { ArrowLabel } from '@/components/ui/LinkText';

// Egy Facebookról / Instagramról behúzott poszt a főoldal Hírek részében, a közösségi oldalak megszokott formájában:
// fejléc (a bolt profilképe, neve, forrás, dátum), a szöveg (hosszúnál levágva) és a képek (1 kép nagyban; 2: két
// oszlop; 3: egy nagy és kettő; 4 vagy több: 2 × 2, az utolsón „+N”). Az egész kártya az eredeti posztra visz.
// big: a legfrissebb poszt nagyban (gépen a kép balra, a szöveg jobbra).
// post: { key, source, who, avatar, date, text, images, url } (avatar: az oldal profilképe; nélküle a bolt betűje)
const ICONS = {
  facebook: <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 21v-7.5H16l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3z" /></svg>,
  instagram: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="17.3" cy="6.7" r="1.1" fill="currentColor" /></svg>,
};
const NAMES = { facebook: 'Facebook', instagram: 'Instagram' };

export function StoreAvatar({ who, avatar, className = '' }) {
  return (
    <span className={`${s.socialAvatar} ${className}`} aria-hidden="true">
      {(who || 'T').replace(/^Tavern /, '')[0]}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {avatar && <img src={avatar} alt="" width={48} height={48} decoding="async" referrerPolicy="no-referrer" data-profilkep />}
    </span>
  );
}

export default function SocialPost({ post: p, big = false }) {
  const images = (p.images?.length ? p.images : p.image ? [p.image] : []).slice(0, 10);
  const shown = images.slice(0, big ? 3 : 4);
  const more = images.length - shown.length;
  const text = tidyPost(p.text);
  return (
    <article className={`${s.social} ${big ? s.socialBig : ''}`} data-poszt={p.source} data-kepek={images.length} data-nagy={big ? '' : undefined} data-reveal>
      <header className={s.socialHead}>
        <StoreAvatar who={p.who} avatar={p.avatar} />
        <span className={s.socialWho}>
          <b>{p.who}</b>
          <small><span className={s.socialIcon}>{ICONS[p.source]}</span>{NAMES[p.source]} · <time dateTime={p.date}>{postDate(p.date)}</time></small>
        </span>
      </header>
      {text.paragraphs.length > 0 && <PostText id={`poszt-${String(p.key || p.id || '').replace(/[^\w-]/g, '')}`} post={text} />}
      {shown.length > 0 && (
        <div className={s.socialPics} data-db={shown.length}>
          {shown.map((src, i) => (
            <span key={i} className={s.socialPic}>
              {/* Külső képek (Facebook, Instagram): méretük ismeretlen, ezért sima img, levágva */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
              {i === shown.length - 1 && more > 0 && <b className={s.socialPlus}>+{more}</b>}
            </span>
          ))}
        </div>
      )}
      {/* a link az egész kártyát lefedi (::after), így bárhol rá lehet kattintani */}
      {p.url
        ? <a className={s.socialGo} href={p.url} target="_blank" rel="noopener noreferrer"><ArrowLabel text={`Megnézem a ${NAMES[p.source]}on ↗`} /></a>
        : <span className={s.socialGo}>{NAMES[p.source]}</span>}
    </article>
  );
}
