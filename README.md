# Maralink — Safari Nywee

Multi-operator bus-ticketing and transport-management platform for Kenya.

This repository contains the Phase 1 engineering foundation. Read [`AGENTS.md`](./AGENTS.md) first for the authority order, approval gates and document map. Product requirements are in [`docs/Maralink_PRD_v1.1.md`](./docs/Maralink_PRD_v1.1.md); delivery phases are in [`roadmap.md`](./roadmap.md); current status and evidence are in [`progress.md`](./progress.md).

## Repository structure

```text
client/        React + Vite + TypeScript + Tailwind CSS public web application (port 5173)
admin-client/  Separate React + Vite + TypeScript + Tailwind CSS admin application (port 5174)
server/        Express + TypeScript API under /api/v1, Prisma schema and migrations
shared/        Shared TypeScript API contracts, error codes, locale types and Zod schemas
docs/          Architecture, design, database, security, testing and deployment documents
.agents/       Project-installed design/animation skills (see docs/agent-skills.md)
```

This is an npm workspaces monorepo. Only the packages listed in the root `package.json` are workspaces.

## Prerequisites

- Node.js 22.x and npm 10.x
- PostgreSQL 18 (local development instance; PostgreSQL 16+ should also work)
- Git

## 1. Install

From the repository root:

```bash
npm install
```

The `server` workspace runs `prisma generate` in its `postinstall` step to build the Prisma client.

## 2. Configure environment

Secrets and environment files are never committed.

1. Copy the example environment files to local files:

   ```bash
   cp server/.env.example server/.env
   cp client/.env.example client/.env
   ```

2. Set `DATABASE_URL` in `server/.env` to your local PostgreSQL database. The default local setup uses `127.0.0.1:55432` (trust authentication, local development only):

   ```text
   DATABASE_URL="postgresql://postgres@127.0.0.1:55432/maralink_dev?schema=public"
   ```

   If your PostgreSQL instance runs on a different port or requires a password (for example the system service on port `5432`), change the port and credentials to match your instance, for example:

   ```text
   DATABASE_URL="postgresql://postgres:password@127.0.0.1:5432/maralink_dev?schema=public"
   ```

   The same `DATABASE_URL` value is used by the API, by `npm test` (which overrides it only to require the `maralink_test` database), and by Playwright when it is set in the shell. Never commit `server/.env`.

3. Keep `VITE_API_BASE_URL` in `client/.env` pointing at the API, for example `http://127.0.0.1:4000/api/v1`. Variables prefixed `VITE_` are public in the browser; never put secrets there.

4. Keep the web origin in `CORS_ORIGINS` in `server/.env` (comma-separated, default `http://127.0.0.1:5173`). The browser blocks API responses from origins that are not listed. The browser sends the exact address you opened, so list both `http://127.0.0.1:5173` and `http://localhost:5173` for local development, and `http://127.0.0.1:5174` / `http://localhost:5174` for the admin app.

5. Set `TOTP_ENCRYPTION_KEY` in `server/.env` to a random secret of at least 32 characters. This key encrypts admin authenticator secrets. It is required and must not reuse `AUTH_SECRET`.

Configuration is validated at server startup. Error messages name invalid variables only and never echo values.

## 3. Local PostgreSQL (development)

The project uses a project-local PostgreSQL data directory under `.local/` (ignored by Git). Example with PostgreSQL 18 on Windows:

```powershell
# Create the local cluster once (trust auth on localhost only)
& "C:\Program Files\PostgreSQL\18\bin\initdb.exe" -D .local\postgres\data -U postgres -A trust --encoding=UTF8

# Start on port 55432
& "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D .local\postgres\data -l .local\postgres\server.log -o "-p 55432" start
```

Create the development and test databases:

```bash
psql -h 127.0.0.1 -p 55432 -U postgres -c "CREATE DATABASE maralink_dev;"
psql -h 127.0.0.1 -p 55432 -U postgres -c "CREATE DATABASE maralink_test;"
```

Adjust the port/path to match your local PostgreSQL installation. Do not use production databases for development or tests.

## 4. Database migrations

```bash
# Apply existing migrations to the development database (server/.env DATABASE_URL)
npm run db:deploy

# Create a new migration during development
npm run db:migrate -- --name <migration-name>

# Regenerate the Prisma client after schema changes
npm run db:generate
```

Apply migrations to the test database before running integration tests:

```bash
cd server
DATABASE_URL="postgresql://postgres@127.0.0.1:55432/maralink_test?schema=public" npx prisma migrate deploy
```

The initial migration creates `system_configuration` with a `key` primary key and `created_at`/`updated_at` timestamps. Business tables are added in later authorized phases. A future migration will enable `btree_gist` and the seat-overlap exclusion constraint when inventory is implemented (see `docs/database.md` §8).

## 5. Run the applications

Start the API and client together:

```bash
npm run dev
```

Or in separate terminals:

```bash
npm run dev:server   # API at http://127.0.0.1:4000
npm run dev:client   # Web shell at http://127.0.0.1:5173
```

The API starts only when environment configuration is valid. The web shell calls `GET /api/v1/health` and shows the API connection state in English or Kiswahili.

## 6. Build, typecheck, lint and test

```bash
npm run build          # shared -> server -> client production builds
npm run typecheck      # TypeScript checks for all workspaces
npm run lint           # ESLint (TypeScript-aware) across the repo
npm run format:check   # Prettier check
npm test               # API tests (Vitest + Supertest, real PostgreSQL readiness check)
```

Run the test database migration (section 4) before `npm test`. Tests use the `maralink_test` database configured in `server/vitest.config.ts` and never use production data.

## 6.1 Admin scripts

```bash
# Create or promote the first Maralink admin
npm run first-admin -w server -- +2547XXXXXXXX

# Reset an admin's authenticator if they lose their phone and recovery codes
# (records an admin_totp_reset audit entry; the admin must re-enrol on next login)
npm run reset-admin-totp -w server -- +2547XXXXXXXX
```

## 7. API conventions (foundation)

- Base path: `/api/v1`.
- Success envelope: `{ "data": ... }`.
- Error envelope: `{ "error": { "code", "message", "requestId", "details"? } }`.
- Stable error codes are defined in `shared/src/errors.ts`.
- Request input is validated with Zod at the API boundary.
- Every request gets a safe `x-request-id` response header and structured JSON logs.
- Secrets, cookies, authorization headers and `DATABASE_URL` are redacted from logs.
- `GET /api/v1/health` is the liveness check (no database dependency).
- `GET /api/v1/ready` is the readiness check (queries PostgreSQL and returns `503 SERVICE_NOT_READY` if unreachable).

## 8. Localization and design tokens

- English (`en`) and Kiswahili (`sw`) are supported from the start (`client/src/i18n.ts`, `shared/src/locales.ts`).
- User-facing strings use translation keys, not inline literals.
- Design tokens from `docs/design-system.md` are defined in `client/src/index.css` and mapped in `client/tailwind.config.js`.

## 9. Development workflow rules

- Follow [`AGENTS.md`](./AGENTS.md) before any change.
- Do not commit `.env` files or secrets.
- Do not start business-module work without owner authorization for the relevant phase in [`roadmap.md`](./roadmap.md).
- Branch strategy, remote hosting and CI setup have **not** been configured; they require an owner decision and are intentionally deferred (see `progress.md`).
