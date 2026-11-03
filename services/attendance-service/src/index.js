require('dotenv').config();
const { createApp } = require('./lib/createApp');
const { requireAuth } = require('./lib/auth');
const app = createApp({ name: 'attendance-service', mount(app) {
  app.use('/internal', require('./routes/internal.routes'));
  app.use(requireAuth);
  app.use('/attendance', require('./routes/attendance.routes'));
  app.use('/device', require('./routes/device.routes'));
  app.use('/settings', require('./routes/settings.routes'));
}});
const PORT = process.env.PORT || 4002;
app.listen(PORT, () => console.log('attendance-service on', PORT));
