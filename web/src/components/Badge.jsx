const TONES = {
  brand: 'chip-brand',
  gray: 'chip-gray',
  good: 'chip-good',
  warning: 'chip-warning',
  critical: 'chip-critical',
};

export default function Badge({ children, tone = 'gray' }) {
  return <span className={`chip ${TONES[tone] || TONES.gray}`}>{children}</span>;
}
