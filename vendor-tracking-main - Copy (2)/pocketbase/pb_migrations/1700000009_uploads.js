/// <reference path="../pb_data/types.d.ts" />
// Videos up to 100 MB, and an id per upload so a repeated send is saved only once.
migrate((app) => {
  const updates = app.findCollectionByNameOrId('updates');
  updates.fields.getByName('media').maxSize = 100000000;
  updates.fields.add(new TextField({ name: 'clientId', max: 64 }));
  app.save(updates);
}, (app) => {
  const updates = app.findCollectionByNameOrId('updates');
  updates.fields.getByName('media').maxSize = 30000000;
  updates.fields.removeByName('clientId');
  app.save(updates);
});
