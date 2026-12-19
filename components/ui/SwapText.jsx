"use client";
import { useState } from 'react';

export default function SwapText({ text, sizes = [] }) {
  const [state, setState] = useState({ text, was: null, n: 0 });
  if (state.text !== text) setState({ text, was: state.text, n: state.n + 1 });
  const size = [text, ...sizes].reduce((a, b) => (String(b).length > String(a).length ? b : a), '');
  return (
    <span className="tv-swap" data-size={size}>
      <span key={`n${state.n}`} className="tv-swap-now" data-anim={state.n ? '' : undefined}>{text}</span>
      {state.was !== null && <span key={`w${state.n}`} className="tv-swap-was" aria-hidden="true" data-was={state.was} onAnimationEnd={() => setState(cur => ({ ...cur, was: null }))} />}
    </span>
  );
}
