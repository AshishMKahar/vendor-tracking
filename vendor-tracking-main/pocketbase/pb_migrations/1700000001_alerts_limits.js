/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  // vendors may read the activity of their own orders (their alerts need it), but not escalations
  const a = app.findCollectionByNameOrId('activity');
  a.listRule = a.viewRule = '@request.auth.id != "" && (@request.auth.role = "admin" || (job.salesOrder.vendor = @request.auth.vendor && type != "escalated"))';
  app.save(a);
  const s = app.settings();
  s.rateLimits.enabled = true;
  s.trustedProxy.headers = ['X-Forwarded-For']; // behind Caddy, otherwise everyone shares one limit
  s.trustedProxy.useLeftmostIP = false;
  app.save(s);
}, (app) => {
  const a = app.findCollectionByNameOrId('activity');
  a.listRule = a.viewRule = '@request.auth.id != "" && @request.auth.role = "admin"';
  app.save(a);
  const s = app.settings();
  s.rateLimits.enabled = false;
  s.trustedProxy.headers = [];
  app.save(s);
});
