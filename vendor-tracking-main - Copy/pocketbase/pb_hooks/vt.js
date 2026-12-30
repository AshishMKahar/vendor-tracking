// Every write of the app. The server checks who may do it and whether the order is in the right state.
const OFFSET = Number($os.getenv('TZ_OFFSET_MINUTES') || 330); // India
const today = () => new Date(Date.now() + OFFSET * 60000).toISOString().slice(0, 10);
const now = () => new Date().toISOString();
const STAGES = ['RM (raw material)', 'Pre Machining', 'Heat Treatment', 'Laser Cutting', 'Bending', 'Fitting',
  'Milling/Boring', 'Turning', 'SG/CG', 'EDM Process', 'Surface Finish', 'Inspection', 'Dispatch'];

const need = (ok, message) => { if (!ok) throw new BadRequestError(message); };

// ---------- request checks ----------
const REQUIRED = {
  accept: ['jobId'], start: ['stageId'], progress: ['stageId'], complete: ['stageId'],
  requestDate: ['jobId', 'requestedDate', 'reason'], withdraw: ['requestId'], decide: ['requestId', 'decision'],
  review: ['jobId'], escalate: ['jobId'], createPo: ['poNumber', 'soNumber', 'vendorId', 'part', 'quantity', 'poDate', 'dispatchDate'],
  import: ['rows'], saveVendor: ['name'], createUser: ['email', 'password', 'vendorId'], resetPassword: ['userId', 'password'],
  deleteUser: ['userId'], editPo: ['jobId', 'poNumber', 'part', 'quantity', 'poDate'], cancelPo: ['jobId', 'reason'],
  movePo: ['jobId', 'soNumber', 'vendorId'], restorePo: ['jobId'], removeVendor: ['vendorId'], changePassword: ['current', 'password'], registerPush: ['token'], setSpec: ['jobId'],
};
function readData(e, action) {
  let d;
  try { d = JSON.parse(e.requestInfo().body.data || '{}'); } catch (_) { d = null; }
  need(d && typeof d === 'object' && !Array.isArray(d), 'The request data is not valid JSON');
  const missing = (REQUIRED[action] || []).filter((k) => d[k] === undefined || d[k] === null || String(d[k]).trim() === '');
  need(!missing.length, `Missing field: ${missing.join(', ')}`);
  const tooLong = (o) => Object.keys(o).find((k) => typeof o[k] === 'string' && o[k].length > 5000);
  const long = tooLong(d) || (Array.isArray(d.rows) ? d.rows.filter(Boolean).map(tooLong).find(Boolean) : undefined);
  need(!long, `Text is too long: ${long}`);
  need(action !== 'import' || (Array.isArray(d.rows) && d.rows.every((r) => r && typeof r === 'object')), 'rows must be a list');
  return d;
}

// ---------- activity texts: the same wording as the app (activityText in texts.ts) ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (d) => `${d.slice(8, 10)} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const range = (a, b) => `${a.slice(0, 7) === b.slice(0, 7) ? a.slice(8, 10) : short(a)} → ${short(b)}`;
const REASONS = { supplier_material_delay: 'supplier / material delay', machine_breakdown: 'machine breakdown',
  capacity_workload: 'capacity / workload', customer_spec_change: 'customer / specification change', other: 'other' };
