/// <reference path="../pb_data/types.d.ts" />
// Vendors can no longer read cancelled POs or anything belonging to them. The team still sees everything.
const paths = { jobs: '', stages: 'job.', updates: 'stage.job.', date_requests: 'job.', activity: 'job.' };

migrate((app) => {
  for (const name in paths) {
    const c = app.findCollectionByNameOrId(name);
    const extra = ` && (@request.auth.role = "admin" || ${paths[name]}cancelledAt = "")`;
    c.listRule = c.viewRule = `(${c.listRule})${extra}`;
    app.save(c);
  }
}, (app) => {
  for (const name in paths) {
    const c = app.findCollectionByNameOrId(name);
    const extra = ` && (@request.auth.role = "admin" || ${paths[name]}cancelledAt = "")`;
    c.listRule = c.viewRule = c.listRule.slice(1, -(extra.length + 1));
    app.save(c);
  }
});
