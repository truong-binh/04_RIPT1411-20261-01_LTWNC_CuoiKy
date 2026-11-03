require('dotenv').config();
const { createApp } = require('./lib/createApp');
const { requireAuth } = require('./lib/auth');
const app = createApp({ name: 'leave-service', mount(app) {
  app.use('/internal', require('./routes/internal.routes'));
  app.use('/webhooks', require('./routes/webhook.routes'));   // public (token-protected inside)
  app.use(requireAuth);
  app.use('/hr', require('./routes/hr.routes'));
}});
const PORT = process.env.PORT || 4003;
app.listen(PORT, () => console.log('leave-service on', PORT));
