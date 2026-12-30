// Every write of the app. The server checks who may do it and whether the order is in the right state.
const OFFSET = Number($os.getenv('TZ_OFFSET_MINUTES') || 330); // India
const today = () => new Date(Date.now() + OFFSET * 60000).toISOString().slice(0, 10);
const now = () => new Date().toISOString();
const STAGES = ['RM (raw material)', 'Pre Machining', 'Heat Treatment', 'Laser Cutting', 'Bending', 'Fitting',
  'Milling/Boring', 'Turning', 'SG/CG', 'EDM Process', 'Surface Finish', 'Inspection', 'Dispatch'];

const need = (ok, message) => { if (!ok) throw new BadRequestError(message); };
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const find = (tx, name, filter, params) => tx.findRecordsByFilter(name, filter, '', 1, 0, params)[0];
function add(tx, name, values) {
  const r = new Record(tx.findCollectionByNameOrId(name));
  for (const k in values) r.set(k, values[k]);
  tx.save(r);
  return r;
}
const set = (tx, r, values) => { for (const k in values) r.set(k, values[k]); tx.save(r); };
const log = (tx, job, type, text, extra) => add(tx, 'activity', Object.assign({ job: job.id, type, text }, extra));

function newJob(tx, p, soNumber, vendorId, spec) {
  need(p.poNumber && p.part && p.quantity > 0 && isDate(p.poDate) && isDate(p.dispatchDate), 'Missing or invalid PO fields');
  let so = find(tx, 'sales_orders', 'soNumber:lower = {:n}', { n: soNumber.trim().toLowerCase() });
  if (!so) so = add(tx, 'sales_orders', { soNumber: soNumber.trim(), vendor: vendorId });
  const job = add(tx, 'jobs', { poNumber: p.poNumber.trim(), salesOrder: so.id, part: p.part.trim(), quantity: p.quantity,
    poDate: p.poDate, dispatchDate: p.dispatchDate, originalDispatchDate: p.dispatchDate, status: 'new',
    specificationsText: p.specificationsText || '', specificationsFile: spec || null });
  STAGES.forEach((name, i) => add(tx, 'stages', { job: job.id, position: i + 1, name, status: 'not_started' }));
  log(tx, job, 'job_created', `New PO ${job.getString('poNumber')}`);
  return job;
}

