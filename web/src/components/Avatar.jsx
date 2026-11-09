import { useState } from 'react';

// Avatar: có ảnh (src = avatar Lark) thì hiện ảnh; không có / lỗi tải -> chữ cái đầu
// (2 từ cuối của tên). size: px.
export default function Avatar({ name, src, size = 32, className = '' }) {
  const [broken, setBroken] = useState(false);
  const ini = (name || '?').trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase() || '?';
  if (src && !broken) {
    return (
      <img
        src={src}
        alt={name || ''}
        loading="lazy"
        onError={() => setBroken(true)}
        className={`rounded-full object-cover shrink-0 bg-brand-100 ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className={`rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-bold shrink-0 ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.34 }}
    >
      {ini}
    </span>
  );
}