const partName = (part) => {
  const [first, ...rest] = part.trim().split(/\s+/);
  return rest.length && /^\d+$/.test(first) ? rest.join(' ') : part.trim();
};
const requested = (r) => range(r.getString('currentDate'), r.getString('requestedDate'));
const answerText = (r, status) => status === 'approved'
  ? `Requested ${requested(r)} · approved, new dispatch date ${short(r.getString('requestedDate'))}`
  : status === 'rejected' ? `Requested ${requested(r)} · rejected, ${short(r.getString('currentDate'))} stays`
  : `Request ${requested(r)} withdrawn by the vendor`;
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
// a real calendar date: 2026-02-30 is refused
const isDate = (d) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return false;
  const t = Date.parse(d + 'T00:00:00Z');
  return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
};
/** the local day of a stored timestamp ("" if there is none) */
const dayOf = (v) => (v ? new Date(Date.parse(v.replace(' ', 'T')) + OFFSET * 60000).toISOString().slice(0, 10) : '');
const str = (v) => String(v || '').trim();
const notBeforePo = (date, poDate) => need(date >= poDate, 'Dispatch date is before the PO date');
/** the PO using this number now; cancelled POs do not block it */
const livePo = (tx, number) => find(tx, 'jobs', 'poNumber:lower = {:n} && cancelledAt = ""', { n: str(number).toLowerCase() });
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
  notBeforePo(p.dispatchDate, p.poDate);
  need(!livePo(tx, p.poNumber), 'This PO number already exists');
  let so = find(tx, 'sales_orders', 'soNumber:lower = {:n}', { n: soNumber.trim().toLowerCase() });
  if (!so) so = add(tx, 'sales_orders', { soNumber: soNumber.trim(), vendor: vendorId });
  need(so.getString('vendor') === vendorId, `Sales order ${soNumber.trim()} belongs to another vendor`);
  const job = add(tx, 'jobs', { poNumber: p.poNumber.trim(), salesOrder: so.id, part: p.part.trim(), quantity: p.quantity,
    poDate: p.poDate, dispatchDate: p.dispatchDate, originalDispatchDate: p.dispatchDate, status: 'new',
    specificationsText: p.specificationsText || '', specificationsFile: spec || null });
  STAGES.forEach((name, i) => add(tx, 'stages', { job: job.id, position: i + 1, name, status: 'not_started' }));
  log(tx, job, 'job_created', `New PO · ${job.getString('part')} · dispatch ${short(job.getString('dispatchDate'))}`);
  return job;
}

/** rejects the open date request of a PO that can no longer move */
function closePending(tx, job, why) {
  for (const r of tx.findRecordsByFilter('date_requests', 'job = {:j} && status = "pending"', '', 0, 0, { j: job.id })) {
    set(tx, r, { status: 'rejected', decidedAt: now(), decisionComment: why });
    log(tx, job, 'date_request_rejected', answerText(r, 'rejected'));
  }
}

