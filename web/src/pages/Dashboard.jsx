import Icon from '../components/Icon';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import StatCard from '../components/StatCard';
import BarList from '../components/BarList';
import Donut from '../components/Donut';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import ExportButton from '../components/ExportButton';
import { exportExcel } from '../utils/exportExcel';
import { formatVND } from '../utils/format';
import { formatDate } from '../utils/format';

const CUR_MONTH = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();

const CHANGE_ICON = {
  'CBNV mới': ['🎉', 'bg-good-wash text-good'],
  'Vào chính thức': ['⭐', 'bg-brand-50 text-brand-700'],
  'Điều chỉnh lương': ['💰', 'bg-warning-wash text-warning'],
  'Chuyển phòng ban': ['🔀', 'bg-brand-50 text-brand-700'],
  'Chuyển công ty': ['🏢', 'bg-brand-50 text-brand-700'],
  'Điều chỉnh chức danh': ['🏷️', 'bg-page text-ink-2'],
  'Nghỉ việc': ['🚪', 'bg-critical-wash text-critical'],
  'Quay lại làm việc': ['↩️', 'bg-good-wash text-good'],
};
const changeMeta = (t) => CHANGE_ICON[(t || '').split(', ')[0]] || ['•', 'bg-page text-ink-2'];

const TYPE_SEG = [
  { key: 'chinh_thuc', label: 'Chính thức', color: 'var(--color-chart-blue)' },
  { key: 'thu_viec', label: 'Thử việc', color: 'var(--color-chart-green)' },
  { key: 'ctv', label: 'Cộng tác viên', color: 'var(--color-chart-orange)' },
  { key: 'intern', label: 'Thực tập sinh', color: 'var(--color-chart-purple)' },
];

