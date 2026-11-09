import { Link } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import Avatar from '../components/Avatar';
import ExportButton from '../components/ExportButton';
import MonthPicker from '../components/MonthPicker';
import { exportExcel } from '../utils/exportExcel';
import { ADJ_KINDS } from '../components/AdjustmentsModal';
import { formatVND } from '../utils/format';
import usePersistentState from '../utils/usePersistentState';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const isPlus = (r) => r.kind === 'bonus' || r.kind === 'arrears_plus';
const join = (...a) => a.filter(Boolean).join(' / ');

const ADJ_COLS = [
  { key: 'employee', label: 'Nhân sự', get: (r) => r.full_name || r.employee_code },
  { key: 'kind', label: 'Loại', get: (r) => ADJ_KINDS[r.kind] },
  { key: 'name', label: 'Khoản / lý do' },
  { key: 'amount', label: 'Số tiền', type: 'num', get: (r) => (isPlus(r) ? 1 : -1) * (Number(r.amount) || 0) },
  { key: 'created_by', label: 'Người nhập' },
];
const EBITDA_COLS = [
  { key: 'full_name', label: 'Nhân sự' },
  { key: 'company', label: 'Công ty / Phòng', get: (r) => join(r.company, r.department) },
  { key: 'role', label: 'Chức vụ' },
  { key: 'bonus', label: 'Thưởng', type: 'num' },
  { key: 'deduction', label: 'Khấu trừ', type: 'num' },
  { key: 'final_bonus', label: 'Thực thưởng', type: 'num' },
];
const ARREARS_COLS = [
  { key: 'full_name', label: 'Nhân sự' },
  { key: 'position', label: 'Vị trí / Phòng ban', get: (r) => join(r.position, r.department) },
  { key: 'amount_shortage', label: 'Truy thu thiếu (−)', type: 'num' },
  { key: 'amount_excess', label: 'Hoàn trả thừa (+)', type: 'num' },
  { key: 'note', label: 'Nội dung' },
];

function curMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function Bonuses() {
  const [tab, setTab] = usePersistentState('bonus_tab', 'adjust');
  const [MONTH, setMonth] = usePersistentState('bonus_month', curMonth());
  const adjust = useFetch(() => api.payrollAdjustments(MONTH), [MONTH]);
  const ebitda = useFetch(() => api.hrEbitda(MONTH), [MONTH]);
  const arrears = useFetch(() => api.hrArrears(MONTH), [MONTH]);
  const tAdj = useTableView('bonuses-adjust', adjust.data, ADJ_COLS);
  const tEbitda = useTableView('bonuses-ebitda', ebitda.data, EBITDA_COLS);
  const tArrears = useTableView('bonuses-arrears', arrears.data, ARREARS_COLS);

  // Truy thu chi tiết từ Excel cũ chỉ hiện khi tháng đó có dữ liệu (nguồn chính nay là các khoản điều chỉnh kỳ lương)
  const tabs = [
    ['adjust', `Thưởng khác & điều chỉnh (${adjust.data?.length ?? '…'})`, adjust],
    ['ebitda', `Thưởng Ebitda (${ebitda.data?.length ?? '…'})`, ebitda],
    ...(arrears.data?.length ? [['arrears', `Truy thu chi tiết — Excel cũ (${arrears.data.length})`, arrears]] : []),
  ];
  const cur = tabs.find(([k]) => k === tab) || tabs[0];
  const active = cur[2];
  const tCur = { adjust: tAdj, ebitda: tEbitda, arrears: tArrears }[cur[0]];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <MonthPicker value={MONTH} onChange={setMonth} />
        <TableSearch t={tCur} />
      </div>
      <div className="flex items-center gap-1 border-b border-grid">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
              cur[0] === key
                ? 'border-brand-500 text-brand-600'
                : 'border-transparent text-ink-2 hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
        <div className="ml-auto pb-2">
          <ExportButton
            onExport={() =>
              exportExcel({
                fileName: `thuong-truy-thu-${MONTH}`,
                sheets: [
                  {
                    name: 'Điều chỉnh kỳ lương',
                    title: `THƯỞNG KHÁC & ĐIỀU CHỈNH KỲ LƯƠNG THÁNG ${MONTH.split('-').reverse().join('/')}`,
                    columns: [
                      { header: 'Mã NV', key: 'employee_code', width: 18 },
                      { header: 'Họ tên', key: 'full_name', width: 24 },
                      { header: 'Loại', key: 'kind', width: 22, value: (r) => ADJ_KINDS[r.kind] },
                      { header: 'Khoản', key: 'name', width: 24 },
                      { header: 'Số tiền', key: 'amount', width: 14, fmt: 'vnd' },
                      { header: 'Lý do / ghi chú', key: 'note', width: 32, wrap: true },
                      { header: 'Người nhập', key: 'created_by', width: 22 },
                    ],
                    rows: tAdj.rows,
                  },
                  {
                    name: 'Thưởng Ebitda',
                    title: `THƯỞNG EBITDA THÁNG ${MONTH.split('-').reverse().join('/')}`,
                    columns: [
                      { header: 'Mã NV', key: 'employee_code', width: 18 },
                      { header: 'Họ tên', key: 'full_name', width: 24 },
                      { header: 'Vị trí', key: 'position', width: 22 },
                      { header: 'Công ty', key: 'company', width: 12 },
                      { header: 'Phòng', key: 'department', width: 12 },
                      { header: 'Chức vụ', key: 'role', width: 12 },
                      { header: 'Ngày vào', key: 'join_date', width: 12, fmt: 'date' },
                      { header: 'Thưởng', key: 'bonus', width: 14, fmt: 'vnd' },
                      { header: 'Khấu trừ', key: 'deduction', width: 13, fmt: 'vnd' },
                      { header: 'Thực thưởng', key: 'final_bonus', width: 14, fmt: 'vnd' },
                    ],
                    rows: tEbitda.rows,
                    totals: ['bonus', 'deduction', 'final_bonus'],
                  },
                  {
                    name: 'Truy thu',
                    title: `TRUY THU - HỖ TRỢ THÁNG ${MONTH.split('-').reverse().join('/')}`,
                    columns: [
                      { header: 'Mã NV', key: 'employee_code', width: 18 },
                      { header: 'Họ tên', key: 'full_name', width: 24 },
                      { header: 'Vị trí', key: 'position', width: 22 },
                      { header: 'Phòng ban', key: 'department', width: 16 },
                      { header: 'Truy thu thiếu (−)', key: 'amount_shortage', width: 16, fmt: 'vnd' },
                      { header: 'Hoàn trả thừa (+)', key: 'amount_excess', width: 16, fmt: 'vnd' },
                      { header: 'Nội dung', key: 'note', width: 42, wrap: true },
                    ],
                    rows: tArrears.rows,
                    totals: ['amount_shortage', 'amount_excess'],
                  },
                ],
              })
            }
          />
        </div>
      </div>

      {active.error && <ErrorBox error={active.error} />}
      {active.loading ? (
        <Spinner />
      ) : cur[0] === 'adjust' ? (
        <AdjustTable t={tAdj} />
      ) : cur[0] === 'ebitda' ? (
        <EbitdaTable t={tEbitda} />
      ) : (
        <ArrearsTable t={tArrears} />
      )}
    </div>
  );
}

