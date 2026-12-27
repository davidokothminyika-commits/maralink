# ADR 0001 — Phase 1 monorepo, API and database foundation

- **Status:** Accepted for Phase 1 implementation (pending owner review)
- **Date:** 27 December 2026
- **Scope:** Engineering foundation only; no product/business-policy decisions

## Context

Roadmap Phase 1 requires a reproducible monorepo foundation for client, API, shared contracts and database, using the approved technology direction in the PRD and `docs/architecture.md`: React/Vite/TypeScript/Tailwind, Node.js/Express/TypeScript, PostgreSQL/Prisma, Zod, REST under `/api/v1`.

## Decisions

1. **Monorepo tooling:** Use npm workspaces with three packages: `client/`, `server/`, `shared/` (`@maralink/shared`). No additional monorepo framework (no Turborepo/Nx) is introduced.
2. **Shared contracts:** Shared package is written in TypeScript and compiled to CommonJS `dist/` with declarations. Server and client both import from `@maralink/shared`. Root scripts build `shared` before typechecking, testing or running the other packages.
3. **Server module format:** CommonJS with strict TypeScript; development uses `tsx watch`; production build is `tsc` to `server/dist`. Modular monolith boundaries from `architecture.md` §5 are reserved for later phases; Phase 1 only provides health/readiness infrastructure.
4. **Configuration:** Environment variables are validated at startup with Zod (`server/src/config/env.ts`). Validation errors list variable names only, never values. `.env.example` documents variable names and safe local defaults; real `.env` files are ignored by Git.
5. **Logging:** Pino structured JSON logs with redaction of authorization headers, cookies, passwords, tokens and `DATABASE_URL`. Request IDs are validated or generated per request.
6. **API conventions:** `/api/v1` base path, `{ data }` success envelope, `{ error: { code, message, requestId, details? } }` error envelope, Zod validation middleware, central error handler that hides internal error details for 500 responses.
7. **Database:** Prisma with PostgreSQL. The initial migration creates only the foundation `system_configuration` table. Inventory constraints (`btree_gist` exclusion constraint) will be added in the phase that implements seat allocations, per `docs/database.md` §8.
8. **Frontend shell:** React 18 + Vite 6 + Tailwind CSS 3.4, tokens from `design-system.md` in CSS variables and Tailwind theme, Lucide icons, minimal EN/SW translation dictionary. No business workflows or API authorization logic are implemented.
9. **CI and branch strategy:** Not configured. The owner has not yet confirmed the repository/CI operating model (`roadmap.md` §18) and instructed that CI setup wait. Branch protection and remote hosting are deferred.

## Consequences

- A clean checkout can install, migrate, build, typecheck, lint and test using documented commands in `README.md`.
- Adding a new shared contract requires rebuilding `shared` (handled by root scripts).
- Phase 2 can add identity/authorization modules inside `server/src` without changing the build or API conventions.
