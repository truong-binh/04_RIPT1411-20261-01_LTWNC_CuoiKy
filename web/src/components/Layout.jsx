import Icon from './Icon';
import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

// Menu cha → con. Dashboard đứng riêng trên cùng.
const DASHBOARD = { to: '/', label: 'Bảng điều khiển', icon: '▦' };

const GROUPS = [
  {
    label: 'Nhân sự', icon: '👥',
    items: [
      { to: '/employees', label: 'Danh sách nhân sự', icon: '🧑' },
      { to: '/contractors', label: 'CTV & Thực tập', icon: '🤝' },
      { to: '/departments', label: 'Phòng ban & Công ty', icon: '🏢' },
      { to: '/changes', label: 'Biến động nhân sự', icon: '🔀' },
      { to: '/reports', label: 'Báo cáo nhân sự', icon: '📊' },
      { to: '/leave', label: 'Quỹ phép', icon: '🌴' },
      { to: '/approvals', label: 'Phê duyệt (Lark)', icon: '📝' },
    ],
  },
  {
    label: 'Lương & Chấm công', icon: '💰',
    items: [
      { to: '/attendance', label: 'Chấm công', icon: '🗓️' },
      { to: '/payroll/run', label: 'Tính lương', icon: '🧮' },
      { to: '/payroll', label: 'Bảng lương', icon: '💵' },
      { to: '/bonuses', label: 'Thưởng & Truy thu', icon: '🎁' },
      { to: '/grades', label: 'Thang bảng lương', icon: '📐' },
      { to: '/settings', label: 'Chính sách', icon: '📜' },
    ],
  },
];

const ADMIN_GROUP = {
  label: 'Hệ thống', icon: '🔐',
  items: [{ to: '/admin', label: 'Quản trị tài khoản', icon: '👤' }],
};

const TITLES = {
  '/': ['Bảng điều khiển', 'Toàn cảnh nhân sự và quỹ lương'],
  '/employees': ['Danh sách nhân sự', 'Tìm kiếm, lọc và quản lý hồ sơ'],
  '/employees/new': ['Thêm nhân viên', 'Khai báo hồ sơ và cơ cấu lương'],
  '/payroll': ['Bảng lương tháng', 'Bảng lương chi tiết toàn công ty'],
  '/payroll/run': ['Tính lương tháng', 'Nhập KPI, thưởng và chốt bảng lương'],
  '/attendance': ['Chấm công', 'Mã công, giờ vào-ra từ máy và tổng hợp công tháng — click ô để sửa'],
  '/departments': ['Phòng ban & Công ty', 'Cơ cấu tổ chức và nhân sự'],
  '/settings': ['Chính sách', 'Chính sách lương (tỷ lệ, giảm trừ, thuế, KPI) và cài đặt chấm công, ngày lễ'],
  '/contractors': ['CTV & Thực tập sinh', 'Lương và hồ sơ cộng tác viên, thực tập sinh'],
  '/changes': ['Biến động nhân sự', 'Lịch sử tuyển mới, điều chỉnh lương, chức danh'],
  '/grades': ['Thang bảng lương', 'Ngạch lương 7 bậc và phụ cấp chuẩn theo chức danh'],
  '/bonuses': ['Thưởng & Truy thu', 'Thưởng Ebitda và các khoản truy thu/hỗ trợ'],
  '/admin': ['Quản trị tài khoản', 'Tạo và quản lý tài khoản đăng nhập hệ thống'],
  '/reports': ['Báo cáo nhân sự', 'Thống kê nhân sự theo tùy chọn, xuất Excel tổng hợp'],
  '/leave': ['Quỹ phép', 'Phép năm từng nhân sự — đã dùng tự tính từ chấm công'],
  '/approvals': ['Phê duyệt', 'Yêu cầu phê duyệt liên kết từ Lark'],
};

