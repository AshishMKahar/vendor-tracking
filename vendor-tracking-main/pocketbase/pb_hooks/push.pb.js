/// <reference path="../pb_data/types.d.ts" />
// Every minute, outside the users' requests, so a large import is never slowed down by sending.
cronAdd('vt_push', '* * * * *', () => require(`${__hooks}/vt.js`).sendPushes($app));
routerAdd('POST', '/api/push/forget', (e) => require(`${__hooks}/vt.js`).forgetPush(e));
