import Icon from './Icon';
const TONES = {
  blue: { '--stat-wash': 'var(--color-brand-50)', '--stat-color': 'var(--color-brand-600)' },
  green: { '--stat-wash': 'var(--color-stat-green-wash)', '--stat-color': 'var(--color-good)' },
  purple: { '--stat-wash': 'var(--color-stat-purple-wash)', '--stat-color': 'var(--color-chart-purple)' },
  amber: { '--stat-wash': 'var(--color-stat-amber-wash)', '--stat-color': 'var(--color-warning)' },
};

export default function StatCard({ label, value, sub, accent = false, icon, tone = 'blue' }) {
  return (
    <div className="card stat-card px-5 py-4 relative overflow-hidden" style={TONES[tone] || TONES.blue}>
      {icon && (
        <span className="absolute -top-1 right-2 text-[52px] leading-none opacity-[0.07] select-none pointer-events-none">
          <Icon name={icon} size={52} />
        </span>
      )}
      <div className="relative">
        <div className="flex items-center gap-2">
          <span className="stat-icon w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0"><Icon name={icon} /></span>
          <div className="text-xs font-medium text-muted">{label}</div>
        </div>
        <div className={`mt-2.5 text-[26px] leading-7 font-bold tracking-tight tabular-nums truncate ${accent ? 'text-brand-600' : 'text-ink'}`}>
          {value}
        </div>
        {sub && <div className="mt-1 text-[11px] text-muted truncate">{sub}</div>}
      </div>
    </div>
  );
}