export default function Layout() {
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  const groups = user?.role === 'admin' ? [...GROUPS, ADMIN_GROUP] : GROUPS;

  // Nhóm nào chứa route hiện tại thì mở sẵn
  const activeGroup = groups.find((g) => g.items.some((i) => pathname.startsWith(i.to) && i.to !== '/'));
  const [open, setOpen] = useState(() => (activeGroup ? [activeGroup.label] : [GROUPS[0].label]));
  const toggle = (label) =>
    setOpen((o) => (o.includes(label) ? o.filter((l) => l !== label) : [...o, label]));

  const [title, subtitle] = TITLES[pathname] ||
    (pathname.endsWith('/edit') && pathname.startsWith('/employees/')
      ? ['Sửa hồ sơ nhân viên', 'Cập nhật thông tin và cơ cấu lương']
      : pathname.startsWith('/employees/')
        ? ['Hồ sơ nhân viên', 'Thông tin, phiếu lương và chấm công']
        : ['HRM UNIOFFICE', '']);

  const isActive = (to) => (to === '/' ? pathname === '/' : pathname.startsWith(to));

  return (
    <div className="flex min-h-screen">
      <aside className="sidebar-theme fixed inset-y-0 left-0 w-60 bg-sidebar flex flex-col z-20">
        {/* Logo */}
        <div className="px-5 py-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <img src="/logo-sidebar.svg" alt="HRM UNIOFFICE" className="h-9 w-9 shrink-0" />
            <div className="min-w-0">
              <div className="font-bold text-[13px] leading-tight text-white whitespace-nowrap">HRM UNIOFFICE</div>
              <div className="text-[11px] text-white/50 whitespace-nowrap">Quản lý nhân sự</div>
            </div>
          </div>
        </div>

        {/* Menu */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto scroll-thin">
          {/* Dashboard đứng riêng */}
          <NavLink
            to={DASHBOARD.to}
            end
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors ${
              isActive('/') ? 'bg-brand-500 text-white shadow-sm' : 'text-white/70 hover:bg-white/8 hover:text-white'
            }`}
          >
            <span className="text-base leading-none w-5 text-center"><Icon name={DASHBOARD.icon} /></span>
            {DASHBOARD.label}
          </NavLink>

          {/* Các nhóm cha có con */}
          {groups.map((g) => {
            const expanded = open.includes(g.label);
            const groupActive = g.items.some((i) => isActive(i.to));
            return (
              <div key={g.label} className="pt-1">
                <button
                  onClick={() => toggle(g.label)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-semibold transition-colors ${
                    groupActive ? 'text-white' : 'text-white/75 hover:text-white'
                  } hover:bg-white/6`}
                >
                  <span className="text-base leading-none w-5 text-center"><Icon name={g.icon} /></span>
                  <span className="flex-1 text-left">{g.label}</span>
                  <span className={`text-[10px] text-white/40 transition-transform ${expanded ? 'rotate-90' : ''}`}><Icon name="chevron" size={13} /></span>
                </button>
                {expanded && (
                  <div className="mt-0.5 ml-4 pl-3 border-l border-white/10 space-y-0.5">
                    {g.items.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end
                        className={({ isActive: a }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors ${
                            a ? 'bg-brand-500 text-white font-medium shadow-sm' : 'text-white/70 hover:bg-white/8 hover:text-white'
                          }`
                        }
                      >
                        <span className="text-[13px] leading-none w-4 text-center opacity-80"><Icon name={item.icon} size={16} /></span>
                        <span className="flex-1 truncate">{item.label}</span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="px-5 py-3 border-t border-white/10 text-[10px] text-white/25">
          HRM UNIOFFICE · Develop by Truong Binh
        </div>
      </aside>

      <div className="flex-1 ml-60 min-w-0">
        <header className="sticky top-0 z-10 bg-surface/90 backdrop-blur border-b border-grid px-6 h-16 flex items-center gap-4">
          <div className="flex flex-1 items-center gap-3 min-w-0">
            {(pathname === '/changes' || pathname === '/') && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-blue-100 to-blue-50 text-brand-500"><Icon name={pathname === '/' ? 'dashboard' : 'users'} size={22} /></span>}
            <div className="min-w-0">
            <h1 className="text-[17px] font-bold leading-5 text-ink truncate">{title}</h1>
            {subtitle && <p className="text-[11px] text-muted mt-0.5 truncate">{subtitle}</p>}
            </div>
          </div>
          <form
            onSubmit={(e) => { e.preventDefault(); if (q.trim()) { navigate(`/employees?q=${encodeURIComponent(q.trim())}`); setQ(''); } }}
            className="relative hidden md:block"
          >
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-sm"><Icon name="search" size={16} /></span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tìm nhân viên, mã NV, phòng ban…"
              className="input pl-9 w-[280px]"
            />
          </form>
          <div className="flex items-center gap-2.5 pl-3 border-l border-grid">
            <div className="w-9 h-9 rounded-full bg-brand-500 text-white flex items-center justify-center text-sm font-bold shrink-0">
              {(user?.full_name || user?.email || '?')[0].toUpperCase()}
            </div>
            <div className="hidden lg:block leading-tight">
              <div className="text-[13px] font-semibold text-ink">{user?.full_name || user?.email}</div>
              <div className="text-[11px] text-muted">{user?.role === 'admin' ? 'Quản trị viên' : 'Người dùng'}</div>
            </div>
            <button
              onClick={() => { logout(); navigate('/login'); }}
              title="Đăng xuất"
              aria-label="Đăng xuất"
              className="text-muted hover:text-critical text-base px-1.5 py-1 rounded hover:bg-page transition-colors"
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
        </header>
        <main className="px-6 py-6 max-w-[1540px]">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