exports.handle = (e) => {
  const action = e.request.pathValue('action');
  const d = readData(e, action);
  const admin = e.auth.getString('role') === 'admin';
  const file = () => { try { return e.findUploadedFiles('file')[0]; } catch (_) { return null; } };
  const upload = file();
  let result = {};

  const work = (tx) => {
    const byId = (name, id) => {
      try { return tx.findRecordById(name, id); } catch (_) { throw new NotFoundError(`Record not found in ${name}`); }
    };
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
    const goodPassword = (v) => need(typeof v === 'string' && v.length >= 8 && v.length <= 70, 'Password needs 8 to 70 characters');

    if (action === 'accept') {
      const job = own(d.jobId);
      need(job.getString('status') === 'new', 'Already accepted');
      set(tx, job, { status: 'accepted', acceptedAt: now() });
      log(tx, job, 'job_accepted', 'Job accepted by the vendor');
    } else if (action === 'start') {
      const s = byId('stages', d.stageId), job = own(s.getString('job')), sop = d.startDate || today();
      need(job.getString('status') !== 'new', 'Accept the job first');
      need(isDate(sop) && sop <= today(), 'Start date cannot be in the future');
      need(s.getString('status') === 'not_started', 'Stage already started');
      need(s.getInt('position') === 1 || find(tx, 'stages', 'job = {:j} && position = {:p} && status = "completed"',
        { j: job.id, p: s.getInt('position') - 1 }), 'Complete the previous stage first');
      need(sop >= dayOf(job.getString('acceptedAt')), 'Start date cannot be before the job was accepted');
      if (s.getInt('position') > 1) {
        const prev = find(tx, 'stages', 'job = {:j} && position = {:p}', { j: job.id, p: s.getInt('position') - 1 });
        need(sop >= prev.getString('endDate'), 'Start date cannot be before the previous stage ended');
      }
      set(tx, s, { status: 'in_progress', startDate: sop });
      set(tx, job, { status: 'in_progress' });
      log(tx, job, 'stage_started', `${s.getString('name')} started · SOP ${short(sop)}`, { stageName: s.getString('name') });
    } else if (action === 'progress' || action === 'complete') {
      const s = byId('stages', d.stageId), job = own(s.getString('job')), name = s.getString('name');
      const clientId = str(d.clientId).slice(0, 64);
      // sent again because the answer got lost: already saved, so nothing to do
      if (clientId && find(tx, 'updates', 'clientId = {:c} && stage = {:s}', { c: clientId, s: s.id })) return;
      need(s.getString('status') === 'in_progress', 'Stage is not running');
      need(upload, 'A photo or video is required');
      const done = action === 'complete';
      const hasLocation = d.lat != null || d.lng != null;
      need(!hasLocation || (typeof d.lat === 'number' && typeof d.lng === 'number'
        && Math.abs(d.lat) <= 90 && Math.abs(d.lng) <= 180), 'Invalid location');
      add(tx, 'updates', { stage: s.id, comment: str(d.comment), isCompletion: done, media: upload, clientId,
        takenAt: now(), lat: d.lat || 0, lng: d.lng || 0 });
      if (done) {
        set(tx, s, { status: 'completed', endDate: today() });
        if (s.getInt('position') === STAGES.length) {
          set(tx, job, { status: 'completed' });
          closePending(tx, job, 'Job completed');
        }
      }
      const kind = /\.(mp4|mov|webm|3gp)$/i.test(upload.originalName) ? 'video' : 'photo';
      log(tx, job, done ? 'stage_completed' : 'progress_update', done ? `${name} completed · 1 ${kind}` : `Progress ${kind} · ${name}`, { mediaCount: 1, stageName: name });
    } else if (action === 'requestDate') {
      const job = own(d.jobId);
      need(job.getString('status') !== 'new', 'Accept the job first');
      need(job.getString('status') !== 'completed', 'Job is completed');
      need(isDate(d.requestedDate) && d.requestedDate >= today() && d.requestedDate !== job.getString('dispatchDate'), 'Choose a new date from today on');
      notBeforePo(d.requestedDate, job.getString('poDate'));
      add(tx, 'date_requests', { job: job.id, currentDate: job.getString('dispatchDate'), requestedDate: d.requestedDate,
        reason: d.reason, comment: str(d.comment), status: 'pending' }); // a unique index allows one pending request
      log(tx, job, 'date_request_created', `Requests ${range(job.getString('dispatchDate'), d.requestedDate)} · ${REASONS[d.reason] || d.reason}`);
    } else if (action === 'withdraw' || action === 'decide') {
      const r = byId('date_requests', d.requestId);
      const job = action === 'withdraw' ? own(r.getString('job')) : (team(), byId('jobs', r.getString('job')));
      need(r.getString('status') === 'pending', 'Request is no longer pending');
      let status = 'withdrawn';
      if (action === 'decide') {
        need(d.decision === 'approve' || d.decision === 'reject', 'Unknown decision');
        need(d.decision === 'approve' || str(d.comment), 'A comment is required');
        status = d.decision === 'approve' ? 'approved' : 'rejected';
        if (status === 'approved') {
          const date = r.getString('requestedDate');
          need(!job.getString('cancelledAt'), 'This purchase order was cancelled');
          need(job.getString('status') !== 'completed', 'Job is completed');
          need(date >= today(), 'The requested date has passed: reject the request');
          notBeforePo(date, job.getString('poDate'));
          set(tx, job, { dispatchDate: date });
        }
      }
      set(tx, r, { status, decidedAt: now(), decisionComment: str(d.comment) });
      log(tx, job, `date_request_${status}`, answerText(r, status));
    } else if (action === 'review') {
      team();
      const old = find(tx, 'job_reviews', 'job = {:j}', { j: d.jobId });
      if (old) set(tx, old, { reviewedAt: now() }); else add(tx, 'job_reviews', { job: d.jobId, reviewedAt: now() });
    } else if (action === 'escalate') {
      team();
      const job = live(d.jobId), note = str(d.note);
      need(job.getString('status') !== 'completed', 'A completed PO cannot be escalated');
      const dayAgo = Date.now() - 86400000;
      need(!tx.findRecordsByFilter('activity', 'job = {:j} && type = "escalated"', '', 0, 0, { j: job.id })
        .some((a) => Date.parse(a.getString('created').replace(' ', 'T')) > dayAgo), 'Already escalated in the last 24 hours');
      log(tx, job, 'escalated', `Escalated to the Purchase/Materials Manager${note ? ' · ' + note : ''}`);
    } else if (action === 'createPo') {
      team();
      result = { id: newJob(tx, d, d.soNumber, d.vendorId, upload).id };
    } else if (action === 'import') {
      team();
      const key = (x) => str(x).replace(/\s+/g, ' ').toLowerCase();
      const newVendors = [], skippedRows = [];
      let created = 0, updated = 0;
      let record = d.importId ? byId('imports', d.importId) : null; // a later piece of the same file
      for (const r of d.rows) {
        const skip = (field, message) => skippedRows.push({ rowNumber: r.rowNumber, code: 'NOT_ALLOWED', field, message });
        const old = livePo(tx, r.poNumber);
        // an old Excel file must not bring a cancelled PO back
        if (!old && find(tx, 'jobs', 'poNumber:lower = {:n}', { n: str(r.poNumber).toLowerCase() })) {
          skip('poNumber', `${str(r.poNumber)} was cancelled and is not imported`);
          continue;
        }
        let so = old ? byId('sales_orders', old.getString('salesOrder'))
          : find(tx, 'sales_orders', 'soNumber:lower = {:n}', { n: str(r.soNumber).toLowerCase() });
        if (old && old.getString('status') === 'completed') { skip('poNumber', `${str(r.poNumber)} is completed and is not changed`); continue; }
        if (old && key(so.getString('soNumber')) !== key(r.soNumber)) { skip('soNumber', `${str(r.poNumber)} belongs to another sales order`); continue; }
        if (so && key(byId('vendors', so.getString('vendor')).getString('name')) !== key(r.supplier)) {
          skip('supplier', `${so.getString('soNumber')} belongs to another vendor`);
          continue;
        }
        const contact = str(r.supplierContact);
        if (so && contact) { // a newer contact name in the file replaces the saved one
          const known = byId('vendors', so.getString('vendor'));
          if (known.getString('contactPerson') !== contact) set(tx, known, { contactPerson: contact });
        }
        if (old) { // the dispatch date only changes through date requests
          need(r.quantity > 0 && isDate(r.poDate), 'Invalid row');
          if (r.poDate > old.getString('dispatchDate')) { skip('poDate', 'PO date is after the dispatch date'); continue; }
          const values = { part: str(r.part), quantity: r.quantity, poDate: r.poDate };
          const changes = Object.keys(values).filter((k) => String(values[k]) !== old.getString(k))
            .map((k) => `${k}: ${old.getString(k)} -> ${values[k]}`);
          if (changes.length) {
            set(tx, old, values);
            audit('po_import_updated', old.getString('poNumber'), changes.join('; '));
          }
          updated++;
          continue;
        }
        let vendorId = so && so.getString('vendor');
        if (!vendorId) { // a vendor is only created when a new sales order needs it
          let vendor = tx.findRecordsByFilter('vendors', 'id != ""', '', 0, 0).find((x) => key(x.getString('name')) === key(r.supplier));
          if (!vendor) {
            vendor = add(tx, 'vendors', { name: str(r.supplier).replace(/\s+/g, ' '), contactPerson: str(r.supplierContact) });
            newVendors.push({ id: vendor.id, name: vendor.getString('name') });
          } else if (str(r.supplierContact) && vendor.getString('contactPerson') !== str(r.supplierContact)) {
            set(tx, vendor, { contactPerson: str(r.supplierContact) }); // known vendor, new sales order
          }
          vendorId = vendor.id;
        }
        newJob(tx, r, r.soNumber, vendorId);
        created++;
      }
      const vendorsCreated = newVendors.length, skipped = (d.skipped || 0) + skippedRows.length;
      result = { created, updated, vendorsCreated, newVendors, skippedRows };
      const counts = { created_count: created, updated_count: updated, skipped, vendorsCreated };
      if (record) {
        for (const k in counts) counts[k] += record.getInt(k);
        set(tx, record, counts);
      } else {
        record = add(tx, 'imports', Object.assign({ fileName: d.fileName || 'Excel import',
          importedBy: e.auth.getString('name') || e.auth.email(), rowCount: d.rowCount }, counts));
      }
      result.importId = record.id;
      // why rows were left out: the app's own checks (first piece) and the server's
      const why = [...(d.skippedDetails || []).map(String), ...skippedRows.map((r) => `Row ${r.rowNumber}: ${r.message}`)];
      if (why.length) set(tx, record, { skippedDetails: [record.getString('skippedDetails'), ...why].filter(Boolean).join('\n').slice(0, 5000) });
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
      dropTokens(tx, u.id);
      tx.save(u);
      audit('password_reset', u.email());
    } else if (action === 'deleteUser') {
      team();
      const u = byId('users', d.userId);
      need(u.getString('role') === 'vendor', 'Only vendor logins can be deleted here');
      const email = u.email();
      tx.delete(u);
      audit('login_deleted', email);
    } else if (action === 'editPo') {
      team();
      const job = live(d.jobId);
      need(job.getString('status') !== 'completed', 'A completed PO cannot be edited');
      const poNumber = str(d.poNumber), part = str(d.part), quantity = Number(d.quantity);
      need(poNumber && part && Number.isInteger(quantity) && quantity > 0 && isDate(d.poDate), 'Missing or invalid PO fields');
      notBeforePo(job.getString('dispatchDate'), d.poDate);
      const same = livePo(tx, poNumber);
      need(!same || same.id === job.id, 'This PO number already exists');
      // the dispatch date is left out on purpose: it only changes through date requests
      const values = { poNumber, part, quantity, poDate: d.poDate, specificationsText: str(d.specificationsText) };
      const changes = Object.keys(values).filter((k) => String(values[k]) !== job.getString(k))
        .map((k) => `${k}: ${job.getString(k)} -> ${values[k]}`);
      set(tx, job, values);
      if (changes.length) {
        audit('po_edited', poNumber, changes.join('; '));
        log(tx, job, 'po_edited', `PO edited · ${changes.join('; ')}`.slice(0, 200));
      }
    } else if (action === 'setSpec') { // add or replace the specification PDF of an existing PO
      team();
      const job = live(d.jobId);
      need(job.getString('status') !== 'completed', 'A completed PO cannot be edited');
      need(upload, 'Choose a PDF file');
      set(tx, job, { specificationsFile: upload });
      audit('po_edited', job.getString('poNumber'), 'specification file changed');
      log(tx, job, 'po_edited', 'PO edited · new specification file');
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
      log(tx, job, 'po_edited', `PO cancelled · ${reason}`.slice(0, 200)); // hidden while cancelled; sends the push
    } else if (action === 'movePo') { // correct a wrong sales order or vendor
      team();
      const job = live(d.jobId), number = str(d.soNumber), vendor = byId('vendors', d.vendorId);
      need(job.getString('status') !== 'completed', 'A completed PO cannot be moved');
      const from = byId('sales_orders', job.getString('salesOrder'));
      let so = find(tx, 'sales_orders', 'soNumber:lower = {:n}', { n: number.toLowerCase() });
      const newVendor = from.getString('vendor') !== vendor.id;
      // another vendor must not inherit this vendor's stages and proof
      need(!newVendor || job.getString('status') === 'new', 'The vendor can only be changed before the job is accepted');
      if (so && so.getString('vendor') !== vendor.id) {
        const others = tx.findRecordsByFilter('jobs', 'salesOrder = {:s} && id != {:j}', '', 1, 0, { s: so.id, j: job.id });
        need(so.id === from.id && !others.length, `Sales order ${number} belongs to another vendor`);
        set(tx, so, { vendor: vendor.id });
      }
      if (!so) so = add(tx, 'sales_orders', { soNumber: number, vendor: vendor.id });
      set(tx, job, { salesOrder: so.id });
      audit('po_moved', job.getString('poNumber'), `${from.getString('soNumber')} -> ${number}, ${vendor.getString('name')}`);
      log(tx, job, 'po_edited', `PO moved · ${number} · ${vendor.getString('name')}`);
    } else if (action === 'restorePo') {
      team();
      const job = byId('jobs', d.jobId);
      need(job.getString('cancelledAt'), 'This purchase order is not cancelled');
      need(!livePo(tx, job.getString('poNumber')), 'Another purchase order now uses this PO number');
      set(tx, job, { cancelledAt: '', cancelReason: '' });
      audit('po_restored', job.getString('poNumber'));
    } else if (action === 'removeVendor') {
      team();
      const vendor = byId('vendors', d.vendorId), name = vendor.getString('name');
      need(!find(tx, 'sales_orders', 'vendor = {:v}', { v: vendor.id }), 'This vendor has orders: turn off the app login instead');
      for (const u of tx.findRecordsByFilter('users', 'vendor = {:v} && role = "vendor"', '', 0, 0, { v: vendor.id })) tx.delete(u);
      tx.delete(vendor);
      audit('vendor_deleted', name);
    } else if (action === 'changePassword') {
      const u = byId('users', e.auth.id);
      need(u.validatePassword(String(d.current)), 'The current password is wrong');
      goodPassword(d.password);
      u.setPassword(d.password);
      tx.save(u);
      audit('password_changed', u.email());
    } else if (action === 'registerPush') {
      need(/^Expo(nent)?PushToken\[[^\]]+\]$/.test(d.token), 'Invalid push token');
      const row = find(tx, 'push_tokens', 'token = {:t}', { t: d.token }); // one phone = one signed-in user
      if (row) set(tx, row, { user: e.auth.id }); else add(tx, 'push_tokens', { token: d.token, user: e.auth.id });
    } else throw new NotFoundError('Unknown action');
  };
  try {
    $app.runInTransaction(work);
  } catch (err) {
    console.log(`vt/${action} failed: ${err}`); // shows in "docker compose logs pocketbase"
    throw err;
  }
  return e.json(200, result);
};

