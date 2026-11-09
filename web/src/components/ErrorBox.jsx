export default function ErrorBox({ error }) {
  if (!error) return null;
  return (
    <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-5 py-4 text-sm">
      <span className="font-semibold">Lỗi:</span> {error.message || String(error)}
    </div>
  );
}
