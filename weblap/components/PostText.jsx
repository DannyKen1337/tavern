"use client";
import { Fragment, useEffect, useRef, useState } from 'react';
import s from '@/weblap/fooldal.module.css';

export default function PostText({ id, post }) {
  const box = useRef(null);
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(post.long);

  useEffect(() => {
    const el = box.current;
    if (!el || open) return undefined;
    const check = () => setClipped(post.tags.length > 0 || el.scrollHeight > el.clientHeight + 1);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, post.tags.length]);

  return (
    <div className={s.socialBody}>
      <div id={id} ref={box} className={s.socialText} data-nyitva={open ? '' : undefined} data-poszt-szoveg>
        {post.paragraphs.map((para, i) => (
          <p key={i}>
            {para.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {line.map((part, k) => (part.href
                  ? <a key={k} className={s.socialUrl} href={part.href} target="_blank" rel="noopener noreferrer nofollow ugc" title={part.href}>{part.label}</a>
                  : <Fragment key={k}>{part.text}</Fragment>))}
              </Fragment>
            ))}
          </p>
        ))}
        {open && post.tags.length > 0 && <p className={s.socialTags} data-hashtagek>{post.tags.join(' ')}</p>}
      </div>
      {clipped && (
        <button type="button" className={s.socialMore} aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)} data-tovabb>
          {open ? 'Kevesebb' : 'Tovább olvasom'}
        </button>
      )}
    </div>
  );
}
