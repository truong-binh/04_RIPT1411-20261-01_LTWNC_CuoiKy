const TONES = [
  'bg-blue-50 text-blue-600 ring-blue-100',
  'bg-slate-50 text-slate-600 ring-slate-200',
  'bg-indigo-50 text-indigo-600 ring-indigo-100',
  'bg-cyan-50 text-cyan-600 ring-cyan-100',
  'bg-violet-50 text-violet-600 ring-violet-100',
];

export default function PersonIcon({ identity, size = 36 }) {
  const hash = Array.from(String(identity || '')).reduce((n, c) => n + c.charCodeAt(0), 0);
  return (
    <span aria-hidden="true" className={`shrink-0 rounded-full ring-1 flex items-center justify-center ${TONES[hash % TONES.length]}`}
      style={{ width: size, height: size }}>
      <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 24 24" fill="none" focusable="false">
        <circle cx="12" cy="12" r="9" fill="currentColor" />
        <circle cx="12" cy="9" r="2.7" fill="white" />
        <path d="M6.8 17a5.3 5.3 0 0 1 10.4 0 7 7 0 0 1-10.4 0Z" fill="white" />
      </svg>
    </span>
  );
}
