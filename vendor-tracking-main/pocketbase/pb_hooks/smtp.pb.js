/// <reference path="../pb_data/types.d.ts" />
// Applies the mail settings from the environment until mail is configured; later dashboard or setup-tool changes are kept.
onBootstrap((e) => {
  e.next();
  const env = (name) => $os.getenv(name);
  const s = e.app.settings();
  if (!env('SMTP_HOST') || s.smtp.enabled) return; // .env is only for the first start
  s.smtp.enabled = true;
  s.smtp.host = env('SMTP_HOST');
  s.smtp.port = Number(env('SMTP_PORT') || 587);
  s.smtp.username = env('SMTP_USERNAME');
  s.smtp.password = env('SMTP_PASSWORD');
  s.smtp.authMethod = 'PLAIN';
  s.smtp.tls = env('SMTP_TLS') === 'true'; // true for port 465; false uses STARTTLS (port 587)
  s.meta.senderAddress = env('SMTP_FROM') || env('SMTP_USERNAME');
  s.meta.senderName = 'Vendor Tracking';
  s.meta.appName = 'Vendor Tracking';
  s.meta.appURL = env('APP_URL') || 'http://127.0.0.1:8090';
  e.app.save(s);
});
