const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('Thieu JWT_SECRET trong .env');

// Xac thuc JWT cuc bo (khong goi mang). Token do employee-service phat,
// moi service deu verify bang JWT_SECRET chung (chia se qua bien moi truong).
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Chua dang nhap' });
  try {
    const p = jwt.verify(token, JWT_SECRET);
    req.user = { id: p.sub, email: p.email, role: p.role || 'user', full_name: p.full_name || null };
    next();
  } catch {
    return res.status(401).json({ error: 'Phien dang nhap het han' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Chi quan tri vien moi co quyen nay' });
  next();
}

const requireRole = (...roles) => (req, res, next) => {
  if (req.user?.role === 'admin' || roles.includes(req.user?.role)) return next();
  return res.status(403).json({ error: 'Tai khoan khong co quyen thuc hien thao tac nay' });
};

module.exports = { requireAuth, requireAdmin, requireRole };
