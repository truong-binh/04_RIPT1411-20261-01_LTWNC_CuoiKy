export default function Spinner({ label = 'Đang tải dữ liệu…' }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted">
      <div className="w-8 h-8 border-[3px] border-grid border-t-brand-500 rounded-full animate-spin" />
      <div className="text-sm">{label}</div>
    </div>
  );
}
