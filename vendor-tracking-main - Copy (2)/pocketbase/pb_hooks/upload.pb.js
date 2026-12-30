/// <reference path="../pb_data/types.d.ts" />
// Proof photos and videos come in here: the same handler as /api/vt, with room for a large video.
routerAdd('POST', '/api/vt-upload/{action}', (e) => {
  const action = e.request.pathValue('action');
  if (action !== 'progress' && action !== 'complete') throw new NotFoundError('Unknown upload');
  return require(`${__hooks}/vt.js`).handle(e);
}, $apis.requireAuth('users'), $apis.bodyLimit(105000000));
