"use client";
import { useEffect } from 'react';

const OUTSIDE = /^\/(fiok|api\/fiok)(\/|$)/;

export default function FrameEscape() {
  useEffect(() => {
    if (window.self === window.top) return undefined;
    const onClick = (e) => {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!a || (a.target && a.target !== '_self')) return;
      const u = new URL(a.getAttribute('href'), window.location.href);
      if (u.origin === window.location.origin && OUTSIDE.test(u.pathname)) a.target = '_top';
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