exports.handle = (e) => {
  const action = e.request.pathValue('action');
  const d = JSON.parse(e.requestInfo().body.data || '{}');
  const admin = e.auth.getString('role') === 'admin';
  const file = () => { try { return e.findUploadedFiles('file')[0]; } catch (_) { return null; } };
  const upload = file();
  let result = {};

  $app.runInTransaction((tx) => {
    const byId = (name, id) => tx.findRecordById(name, id);
    /** vendor action: the job must belong to the signed-in vendor */
    const own = (jobId) => {
      const job = byId('jobs', jobId);
      const so = byId('sales_orders', job.getString('salesOrder'));
      if (admin || so.getString('vendor') !== e.auth.getString('vendor')) throw new ForbiddenError('Not your order');
      need(!job.getString('cancelledAt'), 'This purchase order was cancelled');
      return job;
    };
    const team = () => { if (!admin) throw new ForbiddenError('Purchase team only'); };
    const live = (jobId) => {
      const job = byId('jobs', jobId);
      need(!job.getString('cancelledAt'), 'This purchase order was cancelled');
      return job;
    };
    const audit = (what, target, detail) => add(tx, 'audit',
      { action: what, target, detail: detail || '', by: e.auth.getString('name') || e.auth.email() });
    const str = (v) => String(v || '').trim();
    const goodPassword = (v) => need(typeof v === 'string' && v.length >= 8 && v.length <= 70, 'Password needs 8 to 70 characters');

    if (action === 'accept') {
      const job = own(d.jobId);
      need(job.getString('status') === 'new', 'Already accepted');
      set(tx, job, { status: 'accepted', acceptedAt: now() });
      log(tx, job, 'job_accepted', 'Job accepted');
    } else if (action === 'start') {
      const s = byId('stages', d.stageId), job = own(s.getString('job')), sop = d.startDate || today();
      need(job.getString('status') !== 'new', 'Accept the job first');
      need(isDate(sop) && sop <= today(), 'Start date cannot be in the future');
      need(s.getString('status') === 'not_started', 'Stage already started');
      need(s.getInt('position') === 1 || find(tx, 'stages', 'job = {:j} && position = {:p} && status = "completed"',
        { j: job.id, p: s.getInt('position') - 1 }), 'Complete the previous stage first');
      set(tx, s, { status: 'in_progress', startDate: sop });
      set(tx, job, { status: 'in_progress' });
      log(tx, job, 'stage_started', `${s.getString('name')} started`, { stageName: s.getString('name') });
    } else if (action === 'progress' || action === 'complete') {
      const s = byId('stages', d.stageId), job = own(s.getString('job')), name = s.getString('name');
      need(s.getString('status') === 'in_progress', 'Stage is not running');
      need(upload, 'A photo or video is required');
      const done = action === 'complete';
      add(tx, 'updates', { stage: s.id, comment: d.comment || '', isCompletion: done, media: upload,
        takenAt: d.takenAt || now(), lat: d.lat || 0, lng: d.lng || 0 });
      if (done) {
        set(tx, s, { status: 'completed', endDate: today() });
        if (s.getInt('position') === STAGES.length) set(tx, job, { status: 'completed' });
      }
      log(tx, job, done ? 'stage_completed' : 'progress_update', `${name} ${done ? 'completed' : 'update'}`, { mediaCount: 1, stageName: name });
    } else if (action === 'requestDate') {
      const job = own(d.jobId);
      need(job.getString('status') !== 'completed', 'Job is completed');
      need(isDate(d.requestedDate) && d.requestedDate >= today() && d.requestedDate !== job.getString('dispatchDate'), 'Choose a new date from today on');
      add(tx, 'date_requests', { job: job.id, currentDate: job.getString('dispatchDate'), requestedDate: d.requestedDate,
        reason: d.reason, comment: d.comment || '', status: 'pending' }); // a unique index allows one pending request
      log(tx, job, 'date_request_created', `New dispatch date requested: ${d.requestedDate}`);
    } else if (action === 'withdraw' || action === 'decide') {
      const r = byId('date_requests', d.requestId);
      const job = action === 'withdraw' ? own(r.getString('job')) : (team(), byId('jobs', r.getString('job')));
      need(r.getString('status') === 'pending', 'Request is no longer pending');
      let status = 'withdrawn';
      if (action === 'decide') {
        need(d.decision === 'approve' || d.decision === 'reject', 'Unknown decision');
        need(d.decision === 'approve' || (d.comment || '').trim(), 'A comment is required');
        status = d.decision === 'approve' ? 'approved' : 'rejected';
        if (status === 'approved') set(tx, job, { dispatchDate: r.getString('requestedDate') });
      }
      set(tx, r, { status, decidedAt: now(), decisionComment: d.comment || '' });
      log(tx, job, `date_request_${status}`, `Date request ${status}`);
    } else if (action === 'review') {
      team();
      const old = find(tx, 'job_reviews', 'job = {:j}', { j: d.jobId });
      if (old) set(tx, old, { reviewedAt: now() }); else add(tx, 'job_reviews', { job: d.jobId, reviewedAt: now() });
    } else if (action === 'escalate') {
      team();
      log(tx, live(d.jobId), 'escalated', `Escalated${d.note ? ': ' + d.note : ''}`);
    } else if (action === 'createPo') {
      team();
      result = { id: newJob(tx, d, d.soNumber, d.vendorId, upload).id };
    } else if (action === 'import') {
      team();
      let vendorsCreated = 0, created = 0, updated = 0;
      for (const r of d.rows) {
        let v = find(tx, 'vendors', 'name:lower = {:n}', { n: r.supplier.trim().toLowerCase() });
        if (!v) { v = add(tx, 'vendors', { name: r.supplier.trim(), contactPerson: r.supplierContact || '' }); vendorsCreated++; }
        const old = find(tx, 'jobs', 'poNumber:lower = {:n}', { n: r.poNumber.trim().toLowerCase() });
        if (old && old.getString('cancelledAt')) { d.skipped = (d.skipped || 0) + 1; }
        else if (old) { // the dispatch date only changes through date requests
          need(r.quantity > 0 && isDate(r.poDate), 'Invalid row');
          set(tx, old, { part: r.part, quantity: r.quantity, poDate: r.poDate }); updated++;
        } else { newJob(tx, r, r.soNumber, v.id); created++; }
      }
      add(tx, 'imports', { fileName: d.fileName || 'Excel import', importedBy: e.auth.getString('name') || e.auth.email(),
        rowCount: d.rowCount, created_count: created, updated_count: updated, skipped: d.skipped, vendorsCreated });
    } else if (action === 'saveVendor') {
      team();
      const name = str(d.name);
      need(name, 'Vendor name is required');
      const same = find(tx, 'vendors', 'name:lower = {:n}', { n: name.toLowerCase() });
      need(!same || same.id === d.vendorId, 'A vendor with this name already exists');
      const values = { name, contactPerson: str(d.contactPerson), phone: str(d.phone), email: str(d.email), address: str(d.address) };
      let v;
      if (d.vendorId) { v = byId('vendors', d.vendorId); set(tx, v, values); }
      else v = add(tx, 'vendors', values);
      audit(d.vendorId ? 'vendor_edited' : 'vendor_added', name);
      result = { id: v.id };
    } else if (action === 'listUsers') {
      team();
      result = { users: tx.findRecordsByFilter('users', 'role = "vendor"', 'email', 0, 0)
        .map((u) => ({ id: u.id, email: u.email(), name: u.getString('name'), vendorId: u.getString('vendor') })) };
    } else if (action === 'createUser') {
      team();
      const email = str(d.email).toLowerCase();
      need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email address');
      goodPassword(d.password);
      const vendor = byId('vendors', d.vendorId);
      need(!find(tx, 'users', 'email:lower = {:e}', { e: email }), 'This email already has a login');
      const u = new Record(tx.findCollectionByNameOrId('users'));
      u.setEmail(email);
      u.setPassword(d.password);
      u.setVerified(true);
      u.set('name', str(d.name));
      u.set('role', 'vendor'); // the app can never create another admin
      u.set('vendor', vendor.id);
      tx.save(u);
      audit('login_created', email, vendor.getString('name'));
      result = { id: u.id };
    } else if (action === 'resetPassword') {
      team();
      goodPassword(d.password);
      const u = byId('users', d.userId);
      need(u.getString('role') === 'vendor', 'Only vendor passwords can be reset here');
      u.setPassword(d.password); // also signs that user out everywhere
      tx.save(u);
      audit('password_reset', u.email());
    } else if (action === 'editPo') {
      team();
      const job = live(d.jobId);
      need(job.getString('status') !== 'completed', 'A completed PO cannot be edited');
      const poNumber = str(d.poNumber), part = str(d.part), quantity = Number(d.quantity);
      need(poNumber && part && Number.isInteger(quantity) && quantity > 0 && isDate(d.poDate), 'Missing or invalid PO fields');
      const same = find(tx, 'jobs', 'poNumber:lower = {:n}', { n: poNumber.toLowerCase() });
      need(!same || same.id === job.id, 'This PO number already exists');
      // the dispatch date is left out on purpose: it only changes through date requests
      const values = { poNumber, part, quantity, poDate: d.poDate, specificationsText: str(d.specificationsText) };
      const changes = Object.keys(values).filter((k) => String(values[k]) !== job.getString(k))
        .map((k) => `${k}: ${job.getString(k)} -> ${values[k]}`);
      set(tx, job, values);
      if (changes.length) audit('po_edited', poNumber, changes.join('; '));
    } else if (action === 'cancelPo') {
      team();
      const job = live(d.jobId), reason = str(d.reason);
      need(job.getString('status') !== 'completed', 'A completed PO cannot be cancelled');
      need(reason, 'A reason is required');
      for (const r of tx.findRecordsByFilter('date_requests', 'job = {:j} && status = "pending"', '', 0, 0, { j: job.id })) {
        set(tx, r, { status: 'rejected', decidedAt: now(), decisionComment: 'PO cancelled' });
      }
      set(tx, job, { cancelledAt: now(), cancelReason: reason });
      audit('po_cancelled', job.getString('poNumber'), reason);
    } else throw new NotFoundError('Unknown action');
  });
  return e.json(200, result);
};

exports.daily = (app) => {
  const t = today();
  for (const job of app.findRecordsByFilter('jobs', 'status != "completed" && cancelledAt = ""', '', 0, 0)) {
    const due = job.getString('dispatchDate'), days = Math.round((Date.parse(due) - Date.parse(t)) / 86400000);
    const once = (type, text) => {
      if (!find(app, 'activity', 'job = {:j} && type = {:t} && text = {:x}', { j: job.id, t: type, x: text })) log(app, job, type, text);
    };
    if (days === 10 || days === 5) once('reminder_sent', `Reminder: ${days} days to dispatch on ${due}`);
    if (days < 0) once('became_late', `Dispatch date ${due} passed`);
    else if (days <= 5 && find(app, 'stages', 'job = {:j} && position = 11 && status = "not_started"', { j: job.id }))
      once('became_at_risk', `Surface Finish not reached, dispatch on ${due}`);
  }
};
