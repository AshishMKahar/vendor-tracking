/// <reference path="../pb_data/types.d.ts" />
// Tables and access rules, following src/data/interface/types.ts.
// Apps may only READ. All writes are superuser-only until server hooks enforce the business rules.
migrate((app) => {
  const signedIn = '@request.auth.id != ""';
  const admin = `@request.auth.role = "admin"`;
  /** admin sees everything; a vendor only rows whose vendor (reached through `path`) is their own */
  const own = (path) => `${signedIn} && (${admin} || ${path} = @request.auth.vendor)`;

  const text = (name, required = false) => ({ type: 'text', name, required });
  const date = (name, required = false) => ({ type: 'text', name, required, pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
  const num = (name) => ({ type: 'number', name, required: true, onlyInt: true, min: 1 });
  const when = (name) => ({ type: 'date', name });
  const select = (name, values, required = true) => ({ type: 'select', name, values, required, maxSelect: 1 });
  const link = (name, target) => ({ type: 'relation', name, collectionId: target.id, required: true, maxSelect: 1 });
  const stamps = [
    { type: 'autodate', name: 'created', onCreate: true },
    { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
  ];
  const make = (name, rule, fields, indexes = []) => {
    const c = new Collection({ type: 'base', name, listRule: rule, viewRule: rule, fields: [...fields, ...stamps], indexes });
    app.save(c);
    return c;
  };

  // vendors first: users point to it
  const vendors = make('vendors', null, [
    text('name', true), text('contactPerson'), text('phone'), text('email'), text('address'),
  ], ['CREATE UNIQUE INDEX idx_vendor_name ON vendors (name COLLATE NOCASE)']);

  // PocketBase's default users table lets anyone sign up and edit their own record. Close that,
  // otherwise a stranger could register, or a vendor could make themselves "admin".
  const users = app.findCollectionByNameOrId('users');
  users.fields.add(new SelectField({ name: 'role', values: ['vendor', 'admin'], required: true, maxSelect: 1 }));
  users.fields.add(new RelationField({ name: 'vendor', collectionId: vendors.id, maxSelect: 1 }));
  users.createRule = null;
  users.updateRule = null;
  users.deleteRule = null;
  users.listRule = 'id = @request.auth.id';
  users.viewRule = 'id = @request.auth.id';
  app.save(users);

  vendors.listRule = vendors.viewRule = own('id');
  app.save(vendors);

  const salesOrders = make('sales_orders', own('vendor'), [text('soNumber', true), link('vendor', vendors)],
    ['CREATE UNIQUE INDEX idx_so_number ON sales_orders (soNumber COLLATE NOCASE)']);

  const jobs = make('jobs', own('salesOrder.vendor'), [
    text('poNumber', true), link('salesOrder', salesOrders), text('part', true), num('quantity'),
    date('poDate', true), date('dispatchDate', true), date('originalDispatchDate', true),
    select('status', ['new', 'accepted', 'in_progress', 'completed']), when('acceptedAt'),
    text('specificationsText'),
    { type: 'file', name: 'specificationsFile', maxSelect: 1, maxSize: 20000000, mimeTypes: ['application/pdf'], protected: true },
  ], ['CREATE UNIQUE INDEX idx_po_number ON jobs (poNumber COLLATE NOCASE)']);

  // "reviewedAt" is for the purchase team only, so it lives in its own table
  make('job_reviews', `${signedIn} && ${admin}`, [link('job', jobs), when('reviewedAt')],
    ['CREATE UNIQUE INDEX idx_review_job ON job_reviews (job)']);

  const stages = make('stages', own('job.salesOrder.vendor'), [
    link('job', jobs), num('position'), text('name', true),
    select('status', ['not_started', 'in_progress', 'completed']), date('startDate'), date('endDate'),
  ], ['CREATE UNIQUE INDEX idx_stage_position ON stages (job, position)']);

  make('updates', own('stage.job.salesOrder.vendor'), [
    link('stage', stages), text('comment'), { type: 'bool', name: 'isCompletion' },
    {
      type: 'file', name: 'media', required: true, maxSelect: 1, maxSize: 30000000, protected: true,
      mimeTypes: ['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'],
    },
    when('takenAt'), { type: 'number', name: 'lat' }, { type: 'number', name: 'lng' },
  ]);

  make('date_requests', own('job.salesOrder.vendor'), [
    link('job', jobs), date('currentDate', true), date('requestedDate', true),
    select('reason', ['supplier_material_delay', 'machine_breakdown', 'capacity_workload', 'customer_spec_change', 'other']),
    text('comment'), select('status', ['pending', 'approved', 'rejected', 'withdrawn']), when('decidedAt'), text('decisionComment'),
  ], ["CREATE UNIQUE INDEX idx_one_pending ON date_requests (job) WHERE status = 'pending'"]);

  make('activity', `${signedIn} && ${admin}`, [
    link('job', jobs), text('type', true), text('text', true), { type: 'number', name: 'mediaCount' }, text('stageName'),
  ]);

  make('imports', `${signedIn} && ${admin}`, [
    text('fileName', true), text('importedBy', true), { type: 'number', name: 'rowCount' }, { type: 'number', name: 'created_count' },
    { type: 'number', name: 'updated_count' }, { type: 'number', name: 'skipped' }, { type: 'number', name: 'vendorsCreated' },
  ]);
}, (app) => {
  for (const name of ['imports', 'activity', 'date_requests', 'updates', 'stages', 'job_reviews', 'jobs', 'sales_orders']) {
    app.delete(app.findCollectionByNameOrId(name));
  }
  // put the default users table back, then remove vendors (users pointed to it)
  const users = app.findCollectionByNameOrId('users');
  users.fields.removeByName('role');
  users.fields.removeByName('vendor');
  users.createRule = '';
  users.listRule = users.viewRule = users.updateRule = users.deleteRule = 'id = @request.auth.id';
  app.save(users);
  app.delete(app.findCollectionByNameOrId('vendors'));
});
