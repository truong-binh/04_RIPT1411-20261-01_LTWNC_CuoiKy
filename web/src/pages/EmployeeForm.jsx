import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import MonthPicker from '../components/MonthPicker';

const KNOWN_COMPANIES = ['Công ty TNHH Mẫu Alpha', 'Công ty TNHH Mẫu Beta'];

const EMPTY = {
  // Thông tin nhân viên
  employee_code: '',
  full_name: '',
  position: '',
  department: '',
  company: 'OZO',
  join_date: '',
  probation_end_date: '',
  contract_start_date: '',
  contract_type: 'Thử việc',
  salary_grade: '',
  salary_form: 'Gross',
  num_dependents: 0,
  contract_number: '',
  employee_type: 'staff',
  email: '',
  phone: '',
  status: 'active',
  id_number: '',
  id_issue_date: '',
  id_issue_place: '',
  birth_date: '',
  gender: '',
  permanent_address: '',
  bank_account: '',
  bank_name: '',
  bank_holder: '',
  direct_manager: '',
  resignation_date: '',
  auto_attendance: false,
  // Thông tin tính lương (probation_rate / kpi_probation_rate nhập theo %)
  probation_rate: '',
  kpi_probation_rate: '',
  si_participant: true,
  union_member: false,
  si_from_month: '',
  union_from_month: '',
  kpi_group: '',
  // Cơ cấu lương (baseline)
  agreed_salary: '',
  base_salary: '',
  insurance_salary: '',
  allowance_phone: 0,
  allowance_fuel: 0,
  allowance_attendance: 0,
  allowance_responsibility: 0,
  allowance_meal_per_day: 30000,
  kpi_salary_target: 0,
  standard_workdays: 26,
};

const EMPLOYEE_FIELDS = [
  'employee_code', 'full_name', 'position', 'department', 'company',
  'join_date', 'probation_end_date', 'contract_start_date', 'contract_type',
  'contract_number', 'employee_type',
  'salary_grade', 'salary_form', 'num_dependents', 'enroll_id', 'lark_user_id', 'lark_uid',
  'email', 'phone', 'status', 'id_number', 'id_issue_date', 'id_issue_place', 'resignation_date',
  'bank_account', 'bank_name', 'bank_holder', 'direct_manager',
  'birth_date', 'gender', 'permanent_address',
  'auto_attendance',
  'probation_rate', 'kpi_probation_rate', 'si_participant', 'union_member', 'kpi_group',
  'si_from_month', 'union_from_month',
];
const BASELINE_FIELDS = [
  'agreed_salary', 'base_salary', 'insurance_salary', 'allowance_phone',
  'allowance_fuel', 'allowance_attendance', 'allowance_responsibility',
  'allowance_meal_per_day', 'kpi_salary_target', 'standard_workdays',
];

const CONTRACT_TYPES = ['Thử việc', 'HĐLĐ lần 1', 'HĐLĐ lần 2', 'HĐLĐ lần 3', 'HĐLĐ không xác định thời hạn', 'Chính thức', 'CTV', 'Thực tập sinh'];
const EMPTY_CONTRACT = { emp_code: '', company: '', contract_type: 'Thử việc', contract_number: '', sign_date: '', start_date: '', end_date: '', note: '' };
const d10 = (v) => (v ? String(v).slice(0, 10) : '');

// Quản lý trực tiếp tự điền: "Trưởng phòng " + phòng ban; Trợ lý BGĐ -> "Giám đốc
// vận hành"; thành viên Ban Giám đốc -> để trống.
const noDiac = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
function suggestManager(department, position) {
  const dep = (department || '').trim();
  const nd = noDiac(department), np = noDiac(position);
  if (/tro ly/.test(np) && /giam doc/.test(np + ' ' + nd)) return 'Giám đốc vận hành';
  if (/ban giam doc/.test(nd) || /giam doc/.test(np)) return ''; // thành viên BGĐ
  return dep ? `Trưởng phòng ${dep}` : '';
}

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function Section({ title, children }) {
  return (
    <div className="card p-5">
      <h3 className="card-title mb-4">{title}</h3>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">{children}</div>
    </div>
  );
}

