import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true, // lắng nghe trên mọi địa chỉ IP để truy cập được từ mạng LAN
    port: 5173,
  },
});
