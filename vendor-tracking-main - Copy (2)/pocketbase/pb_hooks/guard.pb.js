/// <reference path="../pb_data/types.d.ts" />
// The admin page and superuser login are not reachable through the public Tailscale Funnel address.
// Funnel marks its requests with this header and removes any copy sent by the caller.
routerUse((e) => {
  const path = e.request.url.path.toLowerCase();
  if (e.request.header.get('Tailscale-Funnel-Request')
    && (path === '/_' || path.startsWith('/_/') || path.includes('_superusers') || path.includes('pbc_3142635823') || e.hasSuperuserAuth())) {
    throw new ForbiddenError('The admin page is only open on the server PC and your own Tailscale devices');
  }
  return e.next();
});
