require('dotenv').config();
const { createApp } = require('./lib/createApp');
const { requireAuth } = require('./lib/auth');
const app = createApp({ name: 'payroll-service', mount(app) {
  app.use('/internal', require('./routes/internal.routes'));
  app.use(requireAuth);
  app.use('/payroll', require('./routes/payroll.routes'));
  app.use('/salaries', require('./routes/salary.routes'));
  app.use('/hr', require('./routes/hr.routes'));
  app.use('/dashboard', require('./routes/dashboard.routes'));
}});
const PORT = process.env.PORT || 4004;
app.listen(PORT, () => console.log('payroll-service on', PORT));
