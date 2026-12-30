/// <reference path="../pb_data/types.d.ts" />
// STAND-IN for the main /api/vt hook that was not in the patch. Use your original if you have it.
routerAdd('POST', '/api/vt/{action}', (e) => require(`${__hooks}/vt.js`).handle(e),
  $apis.requireAuth('users'), $apis.bodyLimit(25000000));
