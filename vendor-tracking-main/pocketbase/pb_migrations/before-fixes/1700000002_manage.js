/// <reference path="../pb_data/types.d.ts" />
// Cancelling keeps the PO and its whole history. "audit" records team changes to vendors, logins and POs.
migrate((app) => {
  const jobs = app.findCollectionByNameOrId('jobs');
  jobs.fields.add(new DateField({ name: 'cancelledAt' }));
  jobs.fields.add(new TextField({ name: 'cancelReason' }));
  app.save(jobs);

  const admin = '@request.auth.id != "" && @request.auth.role = "admin"';
  app.save(new Collection({
    type: 'base', name: 'audit', listRule: admin, viewRule: admin,
    fields: [
      { type: 'text', name: 'action', required: true }, { type: 'text', name: 'target', required: true },
      { type: 'text', name: 'detail' }, { type: 'text', name: 'by', required: true },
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
