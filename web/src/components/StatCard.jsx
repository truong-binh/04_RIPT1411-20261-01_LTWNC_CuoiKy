export default function StatCard({ label, value, sub, accent = false, icon }) {
  return (
    <div className="card px-5 py-4 relative overflow-hidden">
      {icon && (
        <span className="absolute -top-1 right-2 text-[52px] leading-none opacity-[0.07] select-none pointer-events-none">
          {icon}
        </span>
      )}
      <div className="relative">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center text-sm shrink-0">{icon}</span>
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
