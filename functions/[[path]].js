// Cloudflare Pages: runs the Surge Cloud server (server/worker.js) on the same site as Surge.
// Only the paths in _routes.json come here; every other file is served as normal.
import worker from '../server/worker.js';
export const onRequest = ctx => worker.fetch(ctx.request, ctx.env, ctx);
