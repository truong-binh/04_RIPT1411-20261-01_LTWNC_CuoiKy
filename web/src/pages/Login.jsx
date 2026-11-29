import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import Icon from '../components/Icon';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div
      className="login-theme min-h-screen flex items-center justify-center px-4"
    >
      <div className="w-full max-w-sm">
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          <div className="flex flex-col items-center mb-7">
            <img src="/logo.svg" alt="HRM UNIOFFICE" className="h-12 w-auto mb-3" />
            <h1 className="text-lg font-bold text-ink">Hệ thống quản lý nhân sự</h1>
            <p className="text-xs text-muted mt-1">Đăng nhập để tiếp tục</p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <label className="block">
              <span className="text-xs font-medium text-ink-2">Email</span>
              <input
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ban@congty.com"
                className="input mt-1 w-full"
              />
            </label>
            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-ink-2">Mật khẩu</label>
              <div className="relative mt-1">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                  className="input w-full pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-pressed={showPassword}
                  aria-controls="login-password"
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-muted hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500"
                >
                  <Icon name={showPassword ? 'eye-off' : 'eye'} size={18} />
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-critical-wash text-critical rounded-lg px-3 py-2 text-xs">
                {error}
              </div>
            )}

            <button type="submit" disabled={busy} className="btn btn-primary w-full justify-center !py-2.5">
              {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </button>
          </form>
        </div>
        <p className="text-center text-[11px] text-white/50 mt-4">
          HRM UNIOFFICE · Liên hệ quản trị viên nếu quên mật khẩu
        </p>
      </div>
    </div>
  );
}
