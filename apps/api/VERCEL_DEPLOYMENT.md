# Vercel deployment

## API project

The API is deployed as a Vercel Node.js Function. With the project Root Directory
set to `apps/api`, Vercel discovers `api/index.ts`, which re-exports the
NestJS/Express handler from `src/index.ts`. Do not select the Edge Runtime:
NestJS's Express adapter and the PostgreSQL `pg` driver require Node.js.

Recommended project settings:

- Project name: `game9k-api`
- Root Directory: `apps/api`
- Node.js version: 24 (the repository requires Node.js >=22.12.0)
- Install Command: `cd ../.. && npm ci`
- Framework Preset: NestJS
- Function region: Singapore (`sin1`), colocated with the Supabase project
- Include source files outside the Root Directory so the root workspace manifest
  and `package-lock.json` are available during installation

Set these server-side environment variables:

- `DATABASE_URL`: Supabase Shared Transaction Pooler connection string (port
  6543), using a dedicated least-privilege runtime DB login and TLS. Keep
  migration credentials separate.
- `SUPABASE_URL`: project URL, for example
  `https://<project-ref>.supabase.co`.
- `SUPABASE_PUBLISHABLE_KEY`: public publishable key, used in the `apikey`
  header when the API asks Supabase Auth to verify an access token.
- `WEB_ORIGIN`: exact origin of the Web deployment. Use the staging Web origin
  for Preview and the final custom domain for Production.

The API validates bearer access tokens by calling Supabase Auth's
`GET /auth/v1/user` endpoint with the publishable key in `apikey` and the
user's token in `Authorization`. This works with both legacy HS256 and
asymmetric signing keys without exposing or storing the JWT signing secret.
The API fails closed if Auth cannot validate the token or is unavailable.
User-editable metadata is used only for a display name, never for roles or
authorization decisions.

## Web project

Recommended project settings:

- Project name: `game9k-web`
- Root Directory: `apps/web`
- Framework Preset: Next.js
- Node.js version: 24
- Install Command: `cd ../.. && npm ci`
- Include source files outside the Root Directory

The browser may use only these public variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

A publishable key is designed to be public. Never put a Supabase secret key,
legacy `service_role` key, database connection string, or migration credential
in a `NEXT_PUBLIC_*` variable.

## Database connection model

The API shares one lazy PostgreSQL pool per warm Node.js function instance. The
initial pool size is one connection; total possible connections still scale
with the number of concurrent warm instances. Use the transaction pooler, avoid
session-level state and named prepared statements, and keep migrations in a
separate deployment workflow.

This configuration does not apply database migrations or create the runtime
database role. Those operations require a separately reviewed migration plan.
