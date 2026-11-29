import { formatVND, formatNumber } from '../utils/format';

// Quy tắc chờ xác nhận (mục 10 tài liệu yêu cầu) — mã do engine BE trả về trong calc_detail.pending
export const PENDING_LABELS = {
  standard_split: 'Công chuẩn khi tháng có cả thử việc và chính thức (câu 4)',
  probation_lunch: 'Ăn trưa của NV thử việc (câu 3)',
  probation_rate_on_allowance: 'Phụ cấp NV thử việc có nhân tỷ lệ thử việc không (câu 3)',
  probation_tax: 'Khấu trừ thuế 10% NV thử việc (câu 6)',
  kpi_over_100: 'KPI vượt 100% — chưa tính phần vượt (câu 1)',
  kpi_sales_format: 'Định dạng KPI Ecom/TVBH là điểm hay tỷ lệ (câu 2)',
};

export const WARNING_LABELS = {
  kpi_missing: 'Chưa nhập KPI tháng này (đang tính 100% theo cách cũ)',
  kpi_import_missing: 'Kho/CSKH chưa có thưởng import tháng này',
  kpi_low_3m: 'Điểm KPI dưới 50 trong 3 tháng liên tiếp',
  ctv_no_salary: 'CTV/TTS chưa có lương cơ bản trong cơ cấu lương (và chưa có lương tháng ở trang CTV)',
};

const KPI_GROUP_VN = { BO: 'BO — theo bậc điểm', SALES: 'Ecom / Tư vấn bán hàng', IMPORT: 'Kho / CSKH — import Excel' };

const GROUPS = [
  ['income', 'Thu nhập'],
  ['deduction', 'Khấu trừ'],
  ['adjust', 'Điều chỉnh'],
];

