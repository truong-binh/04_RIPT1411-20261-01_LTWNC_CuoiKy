import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import ExportButton from '../components/ExportButton';
import { exportExcel } from '../utils/exportExcel';
import { formatVND } from '../utils/format';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const STEP_KEYS = ['Bậc 1', 'Bậc 2', 'Bậc 3', 'Bậc 4', 'Bậc 5', 'Bậc 6', 'Bậc 7'];

const COLS = [
  { key: 'grade', label: 'Ngạch' },
  { key: 'title', label: 'Chức danh' },
  ...STEP_KEYS.map((k) => ({ key: k, label: k, type: 'num', get: (r) => r.steps?.[k] })),
  { key: 'allowance_meal_per_day', label: 'Ăn trưa/ngày', type: 'num' },
  { key: 'allowance_phone', label: 'Điện thoại', type: 'num' },
  { key: 'allowance_fuel', label: 'Xăng xe', type: 'num' },
  { key: 'allowance_attendance', label: 'Chuyên cần', type: 'num' },
  { key: 'allowance_responsibility', label: 'Trách nhiệm', type: 'num' },
];

export default function Grades() {
  const { data, loading, error } = useFetch(() => api.hrGrades(), []);
  const t = useTableView('grades', data, COLS);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;

  const rows = t.rows;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <TableSearch t={t} placeholder="Tìm ngạch, chức danh, nhóm…" />
        <ExportButton
          onExport={() =>
            exportExcel({
              fileName: 'thang-bang-luong',
              sheets: [{
                name: 'Thang lương',
                title: 'THANG BẢNG LƯƠNG & PHỤ CẤP CHUẨN',
                columns: [
                  { header: 'Ngạch', key: 'grade', width: 8 },
                  { header: 'Nhóm chức danh', key: 'group_name', width: 20 },
                  { header: 'Chức danh', key: 'title', width: 28 },
                  ...STEP_KEYS.map((k) => ({
                    header: k, key: k, width: 13, fmt: 'vnd', value: (r) => r.steps?.[k] ?? '',
                  })),
                  { header: 'Ăn trưa/ngày', key: 'allowance_meal_per_day', width: 12, fmt: 'vnd' },
                  { header: 'Điện thoại', key: 'allowance_phone', width: 12, fmt: 'vnd' },
                  { header: 'Xăng xe', key: 'allowance_fuel', width: 12, fmt: 'vnd' },
                  { header: 'Chuyên cần', key: 'allowance_attendance', width: 12, fmt: 'vnd' },
                  { header: 'Trách nhiệm', key: 'allowance_responsibility', width: 12, fmt: 'vnd' },
                ],
                rows,
              }],
            })
          }
        />
      </div>
      <div className="card overflow-hidden">
        <div className="tbl-wrap max-h-[75vh] overflow-y-auto scroll-thin">
          <table className="tbl">
            <thead>
              <tr>
                <Th t={t} k="grade">Ngạch</Th>
                <Th t={t} k="title">Chức danh</Th>
                {STEP_KEYS.map((k) => (
                  <Th t={t} k={k} key={k} className="num">{k}</Th>
                ))}
                <Th t={t} k="allowance_meal_per_day" className="num">Ăn trưa/ngày</Th>
                <Th t={t} k="allowance_phone" className="num">Điện thoại</Th>
                <Th t={t} k="allowance_fuel" className="num">Xăng xe</Th>
                <Th t={t} k="allowance_attendance" className="num">Chuyên cần</Th>
                <Th t={t} k="allowance_responsibility" className="num">Trách nhiệm</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="chip chip-brand">{r.grade}</span>
                  </td>
                  <td>
                    <span className="block cell-main">{r.title}</span>
                    <span className="block cell-sub">{r.group_name || ''}</span>
                  </td>
                  {STEP_KEYS.map((k) => (
                    <td key={k} className="num text-ink-2">
                      {r.steps?.[k] ? formatVND(r.steps[k]) : '—'}
                    </td>
                  ))}
                  <td className="num">{formatVND(r.allowance_meal_per_day)}</td>
                  <td className="num">{formatVND(r.allowance_phone)}</td>
                  <td className="num">{formatVND(r.allowance_fuel)}</td>
                  <td className="num">{formatVND(r.allowance_attendance)}</td>
                  <td className="num">{formatVND(r.allowance_responsibility)}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={14} className="text-center text-muted py-10">Chưa có dữ liệu thang lương</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-grid text-[11px] text-muted">
          Thang lương 7 bậc + phụ cấp chuẩn. Dùng tham chiếu khi khai cơ cấu lương cho NV mới.
        </div>
      </div>
    </div>
  );
}