export default function Dashboard() {
  const [company, setCompany] = useState('');
  // Không truyền tháng: BE tự chọn kỳ lương gần nhất đã có lương thật
  const { data, loading, error } = useFetch(() => api.dashboard(undefined, company), [company]);
  const { data: changes } = useFetch(() => api.hrChanges({}), []);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;

  const payMonth = data.month || CUR_MONTH;
  const changesFull = (changes || []).slice(0, 8);
  const payrollHasData = (data.payroll_by_company || []).some((p) => (Number(p.value) || 0) > 0);
  const bt = data.by_type || {};
  const typeSegments = TYPE_SEG.map((s) => ({ ...s, value: bt[s.key] || 0 }));

  const nameValueCols = (header, fmt) => [
    { header, key: 'name', width: 34 },
    { header: fmt === 'vnd' ? 'Số tiền (đ)' : 'Số người', key: 'value', width: 16, fmt },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 bg-page rounded-xl p-1">
          {['', ...(data.companies || [])].map((c) => (
            <button
              key={c || 'all'}
              onClick={() => setCompany(c)}
              className={`px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors ${
                company === c ? 'bg-surface text-brand-700 shadow-sm' : 'text-ink-2 hover:text-ink'
              }`}
            >
              {c || `Tất cả (${(data.companies || []).length})`}
            </button>
          ))}
        </div>
        <div className="ml-auto">
        <ExportButton
          label="Xuất báo cáo Excel"
          onExport={() =>
            exportExcel({
              fileName: `bao-cao-tong-quan-${payMonth}`,
              sheets: [
                {
                  name: 'Tổng quan',
                  title: `BÁO CÁO TỔNG QUAN KỲ LƯƠNG ${payMonth.split('-').reverse().join('/')}`,
                  columns: [
                    { header: 'Chỉ tiêu', key: 'label', width: 34 },
                    { header: 'Giá trị', key: 'value', width: 20, fmt: 'num' },
                  ],
                  rows: [
                    { label: 'Nhân sự chính thức đang làm việc', value: data.total_employees },
                    { label: 'CTV / Thực tập sinh', value: data.total_contractors },
                    { label: 'Tổng thu nhập', value: data.total_income },
                    { label: 'Tổng thực nhận', value: data.total_net_pay },
                    { label: 'Tổng thuế TNCN', value: data.total_tax },
                    { label: 'Tổng BHXH', value: data.total_insurance },
                    { label: 'Tổng chi phí công ty', value: data.total_company_cost },
                  ],
                },
                {
                  name: 'Quỹ lương theo phòng ban',
                  title: 'QUỸ LƯƠNG THỰC NHẬN THEO PHÒNG BAN',
                  columns: nameValueCols('Phòng ban', 'vnd'),
                  rows: data.payroll_by_department,
                  totals: ['value'],
                },
                {
                  name: 'Quỹ lương theo công ty',
                  title: 'QUỸ LƯƠNG THỰC NHẬN THEO CÔNG TY',
                  columns: nameValueCols('Công ty', 'vnd'),
                  rows: data.payroll_by_company,
                  totals: ['value'],
                },
                {
                  name: 'Nhân sự theo công ty',
                  title: 'NHÂN SỰ THEO CÔNG TY',
                  columns: nameValueCols('Công ty', 'num'),
                  rows: data.headcount_by_company,
                  totals: ['value'],
                },
              ],
            })
          }
        />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon="👥"
          label="Tổng nhân sự"
          value={data.total_employees}
          sub={`chính thức · +${data.total_contractors || 0} CTV/TTS`}
          accent
        />
        <StatCard
          icon="💵"
          tone="green"
          label="Tổng thực nhận"
          value={formatVND(data.total_net_pay)}
          sub={data.month ? `kỳ lương ${payMonth.split('-').reverse().join('/')}` : 'chưa có kỳ lương nào'}
        />
        <StatCard
          icon="🧾"
          tone="purple"
          label="Thuế TNCN"
          value={formatVND(data.total_tax)}
          sub="toàn công ty"
        />
        <StatCard
          icon="🏦"
          tone="amber"
          label="Chi phí công ty"
          value={formatVND(data.total_company_cost)}
          sub="gồm BHXH doanh nghiệp"
        />
      </div>

      {/* 2 banner hành động — data thật */}
      <div className="grid md:grid-cols-2 gap-4">
        <Link to="/approvals" className="card p-4 flex items-center gap-4 hover:border-brand-300 transition-colors">
          <span className="w-11 h-11 rounded-xl bg-warning-wash text-warning flex items-center justify-center text-xl shrink-0"><Icon name="clipboard" size={20} /></span>
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-ink">
              {data.pending_approvals || 0} đơn phê duyệt đang chờ
              <span className="ml-2 text-[11px] font-medium bg-brand-50 text-brand-700 px-2 py-0.5 rounded-md align-middle">Lark</span>
            </div>
            <div className="text-xs text-muted mt-0.5">Phiếu quên chấm công / nghỉ phép cần xử lý</div>
          </div>
          <span className="text-muted">›</span>
        </Link>
        <Link to="/employees?status=active" className="card p-4 flex items-center gap-4 hover:border-brand-300 transition-colors">
          <span className="w-11 h-11 rounded-xl bg-critical-wash text-critical flex items-center justify-center text-xl shrink-0"><Icon name="clock" size={20} /></span>
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-ink">
              {(data.expiring || []).length} nhân sự sắp hết thử việc
              <span className="ml-2 text-[11px] font-medium bg-critical-wash text-critical px-2 py-0.5 rounded-md align-middle">30 ngày tới</span>
            </div>
            <div className="text-xs text-muted mt-0.5 truncate">
              {(data.expiring || []).slice(0, 2).map((e) => e.full_name).join(', ') || 'Không có hồ sơ nào sắp hết hạn'}
            </div>
          </div>
          <span className="text-muted">›</span>
        </Link>
      </div>

      {/* Phân bổ nhân sự — công ty · phòng ban · loại hình */}
      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <BarList title="Nhân sự theo công ty" items={data.headcount_by_company} valueFormatter={(v) => `${v} người`} />
        <BarList title="Nhân sự theo phòng ban" items={data.headcount_by_department} valueFormatter={(v) => `${v} người`} />
        <div className="card p-5">
          <h3 className="card-title mb-4">Loại hình nhân sự</h3>
          <div className="relative flex justify-center">
            <Donut segments={typeSegments} centerLabel="nhân sự" />
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4">
            {typeSegments.map((s) => (
              <div key={s.key} className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
                <span className="text-[12px] text-ink-2 flex-1 truncate">{s.label}</span>
                <span className="text-[12px] font-bold tabular-nums">{s.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quỹ lương — chỉ hiện khi tháng đã chốt lương */}
      {payrollHasData && (
        <div className="grid md:grid-cols-2 gap-5">
          <BarList title="Quỹ lương theo công ty" items={data.payroll_by_company} />
          <BarList title="Quỹ lương theo phòng ban" items={data.payroll_by_department} />
        </div>
      )}

      {/* Biến động nhân sự gần đây — toàn chiều rộng */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="card-title">Biến động nhân sự gần đây</h3>
            <p className="text-xs text-muted mt-0.5">Tuyển mới, điều chỉnh lương, chức danh, nghỉ việc…</p>
          </div>
          <Link to="/changes" className="text-xs text-brand-600 hover:underline whitespace-nowrap">Xem tất cả →</Link>
        </div>
        <div className="grid md:grid-cols-2 gap-x-8 gap-y-0">
          {changesFull.map((r) => {
            const [icon, cls] = changeMeta(r.change_type);
            return (
              <div key={r.id} className="flex gap-3.5 py-3 border-b border-grid">
                <span className={`w-10 h-10 rounded-full flex items-center justify-center text-base shrink-0 ${cls}`}><Icon name={icon} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {r.employee_code ? (
                      <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="font-semibold text-[14px] text-ink hover:text-brand-600">{r.full_name}</Link>
                    ) : <span className="font-semibold text-[14px] text-ink">{r.full_name}</span>}
                    {r.employee_code && <span className="font-mono text-[10px] bg-page text-ink-2 px-1.5 py-0.5 rounded">{r.employee_code}</span>}
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${cls}`}>{r.change_type}</span>
                    <span className="text-[11px] text-muted whitespace-nowrap ml-auto">{r.month}</span>
                  </div>
                  {(r.position || r.department) && <div className="text-[12px] text-ink-2 mt-0.5">{[r.position, r.department].filter(Boolean).join(' · ')}</div>}
                  {r.note && <div className="text-[12px] text-muted mt-0.5 truncate">{r.note}</div>}
                </div>
              </div>
            );
          })}
          {!changesFull.length && <div className="text-center text-muted text-sm py-10 md:col-span-2">Chưa có biến động</div>}
        </div>
      </div>
    </div>
  );
}