function dropTokens(app, userId) {
  for (const r of app.findRecordsByFilter('push_tokens', 'user = {:u}', '', 0, 0, { u: userId })) app.delete(r);
}

// ---------- push notifications (Expo push service) ----------
/** Stops messages to a phone. No login needed, so a sign-out made offline can be sent later; only that phone knows its token. */
exports.forgetPush = (e) => {
  const token = String(e.requestInfo().body.token || '');
  const row = token && find($app, 'push_tokens', 'token = {:t}', { t: token });
  if (row) $app.delete(row);
  return e.json(200, {});
};

const TO_VENDOR = ['job_created', 'date_request_approved', 'date_request_rejected', 'reminder_sent', 'became_late', 'became_at_risk', 'po_edited'];
const TO_TEAM = ['job_accepted', 'stage_completed', 'date_request_created', 'date_request_withdrawn', 'escalated', 'became_late'];

/** Sends every activity entry that has not been pushed yet. A failed send is tried again on the next run. */
exports.sendPushes = (app) => {
  const rows = app.findRecordsByFilter('activity', 'pushed = false', 'created', 200, 0);
  if (!rows.length) return;
  const tokens = app.findRecordsByFilter('push_tokens', 'id != ""', '', 0, 0).map((r) => {
    try {
      const u = app.findRecordById('users', r.getString('user'));
      return { row: r, token: r.getString('token'), role: u.getString('role'), vendor: u.getString('vendor') };
    } catch (_) { app.delete(r); return null; } // the login no longer exists
  }).filter(Boolean);
  const messages = [], owners = [], done = []; // done: each entry and where its messages end
  const dayAgo = Date.now() - 86400000;
  for (const a of rows) {
    const entry = { row: a, end: messages.length };
    done.push(entry);
    if (Date.parse(a.getString('created').replace(' ', 'T')) < dayAgo) continue; // too old to announce
    let job, vendorId;
    try {
      job = app.findRecordById('jobs', a.getString('job'));
      vendorId = app.findRecordById('sales_orders', job.getString('salesOrder')).getString('vendor');
    } catch (_) { continue; }
    const type = a.getString('type');
    for (const t of tokens) {
      const wanted = t.role === 'admin' ? TO_TEAM.includes(type) : t.vendor === vendorId && TO_VENDOR.includes(type);
      if (!wanted) continue;
      messages.push({ to: t.token, title: job.getString('poNumber'), body: a.getString('text'), sound: 'default', channelId: 'default' });
      owners.push(t.row);
    }
    entry.end = messages.length;
  }
  const url = $os.getenv('PUSH_URL') || 'https://exp.host/--/api/v2/push/send';
  let marked = 0;
  // marked after each request, so a later failure does not send the earlier messages again
  const mark = (sent) => {
    while (marked < done.length && done[marked].end <= sent) set(app, done[marked++].row, { pushed: true });
  };
  for (let i = 0; i < messages.length; i += 100) { // the service takes at most 100 per request
    const res = $http.send({ url, method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)), timeout: 20 });
    if (res.statusCode !== 200) { console.log(`push failed: HTTP ${res.statusCode}`); return; }
    (res.json.data || []).forEach((ticket, k) => {
      if (ticket.status !== 'error') return;
      console.log(`push error: ${ticket.message}`);
      if (ticket.details && ticket.details.error === 'DeviceNotRegistered') {
        try { app.delete(owners[i + k]); } catch (_) { /* already removed */ }
      }
    });
    mark(i + 100);
  }
  mark(messages.length); // entries nobody has to be told about
};

