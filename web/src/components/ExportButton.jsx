import { useState } from 'react';

export default function ExportButton({ onExport, label = 'Xuất Excel' }) {
  const [busy, setBusy] = useState(false);
  const click = async () => {
    setBusy(true);
    try {
      await onExport();
    } catch (e) {
      console.error(e);
      alert(`Xuất Excel thất bại: ${e.message}`);
    }
    setBusy(false);
  };
  return (
    <button onClick={click} disabled={busy} className="btn btn-outline" title="Tải file Excel">
      {busy ? 'Đang xuất…' : `⬇ ${label}`}
    </button>
  );
}
