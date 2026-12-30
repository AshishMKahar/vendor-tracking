/// <reference path="../pb_data/types.d.ts" />
// A PO number is unique among POs that are not cancelled. Also closes requests left open on completed jobs.
migrate((app) => {
  const jobs = app.findCollectionByNameOrId('jobs');
  jobs.removeIndex('idx_po_number');
  jobs.addIndex('idx_po_number', true, 'poNumber COLLATE NOCASE', "cancelledAt = ''");
  app.save(jobs);

  for (const r of app.findRecordsByFilter('date_requests', 'status = "pending" && job.status = "completed"', '', 0, 0)) {
    r.set('status', 'rejected');
    r.set('decidedAt', new Date().toISOString());
    r.set('decisionComment', 'Job completed');
    app.save(r);
  }
}, (app) => {
  // fails if a cancelled PO number has been used again: rename one of the two first
  const jobs = app.findCollectionByNameOrId('jobs');
  jobs.removeIndex('idx_po_number');
  jobs.addIndex('idx_po_number', true, 'poNumber COLLATE NOCASE', '');
  app.save(jobs);
});
