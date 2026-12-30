/// <reference path="../pb_data/types.d.ts" />
// Phones that get push messages (only the server reads this) and a flag for activity already sent.
migrate((app) => {
  app.save(new Collection({
    type: 'base', name: 'push_tokens',
    fields: [{ type: 'text', name: 'token', required: true }, { type: 'text', name: 'user', required: true }],
    indexes: ['CREATE UNIQUE INDEX idx_push_token ON push_tokens (token)'],
  }));
  const activity = app.findCollectionByNameOrId('activity');
  activity.fields.add(new BoolField({ name: 'pushed' }));
  app.save(activity);
  app.db().newQuery('UPDATE activity SET pushed = TRUE').execute(); // don't announce the past
}, (app) => {
  app.delete(app.findCollectionByNameOrId('push_tokens'));
  const activity = app.findCollectionByNameOrId('activity');
  activity.fields.removeByName('pushed');
  app.save(activity);
});
