// The little of Cloudflare's own types that index.ts uses.
declare module "cloudflare:workers" {
  export class DurableObject<Env> {
    protected ctx: { storage: unknown };
    protected env: Env;
    constructor(ctx: { storage: unknown }, env: Env);
  }
}
