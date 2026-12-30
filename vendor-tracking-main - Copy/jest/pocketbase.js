// Jest stand-in: the real client is an ES module, and tests never talk to a server.
class AsyncAuthStore { constructor() { this.token = ''; this.record = null; this.isValid = false; } onChange() { return () => {}; } clear() {} }
class PocketBase { constructor(url, store) { this.authStore = store; } autoCancellation() {} }
module.exports = { __esModule: true, default: PocketBase, AsyncAuthStore };
