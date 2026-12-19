export function Arrow({ ne = false }) {
  return <span className={ne ? 'tv-arrow tv-arrow-ne' : 'tv-arrow'} aria-hidden="true">{ne ? '↗' : '›'}</span>;
}

export function LinkText({ children, ne = false }) {
  return <><span className="tv-ul">{children}</span>{'\u00a0'}<Arrow ne={ne} /></>;
}

export function ArrowLabel({ text }) {
  const m = String(text).match(/^(.*?)\s*([›↗→])$/s);
  if (!m) return text;
  return <LinkText ne={m[2] === '↗'}>{m[1]}</LinkText>;
}
