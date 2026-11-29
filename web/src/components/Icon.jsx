// Shared outline icons: inherit the surrounding color and stay crisp at any size.
const paths = {
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  user: 'M20 21v-2a7 7 0 0 0-14 0v2 M17 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  'user-plus': 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M20 7v6 M17 10h6',
  'user-circle': 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M5 19a7 7 0 0 1 14 0',
  dollar: 'M12 2v20 M17 5H9a4 4 0 0 0 0 8h6a3 3 0 0 1 0 6H6',
  briefcase: 'M3 7h18v14H3z M8 7V3h8v4 M3 12a25 25 0 0 0 18 0 M10 12v3h4v-3',
  building: 'M4 21V7h6V3h10v18 M2 21h20 M7 11h0 M7 15h0 M14 7h2 M14 11h2 M14 15h2 M11 21v-3h4v3',
  changes: 'M3 7h14l-4-4 M17 7l-4 4 M21 17H7l4-4 M7 17l4 4',
  chart: 'M4 3v18h17 M8 16v-5 M13 16V7 M18 16v-8',
  calendar: 'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2 M8 14h2 M14 14h2 M8 18h2',
  clipboard: 'M9 4H5v17h14V4h-4 M9 2h6v5H9z M8 12h8 M8 16h5',
  wallet: 'M20 8V5H4a2 2 0 0 1 0-4h14v4 M4 5a2 2 0 0 0-2 2v13h18V8H4 M20 12h-6v5h6 M17 14.5h0',
  money: 'M2 5h20v14H2z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M5 9h0 M19 15h0',
  receipt: 'M4 3l2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2v18l-2-2-2 2-2-2-2 2-2-2-2 2-2-2-2 2z M8 9h8 M8 13h8 M8 17h4',
  bank: 'M2 9l10-6 10 6H2z M4 21h16 M6 10v7 M12 10v7 M18 10v7 M3 18h18',
  calculator: 'M5 2h14v20H5z M8 5h8v4H8z M8 13h0 M12 13h0 M16 13h0 M8 17h0 M12 17h0 M16 17h0',
  gift: 'M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8H7a3 3 0 1 1 3-3l2 3 M12 8h5a3 3 0 1 0-3-3l-2 3',
  grades: 'M3 17l14-14 4 4L7 21z M7 13l3 3 M11 9l3 3 M15 5l3 3',
  shield: 'M12 2l9 4v6c0 6-9 10-9 10S3 18 3 12V6z M8 12l3 3 5-6',
  search: 'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  chevron: 'M9 5l7 7-7 7',
  logout: 'M9 3H3v18h6 M9 12h13 M17 7l5 5-5 5',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 6v6l4 2',
  check: 'M5 12l4 4L19 6',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  tag: 'M3 3h8l10 10-8 8L3 11z M7 7h0',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',
  upload: 'M12 16V4 M7 9l5-5 5 5 M4 16v5h16v-5',
  refresh: 'M20 7a9 9 0 0 0-15-2L2 8 M2 3v5h5 M4 17a9 9 0 0 0 15 2l3-3 M17 16h5v5',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  graduate: 'M2 8l10-5 10 5-10 5z M6 10v7c4 3 8 3 12 0v-7 M22 8v9',
  plus: 'M12 5v14 M5 12h14',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  'eye-off': 'M3 3l18 18 M10.6 5.1A11 11 0 0 1 12 5c6 0 10 7 10 7a19 19 0 0 1-3 3.8 M6.1 6.1A22 22 0 0 0 2 12s4 7 10 7a12 12 0 0 0 5.9-1.9 M9.9 9.9a3 3 0 0 0 4.2 4.2',
};

const aliases = {
  '▦': 'dashboard', '👥': 'users', '🧑': 'user', '👤': 'user', '🧑‍💼': 'user',
  '🤝': 'users', '🏢': 'building', '🔀': 'changes', '📊': 'chart', '🌴': 'calendar',
  '📝': 'clipboard', '💰': 'wallet', '🗓️': 'calendar', '🧮': 'calculator', '💵': 'money',
  '🎁': 'gift', '📐': 'grades', '📜': 'receipt', '🔐': 'shield', '🔍': 'search',
  '🧾': 'receipt', '🏦': 'bank', '⏳': 'clock', '🎉': 'users', '⭐': 'star',
  '🏷️': 'tag', '🚪': 'logout', '↩️': 'refresh', '✅': 'check', '🎓': 'graduate',
  '📑': 'receipt', '📄': 'receipt', '📋': 'clipboard', '🔄': 'refresh',
  '⬆': 'upload', '📤': 'upload', '🔗': 'link', '➕': 'plus', '👨‍👩‍👧': 'users',
};

export default function Icon({ name, size = 18, className = '' }) {
  const path = paths[aliases[name] || name];
  if (!path) return <span aria-hidden="true" className={className}>{name}</span>;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false" className={`inline-block shrink-0 ${className}`}>
      <path d={path} />
    </svg>
  );
}
