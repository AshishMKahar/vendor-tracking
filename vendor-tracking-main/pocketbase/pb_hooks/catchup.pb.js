/// <reference path="../pb_data/types.d.ts" />
// Hourly, so reminders missed while the server was down are sent soon after it is back.
cronAdd('vt_catchup', '17 * * * *', () => require(`${__hooks}/vt.js`).daily($app));
