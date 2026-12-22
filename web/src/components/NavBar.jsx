const ICONS = {
  now: <path d="M3 10.5 12 4l9 6.5V20h-6v-6H9v6H3z" />,
  plan: <path d="M4 4h16v16H4zM4 12h8M12 4v5M12 15v5M12 12h3" />,
  trends: <path d="M4 5v14h16M7 15l4-5 3 3 5-7" />,
  energy: <path d="M13 3 5 14h6l-1 7 8-11h-6z" />,
};
const LABELS = { now: 'Now', plan: 'Plan', trends: 'Trends', energy: 'Energy' };

/**
 * The dashboard's sections: a bar within thumb's reach at the bottom of a
 * phone, a row under the title on anything wider.
 */
export default function NavBar({ view, onChange, hasPlan }) {
  return (
    <nav className="nav" aria-label="Sections">
      {Object.keys(LABELS)
        .filter((key) => key !== 'plan' || hasPlan)
        .map((key) => (
          <button
            key={key}
            type="button"
            className="nav-btn"
            aria-current={view === key ? 'page' : undefined}
            onClick={() => onChange(key)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {ICONS[key]}
            </svg>
            {LABELS[key]}
          </button>
        ))}
    </nav>
  );
}
