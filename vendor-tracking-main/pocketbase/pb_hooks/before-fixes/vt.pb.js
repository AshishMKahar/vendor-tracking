/// <reference path="../pb_data/types.d.ts" />
routerAdd('POST', '/api/vt/{action}', (e) => require(`${__hooks}/vt.js`).handle(e), $apis.requireAuth('users'), $apis.bodyLimit(40000000));
// daily reminders and late / at-risk entries (02:30 UTC = 08:00 India)
cronAdd('vt_daily', '30 2 * * *', () => require(`${__hooks}/vt.js`).daily($app));
