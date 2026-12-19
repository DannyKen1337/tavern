"use client";
import { useEffect, useRef, useState } from 'react';
import { TOAST_EVENT, TOAST_MS } from '@/lib/toast';

const LEAVE_MS = 150;

export default function Toaster() {
  const layer = useRef(null);
  const [item, setItem] = useState(null);

  useEffect(() => {
    let hideTimer = 0, dropTimer = 0, seq = 0;
    const show = (ev) => {
      clearTimeout(hideTimer);
      clearTimeout(dropTimer);
      const el = layer.current;
      if (el?.showPopover && el.isConnected) {
        if (el.matches(':popover-open')) el.hidePopover();
        el.showPopover();
      }
      seq += 1;
      const id = seq;
      setItem({ id, text: ev.detail.text, leaving: false });
      hideTimer = setTimeout(() => {
        setItem(cur => (cur?.id === id ? { ...cur, leaving: true } : cur));
        dropTimer = setTimeout(() => setItem(cur => (cur?.id === id ? null : cur)), LEAVE_MS);
      }, TOAST_MS);
    };
    window.addEventListener(TOAST_EVENT, show);
    return () => { window.removeEventListener(TOAST_EVENT, show); clearTimeout(hideTimer); clearTimeout(dropTimer); };
  }, []);

  return (
    <div ref={layer} className="tv-toast-layer" popover="manual" role="status" aria-live="polite" data-toast-reteg>
      {item && (
        <p key={item.id} className="tv-toast" data-leaving={item.leaving ? '' : undefined} data-toast>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" /></svg>
          <span>{item.text}</span>
        </p>
      )}
    </div>
  );
}
