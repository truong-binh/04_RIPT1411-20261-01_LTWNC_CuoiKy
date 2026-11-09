import axios from 'axios';

// Mặc định gọi API về đúng máy đang phục vụ web (hoạt động cả khi
// truy cập qua IP LAN như http://192.168.0.10:5173)
const client = axios.create({
  baseURL:
    import.meta.env.VITE_API_URL ||
    `http://${window.location.hostname}:4000/api`,
  timeout: 20000,
});

client.interceptors.request.use((config) => {
  try {
    const auth = JSON.parse(localStorage.getItem('hcns_auth'));
    if (auth?.access_token) {
      config.headers.Authorization = `Bearer ${auth.access_token}`;
    }
  } catch { /* chưa đăng nhập */ }
  return config;
});

client.interceptors.response.use(
  (res) => res.data,
  (err) => {
    // Hết phiên đăng nhập -> quay về màn hình login
    if (err.response?.status === 401 && window.location.pathname !== '/login') {
      localStorage.removeItem('hcns_auth');
      window.location.href = '/login';
    }
    const message =
      err.response?.data?.error || err.message || 'Lỗi kết nối máy chủ';
    // errors: danh sách lỗi chi tiết (VD: lỗi từng dòng khi import Excel)
    return Promise.reject(Object.assign(new Error(message), { errors: err.response?.data?.errors }));
  }
);

export default client;
