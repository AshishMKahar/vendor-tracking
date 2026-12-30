/// <reference path="../pb_data/types.d.ts" />
// New activity type for PO edits, longer-lived photo/PDF links, and more video formats.
migrate((app) => {
  const activity = app.findCollectionByNameOrId('activity');
  const type = activity.fields.getByName('type');
  if (type.type() === 'select' && !type.values.includes('po_edited')) {
    type.values = [...type.values, 'po_edited'];
    app.save(activity);
  }

  const users = app.findCollectionByNameOrId('users');
  users.fileToken.duration = 3600; // the default is about 3 minutes
  app.save(users);

  const updates = app.findCollectionByNameOrId('updates');
  const media = updates.fields.getByName('media');
  const allowed = [...(media.mimeTypes || [])];
  if (allowed.length) { // an empty list already accepts every format
    for (const t of ['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp']) if (!allowed.includes(t)) allowed.push(t);
    media.mimeTypes = allowed;
    app.save(updates);
  }
}, (app) => {
  const users = app.findCollectionByNameOrId('users');
  users.fileToken.duration = 180;
  app.save(users);
});
