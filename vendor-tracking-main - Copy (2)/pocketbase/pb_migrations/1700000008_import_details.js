/// <reference path="../pb_data/types.d.ts" />
// Why rows of an Excel import were skipped.
migrate((app) => {
  const imports = app.findCollectionByNameOrId('imports');
  imports.fields.add(new TextField({ name: 'skippedDetails', max: 5000 }));
  app.save(imports);
}, (app) => {
  const imports = app.findCollectionByNameOrId('imports');
  imports.fields.removeByName('skippedDetails');
  app.save(imports);
});