// Các khoản do người lập bảng lương nhập ở trang Tính lương (chỉ xem ở đây)
function AdjustTable({ t }) {
  const rows = t.rows;
  return (
    <div className="card overflow-hidden">
      <div className="tbl-wrap max-h-[68vh] overflow-y-auto scroll-thin">
        <table className="tbl">
          <thead>
            <tr>
              <Th t={t} k="employee">Nhân sự</Th>
              <Th t={t} k="kind">Loại</Th>
              <Th t={t} k="name">Khoản / lý do</Th>
              <Th t={t} k="amount" className="num">Số tiền</Th>
              <Th t={t} k="created_by">Người nhập</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const plus = isPlus(r);
              return (
                <tr key={r.id}>
                  <td>
                    <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="flex items-center gap-2.5 group">
                      <Avatar name={r.full_name} src={r.avatar_url} />
                      <span className="min-w-0">
                        <span className="block cell-main group-hover:text-brand-600 truncate">{r.full_name || r.employee_code}</span>
                        <span className="block cell-sub">{r.employee_code}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="text-xs text-ink-2">{ADJ_KINDS[r.kind]}</td>
                  <td><div className="cell-main">{r.name}</div>{r.note && <div className="cell-sub">{r.note}</div>}</td>
                  <td className={`num tabular-nums ${plus ? '' : 'text-critical'}`}>{plus ? '+' : '−'}{formatVND(r.amount)}</td>
                  <td className="text-xs text-muted">{r.created_by || '—'}<br />{String(r.created_at).slice(0, 10)}</td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr><td colSpan={5} className="text-center text-muted py-10">Không có khoản nào trong tháng này</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-2.5 border-t border-grid text-[11px] text-muted">
        Thêm / xóa khoản tại <Link to="/payroll/run" className="text-brand-600 hover:underline">Tính lương</Link> (bấm cột Thưởng khác / Khấu trừ / Truy thu của nhân viên).
      </div>
    </div>
  );
}

function EbitdaTable({ t }) {
  const rows = t.rows;
  const total = (f) => rows.reduce((a, r) => a + (Number(r[f]) || 0), 0);
  return (
    <div className="card overflow-hidden">
      <div className="tbl-wrap max-h-[68vh] overflow-y-auto scroll-thin">
        <table className="tbl">
          <thead>
            <tr>
              <Th t={t} k="full_name">Nhân sự</Th>
              <Th t={t} k="company">Công ty / Phòng</Th>
              <Th t={t} k="role">Chức vụ</Th>
              <Th t={t} k="bonus" className="num">Thưởng</Th>
              <Th t={t} k="deduction" className="num">Khấu trừ</Th>
              <Th t={t} k="final_bonus" className="num">Thực thưởng</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="flex items-center gap-2.5 group">
                    <Avatar name={r.full_name} src={r.avatar_url} />
                    <span className="min-w-0">
                      <span className="block cell-main group-hover:text-brand-600 truncate">{r.full_name}</span>
                      <span className="block cell-sub">{r.employee_code} · {r.position || ''}</span>
                    </span>
                  </Link>
                </td>
                <td className="text-ink-2">{r.company || '—'}<div className="cell-sub">{r.department || ''}</div></td>
                <td className="text-ink-2">{r.role || '—'}</td>
                <td className="num">{formatVND(r.bonus)}</td>
                <td className="num text-critical">{formatVND(r.deduction)}</td>
                <td className="num font-bold text-brand-700">{formatVND(r.final_bonus)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={6} className="text-center text-muted py-10">Không có dữ liệu</td></tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={3}>TỔNG · {rows.length} người</td>
                <td className="num">{formatVND(total('bonus'))}</td>
                <td className="num text-critical">{formatVND(total('deduction'))}</td>
                <td className="num text-brand-700">{formatVND(total('final_bonus'))}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

function ArrearsTable({ t }) {
  const rows = t.rows;
  const total = (f) => rows.reduce((a, r) => a + (Number(r[f]) || 0), 0);
  return (
    <div className="card overflow-hidden">
      <div className="tbl-wrap max-h-[68vh] overflow-y-auto scroll-thin">
        <table className="tbl">
          <thead>
            <tr>
              <Th t={t} k="full_name">Nhân sự</Th>
              <Th t={t} k="position">Vị trí / Phòng ban</Th>
              <Th t={t} k="amount_shortage" className="num">Truy thu thiếu (−)</Th>
              <Th t={t} k="amount_excess" className="num">Hoàn trả thừa (+)</Th>
              <Th t={t} k="note">Nội dung</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="flex items-center gap-2.5 group">
                    <Avatar name={r.full_name} src={r.avatar_url} />
                    <span className="min-w-0">
                      <span className="block cell-main group-hover:text-brand-600 truncate">{r.full_name}</span>
                      <span className="block cell-sub">{r.employee_code}</span>
                    </span>
                  </Link>
                </td>
                <td className="text-ink-2">{r.position || '—'}<div className="cell-sub">{r.department || ''}</div></td>
                <td className="num text-critical">{formatVND(r.amount_shortage)}</td>
                <td className="num" style={{ color: 'var(--color-good)' }}>{formatVND(r.amount_excess)}</td>
                <td className="text-ink-2 max-w-[320px] truncate">{r.note || '—'}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={5} className="text-center text-muted py-10">Không có dữ liệu</td></tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={2}>TỔNG · {rows.length} khoản</td>
                <td className="num text-critical">{formatVND(total('amount_shortage'))}</td>
                <td className="num">{formatVND(total('amount_excess'))}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