// Safe to run any number of times: it looks for what was already logged, so a run that was missed is caught up.
exports.daily = (app) => {
  const t = today();
  for (const job of app.findRecordsByFilter('jobs', 'status != "completed" && cancelledAt = ""', '', 0, 0)) {
    const due = job.getString('dispatchDate'), days = Math.round((Date.parse(due) - Date.parse(t)) / 86400000);
    const logged = (type) => app.findRecordsByFilter('activity', 'job = {:j} && type = {:t}', '', 0, 0, { j: job.id, t: type });
    const since = (type, from) => logged(type).some((r) => dayOf(r.getString('created')) >= from);
    const slot = (n) => (n < 0 ? 0 : n <= 5 ? 5 : n <= 10 ? 10 : 0);
    const reminded = () => logged('reminder_sent').some((r) => {
      const text = r.getString('text');
      if (!text.includes(`(${short(due)})`) && !text.includes(`on ${due}`)) return false; // for an older date
      return slot(Math.round((Date.parse(due) - Date.parse(dayOf(r.getString('created')))) / 86400000)) === slot(days);
    });
    if (slot(days) && !reminded()) log(app, job, 'reminder_sent', `${days} days before dispatch (${short(due)})`);
    if (days < 0) {
      if (!since('became_late', addDays(due, 1))) log(app, job, 'became_late', `Dispatch date ${short(due)} passed`);
    } else if (days <= 5 && !since('became_at_risk', addDays(due, -5))
      && find(app, 'stages', 'job = {:j} && position = 11 && status = "not_started"', { j: job.id })) {
      log(app, job, 'became_at_risk', `${days} day${days === 1 ? '' : 's'} to dispatch, Surface Finish not reached`);
    }
  }
};
