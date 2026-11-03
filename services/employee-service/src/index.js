require('dotenv').config();
const { createApp } = require('./lib/createApp');
const { requireAuth } = require('./lib/auth');
const app = createApp({ name: 'employee-service', mount(app) {
  app.use('/internal', require('./routes/internal.routes'));   // no auth
  app.use('/auth', require('./routes/auth.routes'));           // login public; users authed inside
  app.use(requireAuth);                                        // everything below requires login
  app.use(require('./routes/file.routes'));
  app.use('/employees', require('./routes/employee.routes'));
  app.use('/settings', require('./routes/settings.routes'));
}});
const PORT = process.env.PORT || 4001;
app.listen(PORT, () => console.log('employee-service on', PORT));