// Diễn giải 1 dòng lương từ calc_detail (truy vết công thức, đầu vào, chính sách đã áp dụng)
export default function PayrollDetail({ row, name, onClose }) {
  const d = row.calc_detail;
  const inp = d?.inputs || {};
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div className="card w-full max-w-3xl mt-10" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-grid">
          <div>
            <div className="font-bold text-[15px]">{name}</div>
            <div className="text-xs text-muted">{row.employee_code}{row.month ? ` · Tháng ${row.month}` : ''}</div>
          </div>
          <button type="button" onClick={onClose} className="btn btn-outline !py-1">Đóng</button>
        </div>

        {!d ? (
          <div className="p-5 text-sm text-muted">
            Bản ghi cũ chưa có truy vết — tính lại tháng để xem diễn giải.
          </div>
        ) : (
          <div className="p-5 space-y-4">
            <PhaseBanner inp={inp} />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <Info label="Lương căn cứ (cơ bản / BHXH)" value={formatVND(inp.insurance_salary)} />
              <Info label="Công chuẩn tháng" value={formatNumber(inp.standard_workdays)} />
              <Info label="Cơ cấu lương dùng" value={inp.baseline_month ? `từ tháng ${fmtMonth(inp.baseline_month)}` : '—'} />
              <Info label="Người phụ thuộc" value={inp.num_dependents} />
              <Info label="BHXH / Công đoàn" value={`${inp.si_participant ? 'Có' : 'Không'} / ${inp.union_member ? 'Có' : 'Không'}`} />
              {d.kpi && <Info label="Nhóm KPI" value={KPI_GROUP_VN[d.kpi.group] || d.kpi.group} />}
              {d.kpi?.score != null && <Info label="Điểm KPI" value={d.kpi.score} />}
              {d.kpi?.applied_percent != null && <Info label="Tỷ lệ KPI áp dụng" value={`${+(d.kpi.applied_percent * 100).toFixed(2)}%`} />}
            </div>

            {d.warnings?.length > 0 && (
              <div className="rounded-lg px-4 py-2.5 text-xs border border-critical/40 text-critical">
                <b>Cảnh báo:</b> {d.warnings.map((w) => WARNING_LABELS[w] || w).join('; ')}.
              </div>
            )}

            {d.pending?.length > 0 && (
              <div className="rounded-lg px-4 py-2.5 text-xs border"
                style={{ background: 'var(--color-warning-wash)', borderColor: 'var(--color-warning)', color: 'var(--color-warning)' }}>
                <b>Chờ xác nhận:</b> dòng lương này áp dụng quy tắc chưa được chốt —{' '}
                {d.pending.map((p) => PENDING_LABELS[p] || p).join('; ')}.
              </div>
            )}

            <div className="space-y-3">
              {GROUPS.map(([g, title]) => {
                const lines = d.lines.filter((l) => l.group === g);
                if (!lines.length) return null;
                const sum = lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);
                return (
                  <div key={g} className="rounded-xl border border-grid overflow-hidden">
                    <div className="flex justify-between items-center px-4 py-2 bg-table-head text-[13px] font-semibold">
                      <span>{title}</span>
                      <span className={`tabular-nums ${g === 'deduction' ? 'text-critical' : ''}`}>{formatVND(sum)}</span>
                    </div>
                    {lines.map((l, i) => {
                      const phase = /\(thử việc\)$/.test(l.label) ? 'tv' : /\(chính thức\)$/.test(l.label) ? 'ct' : null;
                      const label = phase ? l.label.replace(/ \((thử việc|chính thức)\)$/, '') : l.label;
                      return (
                        <div key={i} className="flex items-start gap-3 px-4 py-2.5 border-t border-grid">
                          <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-medium text-ink flex items-center gap-1.5">
                              {label}
                              {phase === 'tv' && <span className="chip chip-warning">Thử việc</span>}
                              {phase === 'ct' && <span className="chip chip-good">Chính thức</span>}
                            </div>
                            {l.formula && <div className="text-xs text-ink-2 mt-0.5 leading-relaxed whitespace-normal break-words">= {l.formula}</div>}
                          </div>
                          <div className={`text-[13px] font-semibold tabular-nums shrink-0 ${g === 'deduction' ? 'text-critical' : 'text-ink'}`}>
                            {g === 'deduction' ? '− ' : ''}{formatVND(l.amount)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
              <div className="rounded-xl bg-brand-50 px-4 py-3 space-y-1 text-[13px]">
                <div className="flex justify-between"><span>Tổng thu nhập</span><b className="tabular-nums">{formatVND(row.total_income)}</b></div>
                <div className="flex justify-between text-brand-700 text-[15px]"><b>THỰC NHẬN</b><b className="tabular-nums">{formatVND(row.final_received)}</b></div>
              </div>
            </div>
            <div className="text-[11px] text-muted">
              Thực nhận = Tổng thu nhập − Khấu trừ ± Truy thu · Chính sách: {row.policy_id ? 'theo phiên bản có hiệu lực của kỳ' : 'mặc định theo tài liệu yêu cầu'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div className="rounded-lg border border-grid px-3 py-2">
      <div className="text-muted">{label}</div>
      <div className="font-semibold text-ink tabular-nums">{value}</div>
    </div>
  );
}

const fmtMonth = (m) => String(m).split('-').reverse().join('/');
const fmtDay = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');

// Ngày công tách thử việc / chính thức — nổi bật khi tháng có chuyển từ thử việc lên chính thức
function PhaseBanner({ inp }) {
  const pd = inp.paid_days || {};
  const ad = inp.actual_days || {};
  const tv = Number(pd.probation) || 0;
  const ct = Number(pd.official) || 0;
  const rate = inp.probation_rate != null ? `${+(inp.probation_rate * 100).toFixed(2)}%` : null;
  const both = tv > 0 && ct > 0;
  return (
    <div className={`rounded-xl border px-4 py-3 text-[13px] ${both ? 'border-warning bg-[var(--color-warning-wash)]' : 'border-grid'}`}>
      {both && (
        <div className="font-semibold mb-2" style={{ color: 'var(--color-warning)' }}>
          Tháng chuyển thử việc → chính thức · hết thử việc {fmtDay(inp.probation_end_date)}
        </div>
      )}
      {!both && tv > 0 && (
        <div className="font-semibold mb-2" style={{ color: 'var(--color-warning)' }}>
          Cả tháng thử việc{inp.probation_end_date ? ` (hết thử việc ${fmtDay(inp.probation_end_date)})` : ''}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        {tv > 0 && (
          <div>
            <span className="chip chip-warning">Thử việc{inp.probation_end_date ? ` · đến ${fmtDay(inp.probation_end_date)}` : ''}</span>
            <div className="mt-1 tabular-nums"><b>{formatNumber(tv)}</b> công hưởng lương · <b>{formatNumber(ad.probation)}</b> ngày đi làm thực tế</div>
            {rate && <div className="text-xs text-muted">Hưởng {rate} lương, phụ cấp, ăn trưa</div>}
          </div>
        )}
        {(ct > 0 || tv === 0) && (
          <div>
            <span className="chip chip-good">Chính thức{both ? ` · từ ${fmtDay(nextDay(inp.probation_end_date))}` : ''}</span>
            <div className="mt-1 tabular-nums"><b>{formatNumber(ct)}</b> công hưởng lương · <b>{formatNumber(ad.official)}</b> ngày đi làm thực tế</div>
            <div className="text-xs text-muted">Hưởng 100%</div>
          </div>
        )}
      </div>
    </div>
  );
}

function nextDay(d) {
  if (!d) return null;
  const t = new Date(`${String(d).slice(0, 10)}T00:00:00`);
  t.setDate(t.getDate() + 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
