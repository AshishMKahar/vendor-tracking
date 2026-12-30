/// <reference path="../pb_data/types.d.ts" />
// STAND-IN for migration 1700000002 that was not in the patch (rebuilt from what the code uses).
// For a NEW, empty database only.
migrate((app) => {
  const jobs = app.findCollectionByNameOrId('jobs');
  jobs.fields.add(new DateField({ name: 'cancelledAt' }));
  jobs.fields.add(new TextField({ name: 'cancelReason', max: 5000 }));
  app.save(jobs);
  const admin = '@request.auth.role = "admin"';
  app.save(new Collection({
    type: 'base', name: 'audit', listRule: admin, viewRule: admin,
    fields: [
      { type: 'text', name: 'action', required: true }, { type: 'text', name: 'target' },
      { type: 'text', name: 'detail', max: 10000 }, { type: 'text', name: 'by' },
      { type: 'autodate', name: 'created', onCreate: true },
    ],
  }));
}, (app) => {
  app.delete(app.findCollectionByNameOrId('audit'));
  const jobs = app.findCollectionByNameOrId('jobs');
  jobs.fields.removeByName('cancelledAt');
  jobs.fields.removeByName('cancelReason');
  app.save(jobs);
});