function Input({ label, required, ...props }) {
  return (
    <label className="block">
      <span className="text-xs text-muted">
        {label} {required && <span className="text-critical">*</span>}
      </span>
      <input
        {...props}
        required={required}
        className="input mt-1 w-full"
      />
    </label>
  );
}

function Select({ label, options, ...props }) {
  return (
    <label className="block">
      <span className="text-xs text-muted">{label}</span>
      <select
        {...props}
        className="input mt-1 w-full"
      >
        {options.map((o) => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}

// Select có ô trống đầu danh sách + tự thêm giá trị hiện tại nếu chưa có trong list
function Combo({ label, required, value, options, placeholder, ...props }) {
  const opts = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <label className="block">
      <span className="text-xs text-muted">
        {label} {required && <span className="text-critical">*</span>}
      </span>
      <select {...props} required={required} value={value || ''} className="input mt-1 w-full">
        <option value="">{placeholder || '— Chọn —'}</option>
        {opts.map((o) => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}

export default function EmployeeForm() {
  const { code } = useParams(); // có code = chế độ sửa
  const isEdit = !!code;
  const navigate = useNavigate();

  const { data: meta } = useFetch(() => api.employeeMeta(), []);
  const companyOptions = Array.from(new Set([...KNOWN_COMPANIES, ...(meta?.companies || [])]));
  // Phòng ban đang dùng trong danh mục (+ tên cũ trong hồ sơ nếu còn), gộp trùng hoa/thường
  const { data: catalog } = useFetch(() => api.departments(), []);
  const departmentOptions = (() => {
    const seen = new Map();
    const names = catalog ? catalog.filter((d) => d.active).map((d) => d.name) : meta?.departments || [];
    for (const d of names) {
      const k = d.trim().toLowerCase();
      if (k && !seen.has(k)) seen.set(k, d.trim());
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'vi'));
  })();

  const [form, setForm] = useState(EMPTY);
  const [codeTouched, setCodeTouched] = useState(false);
  const [managerTouched, setManagerTouched] = useState(false);
  const [insuranceTouched, setInsuranceTouched] = useState(false);
  // Cơ cấu lương áp dụng từ ngày vào công ty; chỉ chọn tháng khi là điều chỉnh (tăng/giảm) lương
  const [adjust, setAdjust] = useState(false);
  const [baselineMonth, setBaselineMonth] = useState(currentMonth());
  const [structures, setStructures] = useState([]); // các bản cơ cấu đã có (tháng áp dụng)

  // Tạo mới: tự sinh mã = công ty viết tắt + ngày vào (DDMMYYYY), trùng thì thêm
  // 2 chữ đầu 2 từ cuối tên. Admin sửa tay thì ngừng tự điền.
  useEffect(() => {
    if (isEdit || codeTouched || !form.company || !form.join_date) return;
    const t = setTimeout(async () => {
      try {
        const r = await api.suggestEmployeeCode({ company: form.company, join_date: form.join_date, full_name: form.full_name });
        if (r?.code) setForm((f) => ({ ...f, employee_code: r.code }));
      } catch { /* bỏ qua */ }
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.company, form.join_date, form.full_name, isEdit, codeTouched]);

  // Tự điền Quản lý trực tiếp theo phòng ban/chức danh (ngừng khi admin sửa tay)
  useEffect(() => {
    if (managerTouched) return;
    setForm((f) => ({ ...f, direct_manager: suggestManager(f.department, f.position) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.department, form.position, managerTouched]);

  // Công đoàn từ tháng = tháng vào làm; BHXH từ tháng = tháng lên chính thức (ngày sau ngày hết thử việc).
  // Tự điền khi HCNS đổi ngày vào / ngày hết thử việc (lần nạp hồ sơ giữ giá trị đã lưu; vẫn sửa tay được).
  const datesKey = useRef(null);
  useEffect(() => {
    if (loading) return;
    const key = `${form.join_date || ''}|${form.probation_end_date || ''}`;
    if (datesKey.current === null || datesKey.current === key) { datesKey.current = key; return; }
    datesKey.current = key;
    setForm((f) => ({
      ...f,
      union_from_month: f.join_date ? String(f.join_date).slice(0, 7) : f.union_from_month,
      si_from_month: officialMonth(f.probation_end_date) || f.si_from_month,
    }));
  }, [form.join_date, form.probation_end_date, loading]);

  // CTV / TTS không tham gia BHXH, công đoàn
  useEffect(() => {
    if (form.employee_type === 'ctv' || form.employee_type === 'intern') {
      setForm((f) => (f.si_participant === false && !f.union_member ? f : { ...f, si_participant: false, union_member: false }));
    }
  }, [form.employee_type]);

  // Mức đóng BHXH = Lương cơ bản + Phụ cấp trách nhiệm (admin sửa tay thì ngừng auto)
  useEffect(() => {
    if (insuranceTouched) return;
    setForm((f) => ({ ...f, insurance_salary: (Number(f.base_salary) || 0) + (Number(f.allowance_responsibility) || 0) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.base_salary, form.allowance_responsibility, insuranceTouched]);
  const [contracts, setContracts] = useState([]);
  const addContract = () => setContracts((c) => [...c, { ...EMPTY_CONTRACT }]);
  const setContract = (i, field, val) => setContracts((c) => c.map((r, idx) => (idx === i ? { ...r, [field]: val } : r)));
  const removeContract = (i) => setContracts((c) => c.filter((_, idx) => idx !== i));
  const isCTV = form.employee_type === 'ctv' || form.employee_type === 'intern';
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isEdit) return;
    api
      .employee(code)
      .then((emp) => {
        // Cơ cấu hiện hành = bản cơ cấu HCNS nhập mới nhất (không lấy phiếu lương Excel / đã chốt)
        const base = (emp.salaries || []).filter((s) => s.source === 'baseline');
        const latest = base[0] || emp.salaries?.[0] || {};
        setStructures(base.map((s) => s.month).sort());
        const next = { ...EMPTY };
        for (const f of EMPLOYEE_FIELDS) next[f] = emp[f] ?? EMPTY[f] ?? '';
        for (const f of BASELINE_FIELDS) next[f] = latest[f] ?? EMPTY[f] ?? '';
        next.id_issue_date = d10(emp.id_issue_date);
        next.birth_date = d10(emp.birth_date);
        next.resignation_date = d10(emp.resignation_date);
        next.probation_rate = emp.probation_rate == null ? '' : +(emp.probation_rate * 100).toFixed(2);
        next.kpi_probation_rate = emp.kpi_probation_rate == null ? '' : +(emp.kpi_probation_rate * 100).toFixed(2);
        setForm(next);
        if (emp.direct_manager) setManagerTouched(true); // giữ QLTT đã lưu, không auto đè
        // Hợp đồng: lấy từ danh sách; nếu chưa có, tạo 1 dòng từ field cũ cho tiện
        let cts = (emp.contracts || []).map((c) => ({
          emp_code: c.emp_code || '', company: c.company || '', contract_type: c.contract_type || '', contract_number: c.contract_number || '',
          sign_date: d10(c.sign_date), start_date: d10(c.start_date), end_date: d10(c.end_date), note: c.note || '',
        }));
        if (!cts.length && (emp.contract_start_date || emp.contract_number)) {
          cts = [{ ...EMPTY_CONTRACT, emp_code: emp.employee_code || '', contract_type: emp.contract_type || 'Thử việc', contract_number: emp.contract_number || '', start_date: d10(emp.contract_start_date) }];
        }
        setContracts(cts);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [code, isEdit]);

  const set = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (form.status === 'inactive' && !form.resignation_date) {
      setError(new Error('Vui lòng điền Ngày nghỉ việc khi trạng thái là "Đã nghỉ".'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const employee = {};
      for (const f of EMPLOYEE_FIELDS) {
        let v = form[f];
        if (v === '') v = null;
        if (f === 'num_dependents') v = Number(v) || 0;
        if ((f === 'probation_rate' || f === 'kpi_probation_rate') && v !== null) v = Number(v) / 100;
        employee[f] = v;
      }
      const baseline = adjust
        ? { employee_code: form.employee_code, mode: 'adjust', month: baselineMonth }
        : { employee_code: form.employee_code, mode: 'current' };
      for (const f of BASELINE_FIELDS) baseline[f] = form[f] === '' ? null : Number(form[f]);

      // HĐ mới nhất (theo ngày bắt đầu) -> cập nhật field tổng hợp trên employee
      const cleanContracts = contracts
        .filter((c) => c.emp_code || c.company || c.contract_type || c.contract_number || c.sign_date || c.start_date || c.end_date)
        .map((c) => ({ ...c, company: c.company || form.company || '' })); // HĐ để trống công ty → công ty của NV
      const latestContract = [...cleanContracts].sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''))[0];
      if (latestContract) {
        employee.contract_type = latestContract.contract_type || employee.contract_type;
        employee.contract_number = latestContract.contract_number || null;
        employee.contract_start_date = latestContract.start_date || null;
      }

      // Sửa hồ sơ + ĐỔI mã: đổi mã trước (cập nhật toàn hệ thống) rồi dùng mã mới
      let workCode = code;
      if (isEdit && form.employee_code && form.employee_code.toUpperCase() !== String(code).toUpperCase()) {
        await api.renameEmployee(code, form.employee_code);
        workCode = form.employee_code;
      }

      if (isEdit) await api.updateEmployee(workCode, employee);
      else await api.createEmployee(employee);
      await api.saveBaseline({ ...baseline, employee_code: isEdit ? workCode : form.employee_code });
      // saveContracts có thể ĐỔI mã NV (theo HĐ mới nhất) -> điều hướng theo mã trả về
      const saved = await api.saveEmployeeContracts(isEdit ? workCode : form.employee_code, cleanContracts);
      const finalCode = saved?.employee_code || workCode;

      navigate(`/employees/${encodeURIComponent(finalCode)}`);
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <form onSubmit={submit} className="space-y-5 max-w-5xl">
      <Link to="/employees" className="text-sm text-brand-600 hover:underline">
        ← Danh sách nhân sự
      </Link>

      {error && <ErrorBox error={error} />}

      <Section title="Thông tin nhân viên">
        <Input label="Mã nhân viên" required value={form.employee_code}
          onChange={(e) => { if (!isEdit) setCodeTouched(true); set('employee_code')(e); }}
          placeholder={isEdit ? 'Đổi mã sẽ cập nhật toàn hệ thống' : 'Tự sinh theo công ty + ngày vào'} />
        <Input label="Họ và tên" required value={form.full_name} onChange={set('full_name')} />
        <Input label="Chức danh" value={form.position || ''} onChange={set('position')} />
        <Combo label="Phòng ban" value={form.department} onChange={set('department')} options={departmentOptions} placeholder="— Chọn phòng ban —" />
        <Input label="Quản lý trực tiếp" value={form.direct_manager || ''}
          onChange={(e) => { setManagerTouched(true); set('direct_manager')(e); }}
          placeholder="Tự điền theo phòng ban" />
        <Combo label="Công ty" required value={form.company} onChange={set('company')} options={companyOptions} placeholder="— Chọn công ty —" />
        <label className="block">
          <span className="text-xs text-muted">Trạng thái</span>
          <select value={form.status || 'active'} onChange={set('status')} className="input mt-1 w-full">
            <option value="active">Đang làm việc</option>
            <option value="inactive">Đã nghỉ</option>
          </select>
        </label>
        {form.status === 'inactive' && (
          <Input label="Ngày nghỉ việc" required type="date" value={form.resignation_date || ''} onChange={set('resignation_date')} />
        )}
        <Input label="Ngày vào công ty" type="date" value={form.join_date || ''} onChange={set('join_date')} />
        <Input label="Ngày kết thúc thử việc" type="date" value={form.probation_end_date || ''} onChange={set('probation_end_date')} />
        <label className="block">
          <span className="text-xs text-muted">Loại nhân sự</span>
          <select value={form.employee_type || 'staff'} onChange={set('employee_type')} className="input mt-1 w-full">
            <option value="staff">Nhân viên chính thức</option>
            <option value="ctv">Cộng tác viên</option>
            <option value="intern">Thực tập sinh</option>
          </select>
        </label>
        <Input label="Ngạch lương (VD: G3)" value={form.salary_grade || ''} onChange={set('salary_grade')} />
        <Select label="Hình thức lương" value={form.salary_form || 'Gross'} onChange={set('salary_form')} options={['Gross', 'Net']} />
        <Input label="Số người phụ thuộc" type="number" min="0" value={form.num_dependents} onChange={set('num_dependents')} />
        <Input label="Mã chấm công (máy)" type="number" value={form.enroll_id ?? ''} onChange={set('enroll_id')} placeholder="ID trên máy khuôn mặt" />
        <Input label="Lark User ID" value={form.lark_user_id || ''} onChange={set('lark_user_id')} placeholder="ID người dùng trên Lark" />
        <Input label="Lark UID (Timesheet)" value={form.lark_uid || ''} onChange={set('lark_uid')} placeholder="UserID số dài để đẩy Timesheet" />
        <Input label="Email" type="email" value={form.email || ''} onChange={set('email')} />
        <Input label="Điện thoại" value={form.phone || ''} onChange={set('phone')} />
        <Input label="Số CCCD" value={form.id_number || ''} onChange={set('id_number')} placeholder="VD: 001099012345" />
        <Input label="Ngày cấp CCCD" type="date" value={form.id_issue_date || ''} onChange={set('id_issue_date')} />
        <Input label="Nơi cấp CCCD" value={form.id_issue_place || ''} onChange={set('id_issue_place')} placeholder="VD: Cục CS QLHC về TTXH" />
        <Input label="Ngày sinh" type="date" value={form.birth_date || ''} onChange={set('birth_date')} />
        <Select label="Giới tính (Ông / Bà trên HĐLĐ)" options={['', 'Nam', 'Nữ']} value={form.gender || ''} onChange={set('gender')} />
        <div className="sm:col-span-2">
          <Input label="Địa chỉ thường trú" value={form.permanent_address || ''} onChange={set('permanent_address')} placeholder="VD: phường Hồng Hà, thành phố Hà Nội" />
        </div>
        <Input label="Số tài khoản" value={form.bank_account || ''} onChange={set('bank_account')} placeholder="Số TK ngân hàng" />
        <Input label="Ngân hàng" value={form.bank_name || ''} onChange={set('bank_name')} placeholder="VD: Vietcombank" />
        <Input label="Tên chủ tài khoản" value={form.bank_holder || ''} onChange={set('bank_holder')} placeholder="Tên trên tài khoản" />
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="mt-0.5" checked={form.auto_attendance === true}
            onChange={(e) => setForm((f) => ({ ...f, auto_attendance: e.target.checked }))} />
          <span>Miễn chấm công — tự đủ công<br />
            <span className="text-xs text-muted">Không cần quẹt; tự tính X (T2–T6) / X/2 (T7). Vẫn tôn trọng nghỉ phép/lễ.</span>
          </span>
        </label>
      </Section>

      <Section title="Thông tin tính lương">
        <Input label="Tỷ lệ lương thử việc (%)" type="number" step="any" min="0" max="100" value={form.probation_rate ?? ''}
          onChange={set('probation_rate')} placeholder="Trống = theo chính sách lương" />
        <Input label="% thưởng KPIs thử việc" type="number" step="any" min="0" max="100" value={form.kpi_probation_rate ?? ''}
          onChange={set('kpi_probation_rate')} placeholder="VD: 85" />
        <label className="block">
          <span className="text-xs text-muted">Nhóm KPI</span>
          <select value={form.kpi_group || ''} onChange={set('kpi_group')} className="input mt-1 w-full">
            <option value="">Theo phòng ban</option>
            <option value="BO">BO — KPI theo bậc điểm</option>
            <option value="SALES">Ecom / Tư vấn bán hàng</option>
            <option value="IMPORT">Kho / CSKH — import Excel</option>
          </select>
        </label>
        <div className="flex flex-col justify-end gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.si_participant !== false}
              onChange={(e) => setForm((f) => ({ ...f, si_participant: e.target.checked }))} />
            Tham gia BHXH (trừ 10,5%)
          </label>
          <div className="flex items-center gap-2 pl-6 text-xs text-muted">
            từ <MonthPicker value={form.si_from_month || ''} allowClear placeholder="Mọi tháng" disabled={form.si_participant === false}
              onChange={(v) => setForm((f) => ({ ...f, si_from_month: v }))} />
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.union_member === true}
              onChange={(e) => setForm((f) => ({ ...f, union_member: e.target.checked }))} />
            Đoàn viên công đoàn (trừ 0,5%)
          </label>
          <div className="flex items-center gap-2 pl-6 text-xs text-muted">
            từ <MonthPicker value={form.union_from_month || ''} allowClear placeholder="Mọi tháng" disabled={form.union_member !== true}
              onChange={(v) => setForm((f) => ({ ...f, union_from_month: v }))} />
          </div>
          <p className="text-[11px] text-muted">Chọn tháng: kỳ lương từ tháng đó mới trừ, các tháng trước không trừ. Để "Mọi tháng" = trừ mọi kỳ.</p>
        </div>
      </Section>

      <div className="card p-5">
        <div className="flex items-center justify-between mb-1">
          <h3 className="card-title">Hợp đồng lao động</h3>
          <button type="button" onClick={addContract} className="btn btn-outline !py-1.5 !px-3 text-sm">+ Thêm hợp đồng</button>
        </div>
        <p className="text-xs text-muted mb-4">Mỗi người có thể có nhiều HĐ, mỗi HĐ có ngày ký và kết thúc riêng.</p>
        {contracts.length === 0 ? (
          <p className="text-sm text-muted py-2">Chưa có hợp đồng — bấm "+ Thêm hợp đồng".</p>
        ) : (
          <div className="space-y-3">
            {contracts.map((c, i) => {
              const typeOpts = c.contract_type && !CONTRACT_TYPES.includes(c.contract_type) ? [c.contract_type, ...CONTRACT_TYPES] : CONTRACT_TYPES;
              return (
                <div key={i} className="rounded-lg border border-grid p-3 grid sm:grid-cols-2 lg:grid-cols-8 gap-3 items-end bg-page/40">
                  <label className="block"><span className="text-xs text-muted">Mã NV (trên HĐ)</span>
                    <input value={c.emp_code} onChange={(e) => setContract(i, 'emp_code', e.target.value)} placeholder="VD: ALPHA09062025B" className="input mt-1 w-full" /></label>
                  <label className="block"><span className="text-xs text-muted">Công ty</span>
                    <select value={c.company || ''} onChange={(e) => setContract(i, 'company', e.target.value)} className="input mt-1 w-full">
                      <option value="">—</option>
                      {companyOptions.map((co) => <option key={co} value={co}>{co}</option>)}
                    </select></label>
                  <label className="block"><span className="text-xs text-muted">Loại HĐ</span>
                    <select value={c.contract_type} onChange={(e) => setContract(i, 'contract_type', e.target.value)} className="input mt-1 w-full">
                      {typeOpts.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select></label>
                  <label className="block"><span className="text-xs text-muted">Số hợp đồng</span>
                    <input value={c.contract_number} onChange={(e) => setContract(i, 'contract_number', e.target.value)} placeholder="025/2026/HĐLĐ" className="input mt-1 w-full" /></label>
                  <label className="block"><span className="text-xs text-muted">Ngày ký</span>
                    <input type="date" value={c.sign_date} onChange={(e) => setContract(i, 'sign_date', e.target.value)} className="input mt-1 w-full" /></label>
                  <label className="block"><span className="text-xs text-muted">Ngày bắt đầu</span>
                    <input type="date" value={c.start_date} onChange={(e) => setContract(i, 'start_date', e.target.value)} className="input mt-1 w-full" /></label>
                  <label className="block"><span className="text-xs text-muted">Ngày kết thúc</span>
                    <input type="date" value={c.end_date} onChange={(e) => setContract(i, 'end_date', e.target.value)} className="input mt-1 w-full" /></label>
                  <button type="button" onClick={() => removeContract(i)} className="btn btn-outline !text-critical hover:!border-critical">✕ Xóa</button>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-[11px] text-muted mt-3">HĐ mới nhất (theo ngày bắt đầu) là HĐ hiện hành.</p>
      </div>

      <Section title="Cơ cấu lương (dùng để tính lương hàng tháng)">
        <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-grid bg-page px-3 py-2.5 text-[13px] space-y-2">
          <div>
            {structures.length > 1 && !adjust
              ? <>Đang sửa <b>cơ cấu hiện hành</b> (điều chỉnh lương từ tháng {fmtMonth(structures[structures.length - 1])}).</>
              : <>Áp dụng <b>từ ngày vào công ty{form.join_date ? ` (${fmtDay(form.join_date)})` : ''}</b> cho mọi kỳ lương.
                  {' '}Thử việc / chính thức tự tách theo ngày kết thúc thử việc — hết thử việc thì không còn trừ % thử việc.</>}
            {!form.join_date && !adjust && <span className="text-critical"> Chưa có ngày vào công ty — nhập để cơ cấu áp dụng đúng từ đầu.</span>}
          </div>
          <label className="flex flex-wrap items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={adjust} onChange={(e) => setAdjust(e.target.checked)} />
            <span>Đây là <b>điều chỉnh lương</b> (tăng / giảm) — áp dụng từ tháng</span>
            {adjust && <MonthPicker value={baselineMonth} onChange={setBaselineMonth} />}
          </label>
          {adjust && <div className="text-[11px] text-muted">Các kỳ lương trước tháng này giữ cơ cấu cũ; ghi vào Biến động "Điều chỉnh lương".</div>}
        </div>
        <Input label="Tổng thu nhập thỏa thuận" type="number" value={form.agreed_salary ?? ''} onChange={set('agreed_salary')} />
        <Input label={`Lương cơ bản${isCTV ? ' (CTV/TTS không bắt buộc)' : ''}`} required={!isCTV} type="number" value={form.base_salary ?? ''} onChange={set('base_salary')} />
        <Input label="Mức đóng BHXH (= lương cơ bản + PC trách nhiệm)" type="number" value={form.insurance_salary ?? ''}
          onChange={(e) => { setInsuranceTouched(true); set('insurance_salary')(e); }} />
        <Input label="Phụ cấp điện thoại" type="number" value={form.allowance_phone ?? ''} onChange={set('allowance_phone')} />
        <Input label="Phụ cấp xăng xe" type="number" value={form.allowance_fuel ?? ''} onChange={set('allowance_fuel')} />
        <Input label="Phụ cấp chuyên cần" type="number" value={form.allowance_attendance ?? ''} onChange={set('allowance_attendance')} />
        <Input label="Phụ cấp trách nhiệm" type="number" value={form.allowance_responsibility ?? ''} onChange={set('allowance_responsibility')} />
        <Input label="Phụ cấp ăn ca / ngày" type="number" value={form.allowance_meal_per_day ?? ''} onChange={set('allowance_meal_per_day')} />
        <Input label="Lương hiệu quả công việc (KPI 100%)" type="number" value={form.kpi_salary_target ?? ''} onChange={set('kpi_salary_target')} />
        <Input label="Công chuẩn / tháng" type="number" value={form.standard_workdays ?? ''} onChange={set('standard_workdays')} />
      </Section>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={saving}
          className="btn btn-primary"
        >
          {saving ? 'Đang lưu…' : isEdit ? 'Cập nhật nhân viên' : 'Thêm nhân viên'}
        </button>
        <Link
          to="/employees"
          className="btn btn-outline"
        >
          Hủy
        </Link>
      </div>
      <p className="text-xs text-muted">
        Thử việc được tính 85% lương ngày công. BHXH, thuế TNCN, giảm trừ gia cảnh tự tính khi chạy lương.
      </p>
    </form>
  );
}

const fmtMonth = (m) => String(m).split('-').reverse().join('/');
const fmtDay = (d) => String(d).slice(0, 10).split('-').reverse().join('/');

// BHXH từ tháng: tháng lên chính thức; tháng đó có >= 14 công thử việc thì từ tháng sau (giống BE)
function officialMonth(probEnd) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(probEnd || ''))) return '';
  const end = new Date(`${String(probEnd).slice(0, 10)}T00:00:00Z`);
  const off = new Date(end); off.setUTCDate(off.getUTCDate() + 1); // ngày lên chính thức
  let tv = 0; // công thử việc trong tháng lên chính thức
  for (const d = new Date(Date.UTC(off.getUTCFullYear(), off.getUTCMonth(), 1)); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const w = d.getUTCDay(); if (w) tv += w === 6 ? 0.5 : 1;
  }
  if (tv >= 14) off.setUTCMonth(off.getUTCMonth() + 1, 1);
  return off.toISOString().slice(0, 7);
}
