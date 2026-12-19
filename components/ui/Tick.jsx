export default function Tick({ className = '' }) {
  return (
    <svg className={`tv-tick ${className}`} viewBox="0 0 22 22" aria-hidden="true">
      <rect className="tv-tick-box" x="1" y="1" width="20" height="20" rx="6" />
      <rect className="tv-tick-fill" x="1" y="1" width="20" height="20" rx="6" />
      <path className="tv-tick-mark" d="M6.5 11.5l3 3 6-7" pathLength="1" />
    </svg>
  );
}
