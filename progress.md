# Maralink — Project Progress

**Project:** Maralink — Safari Nywee  
**Document:** Project progress register  
**Version:** 1.1  
**Last updated:** 27 December 2026  
**Status:** Documentation baseline, installed agent skills and Phase 1 engineering foundation implemented (in review); single-company configuration decision recorded; application business features not yet started

---

## 0. Document map

Start with [`AGENTS.md`](./AGENTS.md) (auto-loaded agent entry point and authority order). Use this register to navigate the project:

- Root: [`AGENTS.md`](./AGENTS.md) · [`progress.md`](./progress.md) · [`roadmap.md`](./roadmap.md) · [`README.md`](./README.md) · [`skills-lock.json`](./skills-lock.json)
- Decisions: [`docs/adr/0001-phase1-foundation.md`](./docs/adr/0001-phase1-foundation.md)
- Requirements: [`docs/Maralink_PRD_v1.1.md`](./docs/Maralink_PRD_v1.1.md)
- Design and architecture: [`docs/architecture.md`](./docs/architecture.md) · [`docs/design.md`](./docs/design.md) · [`docs/design-system.md`](./docs/design-system.md) · [`docs/database.md`](./docs/database.md) · [`docs/animate.md`](./docs/animate.md)
- Security and compliance: [`docs/security.md`](./docs/security.md) · [`docs/legal-compliance-architecture.md`](./docs/legal-compliance-architecture.md)
- Testing and delivery: [`docs/testing.md`](./docs/testing.md) · [`docs/deployment.md`](./docs/deployment.md)
- Agent tooling: [`docs/agent-skills.md`](./docs/agent-skills.md) and `.agents/skills/`

Use the exact file names shown above (the root agent entry point is uppercase `AGENTS.md`). Update this map whenever documents are added, renamed, or moved.

## 1. Purpose

This document is the current project-level record of Maralink delivery progress. It records verified accomplishments, current status, blockers, decisions still required, and the next controlled work items.

It is a living status document. Update it when work is completed and verified, when a decision is approved, or when a blocker materially changes. Do not mark work complete merely because it has been planned, discussed, generated, or partially implemented.

## 2. Status and evidence rules

Use the following status values consistently:

| Status | Meaning |
|---|---|
| `NOT STARTED` | Work has not begun. |
| `PLANNED` | Scope and intended outcome are documented, but implementation has not begun. |
| `IN PROGRESS` | Work is actively being implemented. |
| `BLOCKED` | Work cannot proceed safely or correctly until a dependency or decision is resolved. |
| `IN REVIEW` | Work is implemented and awaiting review or required verification. |
| `PARTIAL` | Some work is complete, but one or more mandatory acceptance conditions remain unmet. |
| `VERIFIED` | Acceptance criteria and required tests/evidence have passed. |
| `DEFERRED` | Intentionally moved out of the current delivery scope. |
| `CANCELLED` | Explicitly removed from the project scope by the owner. |

### Evidence standard

A status of `VERIFIED` requires traceable evidence, such as:
- The relevant source change or document version.
- Passing automated test results where applicable.
- Manual or user-acceptance evidence where required.
- Security, privacy, payment, concurrency, or operational evidence appropriate to the change.
- Confirmation that the work did not violate an approval gate or introduce unapproved scope.

A plan, prompt, task list, or passing isolated unit test is not by itself proof that a complete feature is verified.

## 3. Executive status

| Area | Current status | Notes |
|---|---|---|
| Product definition | `VERIFIED` | Core product scope and operating model documented in the SRS and PRD. |
| Requirements refinement | `IN PROGRESS` | Detailed requirements and interview decisions have been incorporated into PRD v1.1; unresolved policies remain explicit. |
| Agent operating instructions | `VERIFIED` | Root [`AGENTS.md`](./AGENTS.md) prepared as the project-wide agent instruction baseline, with a linked document map. |
| Agent design/animation skills | `VERIFIED` | 17 skills from `emilkowalski/skills` installed under `.agents/skills/`, pinned in `skills-lock.json`, and documented in [`docs/agent-skills.md`](./docs/agent-skills.md). Skill installation only; no UI implementation. |
| Delivery roadmap | `PLANNED` | This roadmap establishes ordered phases and gates; dates and estimates are not committed. |
| Architecture and technical direction | `IN REVIEW` | Target stack and boundaries documented; Phase 1 foundation decisions recorded in ADR 0001; later ADRs remain. |
| Repository and development environment | `IN REVIEW` | Phase 1 monorepo, local PostgreSQL, Prisma migration workflow, API health/readiness and web shell built and verified locally; awaiting owner review. |
| Application implementation | `NOT STARTED` | No business feature implementation is claimed. Only the Phase 1 application shell exists. |
| Automated testing | `PARTIAL` | API foundation tests (health/readiness, env validation, log redaction) pass locally; business-module coverage not started. |
| Integrations | `NOT STARTED` | Daraja, messaging, maps/routing and other external integrations require provider decisions, credentials and controlled validation. |
| Deployment and operations | `NOT STARTED` | Hosting, monitoring, backup, recovery and production readiness have not been evidenced. |

**Overall project assessment:** Maralink has an established product and requirements baseline and is ready to proceed into controlled architecture and foundation planning. It is not represented as implemented, tested end-to-end, production-ready, or launched.

## 4. Verified project artefacts

| Artefact | Version / date | Status | Notes |
|---|---|---|---|
| Software Requirements Specification and Development Blueprint | SRS v1.0 — 27 Dec 2026 | `VERIFIED` | Baseline product requirements and initial development blueprint. |
| Product Requirements Document | PRD v1.1 — 27 Dec 2026 | `VERIFIED` | Expanded requirements, workflows, acceptance criteria, constraints and unresolved decisions. |
| [`AGENTS.md`](./AGENTS.md) | v1.1 — 27 Dec 2026 | `VERIFIED` | Root-level instructions for coding agents, safety boundaries, project conventions, and linked document map. |
| [`progress.md`](./progress.md) | v1.1 — 27 Dec 2026 | `VERIFIED` | Project progress baseline and linked document register. |
| [`roadmap.md`](./roadmap.md) | v1.1 — 27 Dec 2026 | `VERIFIED` | Ordered delivery phases, dependencies and phase gates. |
| [`docs/agent-skills.md`](./docs/agent-skills.md) and `.agents/skills/` | 27 Dec 2026 | `VERIFIED` | 17 `emilkowalski/skills` installed for OpenCode and documented for project use; `skills-lock.json` pins source commit and hashes. Verified with `npx skills@latest list`; not a product feature. |

`VERIFIED` in this table means the listed documentation artefact has been prepared as a project document. It does not mean the product functionality described by that artefact has been implemented.

## 5. Product baseline

The current product baseline is a Kenyan bus-ticketing and transport-management platform operated as a single bus company (Maralink).

### Confirmed V1 direction

- Passenger web application with installable PWA capability.
- Operator portal for company, office, fleet, route, schedule, fare and booking operations.
- Maralink administration portal for operator governance, approvals, oversight and platform configuration.
- Boarding experience suitable for conductor use, including QR and manual verification and a controlled offline-capable workflow.
- Kenyan Shillings (KES) and M-Pesa as the V1 payment direction.
- English and Kiswahili at launch across passenger, operator, boarding and transactional notification experiences.
- One-way and return journeys, including linked bookings; all legs of a booking/return are on the Maralink company.
- Company-configured segment-based seat sales, subject to platform rules and inventory integrity.
- SMS and in-app notifications as the minimum channels; additional channels only where available and appropriately consented.
- Responsive web/PWA delivery. Native Android and iOS applications are not part of the current V1 scope.

### Key operating rules

- Operators propose routes and fares; Maralink approval is required before publication.
- Maralink must not change an operator's proposed price without operator approval.
- Operators configure whether segment-based seat sales are permitted, within platform controls.
- Confirmed booking and fare/policy snapshots must remain historically stable.
- Late payment must never displace an already confirmed passenger. Alternative seating requires passenger acceptance; otherwise an approved alternative-trip or refund path applies.
- The original operator is responsible for providing a replacement bus after a pre-departure breakdown. Passenger choice and transparent refund/alternative arrangements must be respected.
- Operator cancellation requests require Maralink decision; emergency overrides require authorization, reason capture and audit.
- Financial history must be auditable; corrections use compensating records rather than destructive alteration.

Refer to the approved PRD ([`docs/Maralink_PRD_v1.1.md`](./docs/Maralink_PRD_v1.1.md)) and [`AGENTS.md`](./AGENTS.md) for the complete rules. If this summary conflicts with a later approved requirement or decision, record the change and update this document.

### Single-company configuration decision

- Maralink is a single bus company. Other companies, if any rows exist, are hidden historical data: they must not be searchable, bookable, or used for staff assignments.
- All accessible business data is scoped to the Maralink company.
- Return journeys keep all legs on the Maralink company.
- Staff roles are: Passenger; Administrator (staff and settings); Operations (buses, routes, trips, fares); Finance (payments, reconciliation, refunds); Boarding. One person may hold several roles.
- The permission table is recorded in the S4 slice record.

## 6. Delivery progress by workstream

### 6.1 Product and requirements

**Status:** `IN PROGRESS`

Completed:
- Initial SRS and development blueprint prepared.
- Requirements interviews and owner decisions incorporated into the requirements baseline.
- PRD v1.1 prepared with functional domains, acceptance criteria, non-functional targets, operating rules and unresolved decisions.
- Root agent instructions prepared and linked to all project documents.
- Project-level design/animation skills installed and documented for agent use (`docs/agent-skills.md`).

Remaining:
- Resolve policy values that affect implementation and production operations.
- Maintain requirement-to-design-to-test traceability as implementation begins.
- Obtain appropriate legal, privacy and payment-regulatory review before production activation of relevant workflows.

### 6.2 Architecture and technical foundation

**Status:** `IN REVIEW` (Phase 1 implementation complete and verified locally; awaiting owner review)

Completed (27 Dec 2026):
- npm workspaces monorepo: `client/`, `server/`, `shared/` (`@maralink/shared`), with `docs/` unchanged.
- TypeScript strict configs, ESLint 9 flat config, Prettier config and root build/typecheck/lint/test scripts.
- Server: Express API under `/api/v1`, Zod-validated startup configuration (values never echoed), Pino structured logs with secret redaction, request IDs, consistent success/error envelopes, Zod request validation middleware, central error handler, `GET /api/v1/health` (liveness) and `GET /api/v1/ready` (PostgreSQL readiness, `503 SERVICE_NOT_READY` on failure).
- Database: PostgreSQL 18 local cluster (`.local/`, ignored), `maralink_dev` and `maralink_test` databases, Prisma schema with foundation `SystemConfiguration` table and initial migration `20261227175702_init` applied to both databases.
- Client: React + Vite + TypeScript + Tailwind CSS application shell using `design-system.md` tokens, Lucide icon, EN/SW translation keys and language toggle, and an API health indicator. No business workflow implemented.
- Shared contracts: API envelopes, error codes, locale types and health/readiness Zod schemas.
- Documentation: `README.md` setup/commands, `docs/adr/0001-phase1-foundation.md`.

Verification performed (27 Dec 2026, local, PostgreSQL 18.6 on port 55432):
- `npm run typecheck` — passed (shared, server, client).
- `npm run lint` — passed.
- `npm test` — passed: 3 files, 11 tests (health/readiness including real PostgreSQL readiness, 503 on failure without leaking internals, env validation, logger redaction).
- `npm run build` — passed (shared CJS build, server `tsc`, client Vite build).
- Live API check: `GET /api/v1/health` 200, `GET /api/v1/ready` 200 (`database: ok`), unknown route 404 error envelope; server logs contain request IDs and no secrets.
- Prisma migration applied to `maralink_dev` and `maralink_test` with `prisma migrate dev` / `prisma migrate deploy`.

Not completed / deferred:
- CI configuration added on branch `ci/github-actions` (GitHub Actions; not yet executed in GitHub Actions; no commit). Branch strategy and remote hosting decision still open.
- Client UI was built but not visually reviewed in a browser by the agent; owner should view it.
- No business modules, authentication, authorization or audit logging (Phase 2+).

Remaining:

Target direction:
- React, Vite, TypeScript and Tailwind CSS for the client.
- Node.js, Express and TypeScript for the API.
- PostgreSQL and Prisma for persistence and schema management.
- REST API under `/api/v1`.
- Zod or equivalent shared validation boundaries.
- A monorepo structure with client, server, shared code and documentation.

Remaining:
- Confirm repository structure and development conventions.
- Produce architecture decisions for authentication/session handling, authorization boundaries, booking concurrency, payment integration, offline boarding and observability.
- Validate critical technical assumptions with small, isolated proofs of concept before committing to complex implementation.
- Define local development, test and CI environments without exposing secrets or using production data.

### 6.3 Core platform modules

**Status:** `PARTIAL` (Phase 2 slices 1–5 partial; Phase 3 PARTIAL; Phase 4 PARTIAL with deferrals recorded)

Completed (Phase 2 slices 1–4, verified locally 28 Dec 2026):
- Authentication, identity verification and role-based access (slices 1–3): OTP request/verify, login, sessions, logout, refresh tokens with rotation and family revocation, role/permission enforcement.
- Operator/company and booking-office management (slice 4): company CRUD, submit/review/approve/reject state machine, booking office CRUD with tenant isolation.
- Company documents and audit (slice 5, partial): document upload/review/verify/reject endpoints and audit event recording implemented; admin user management endpoints implemented; admin user management tests added.
- OTP rate limiting persisted in the database (added 28 Dec 2026): resend cooldown, per-phone request cap, per-IP request cap, and maximum wrong attempts per code before the code is invalidated. Limits are read from `system_configuration` and enforced in `otp.service.ts`; migration `20261228100000_add_otp_limits` seeds unapproved default values.

Not completed:
- Account recovery workflow (deferred — unresolved policy/decision).
- Location and platform configuration management (deferred — unresolved policy/decision).
- Fleet, vehicle seat layouts and capacity management: Phase 3 backend implemented (PARTIAL).
- Locations, routes, intermediate stops and route approval: Phase 3 backend implemented (PARTIAL).
- Schedules, fares and pricing rules: Phase 3 backend implemented (PARTIAL).
- Search, booking, journey legs and seat inventory: Phase 4 PARTIAL implemented (see Phase 4 section below).
- Payment initiation, callback handling, reconciliation and refunds (Phase 5+).
- Ticket generation and passenger notifications (Phase 6+).
- Boarding manifests, QR scanning and offline synchronization (Phase 7+).
- Commission, settlement records and financial reporting (Phase 8+).

Verification performed (28 Dec 2026, local, PostgreSQL 18.6 on port 55432, `maralink_dev`):
- `npm run typecheck` — passed.
- `npm run lint` — passed.
- `npm test` — passed: 7 files, 74 tests (auth with OTP rate-limit tests for resend cooldown, per-phone cap, per-IP cap, wrong-attempt cap and concurrent wrong attempts; companies; admin-users; health; env; cors; logger).
- Migration status on `maralink_dev`: clean after `prisma migrate reset` and reapply.
- Fresh-DB migration deploy test: `prisma migrate deploy` applied cleanly to `maralink_migrate_test`; schema matched `schema.prisma`; all checks passed.

Deferred (unresolved decisions, not implemented):
- Account recovery: no approved policy or workflow for account recovery; marked `DEFERRED`.
- Location and platform configuration management: no approved scope or data model; marked `DEFERRED`.

### Phase 3 — Operator, fleet and transport configuration (PARTIAL, 28 Dec 2026)

Completed (backend):
- Locations: admin-managed Location model, 13 initial locations seeded as APPROVED without coordinates, operator request flow, approve/reject.
- Fleet: Vehicle (approved companies only), SeatLayout (JSON, capacity must match seat count, locked flag).
- Routes: Route + RouteStop, proposal/submit/review/approve/reject/publish flow, ordered stops.
- Trips: Trip + TripStop, vehicle double-booking prevention, requires approved route + approved fare, publishes.
- Fares: Fare with direct origin-destination amount in KES, proposal/submit/review/approve/reject. Fare precedence: direct fares only; platform pricing rules and fallback pricing deferred (PRD silent beyond configured fallback).
- Dev tools (local only): bootstrap-admin, mock OTP exposure, seed-sample. Disabled in production (NODE_ENV !== production).
- Migrations: phase3_slice1_locations, phase3_slice2_fleet, phase3_slice3_routes_trips_fares, plus fix_otp_index_names. Fresh DB migrate deploy verified.
- Client: React app with routing and screens for auth/dev/companies/locations/vehicles/routes/fares/trips/admin users.
- Audit: approval/rejection flows record via existing audit; company/office isolation tests exist for companies; new endpoints follow same patterns.

Not completed / deferred:
- Policy values (cancellation cutoffs, fees, materiality thresholds, manifest validity) — deferred, recorded in Open Decisions.
- Map display — deferred, recorded in Open Decisions.
- Screens still needed: passenger search/booking, operator manifests, boarding PWA, offline, reporting dashboards.
- Tenant isolation tests added for Phase 3 endpoints (vehicles, seat layouts, routes, stops, fares, trips, location requests) in `server/tests/phase3-isolation.test.ts` (24 tests). Service hardening: `getRoute`, `listStops`, `getFare`, `getTrip`, `createTrip`, `publishTrip` now enforce company ownership for operators; `location-service.requestNew` verifies the operator owns the company. Admin-only actions (location create/approve/reject, route/fare review/approve/reject) return 403 for operators. Cross-tenant reads return 403.
- Account recovery, location/platform configuration management — deferred.

Verification performed:
- `npm run typecheck` — passed (shared, server, client).
- `npm run lint` — passed.
- `npm test` — passed: 10 files, 119 tests (auth; companies; admin-users; phase3; phase3-isolation; dev-tools; health; env; cors; logger).
- `migrate deploy` on fresh DB (maralink_fresh) — passed.
- `migrate deploy` on test DB (maralink_test) — passed.
- Dev server started; dev bootstrap-admin, OTP request, OTP exposure, seed-sample exercised via curl — passed.
- Browser click-through of all screens — not performed by agent; reported as untested.

OTP rate-limiting notes:
- OTP limits are stored in `system_configuration` so they survive restarts.
- Default caps used in tests: 5 requests per phone per 10-minute window, 10 requests per IP per 10-minute window, 5 wrong attempts per code, 30-second resend cooldown.
- Values are configurable and required in production; defaults are marked as unapproved.
- Tests clear cooldown between requests in per-phone and per-IP cap tests so the caps are tested in isolation from the resend cooldown.

### Phase 4 — Booking and inventory engine (PARTIAL, 28 Dec 2026)

- Status: PARTIAL
- Scope: passenger search, seat inventory and hold engine, seat map, one-way, return and multi-leg bookings, owner-only booking retrieval and seat change. Branch `phase4-booking-inventory`; no commit.
- Completed:
  - Schema and migrations: `Booking`, `BookingLink`, `BookingLeg`, `BookingPassenger`, `SeatAllocation` models and enums; migrations `20261228130000_phase4_booking_inventory` (tables, FKs, generated `journey_range int4range`, `btree_gist` exclusion constraint `seat_allocations_no_active_overlap`, default configuration seeds) and `20261228130500_phase4_passenger_allocations` (allows multiple legs per passenger). Applied to `maralink_test` and `maralink_dev`.
  - Search and availability: public `GET /api/v1/search/locations`, `GET /api/v1/search` and `GET /api/v1/trips/:tripId/availability`; approved locations, published trips and exact approved fares only; server-calculated fares; availability follows chosen boarding and alighting stops; segment-based resale follows trip configuration, with segment sales disabled only allowing origin-to-destination whole-trip blocking.
  - Holds and booking creation: authenticated `POST /api/v1/bookings`, `GET /api/v1/bookings`, `GET /api/v1/bookings/:id`, `PATCH /api/v1/bookings/:id/seats`. Bookings stay `PENDING_PAYMENT`; no paid or confirmed state path; no “confirmed”/“paid” UI wording. Hold duration is configurable (default 600 seconds) and active holds per user are configurable (default 2). Hold expiry is enforced by server time and lazy expiry updates.
  - Idempotency and hold loyalty: per-user idempotency key returns the original booking on retry/double-click; seat changes keep the original `holdExpiresAt`; expired/invalid requests roll back.
  - All-or-nothing and locking: multiple seats, multiple legs in one booking, and linked return bookings (including cross-operator returns) are transactional; advisory locks use a fixed order (idempotency, user hold quota, sorted seat keys; seat change locks booking then sorted seat keys); overlap is also enforced by the database exclusion constraint.
  - Owner-only access: users only list, read or change their own bookings; other users receive 403/404 without booking data.
  - Client screens: search (`/search`), booking and seat selection (`/book`), bookings list (`/bookings`), booking detail (`/bookings/:id`), hold countdown and helper formatting. Seat map is own CSS/SVG drawn from the saved vehicle seat layout and labels: top view with rounded body, driver/steering wheel at front right, door area, central aisle with two seats each side, driver and crew seats grey and non-selectable; green available, orange selected, blue unavailable; icons/patterns, legend, ARIA labels and keyboard-operable tap targets; horizontal on desktop and vertical on phones with driver at top. Selected seats, server fare total and hold countdown show below the map; conflicts show a clear message and refresh availability.
  - Browser tests and screenshots: `tests/e2e/phase4.spec.ts` uses phone and desktop sizes and saves `docs/screenshots/phase4-seatmap-desktop.png`, `docs/screenshots/phase4-seatmap-phone.png` and `docs/screenshots/phase4-booking-held-desktop.png`. Playwright `webServer` commands use direct Node invocations (server build + `node dist/server.js`, Vite via `node ../node_modules/vite/bin/vite.js`) to avoid Windows `.cmd` shim crashes.
- Not completed / deferred:
  - Booking confirmation and payment: deferred to Phase 5. Phase 4 bookings remain `PENDING_PAYMENT`; there is no payment provider, paid state or confirmation flow. Fare snapshots are saved at hold creation.
  - Guest booking: deferred by decision. Only signed-in, verified active users can book; no guest checkout path.
  - Cancellation and rescheduling: deferred (owner policies D-01/D-02 unresolved), including independent rescheduling of an eligible return leg. Booking/leg/link schema supports later policy work.
  - Scheduled background hold-expiry worker: not added. Expiry is enforced by server time in queries and stale holds are expired transactionally before new holds; expired seats are released on access.
  - Operator/administrator booking views and booking management: deferred; owner-only booking access implemented per decision.
  - Localization of new passenger screens: new screens use English labels only; Kiswahili translation not completed for these screens.
- Verification performed (28 Dec 2026, local):
  - Server TypeScript check: passed (`tsc -p server/tsconfig.json --noEmit`).
  - Client TypeScript check: passed (`tsc -p client/tsconfig.json --noEmit`).
  - ESLint: passed on changed client auth/company/seat-map files (`client/src/useCompanies.ts`, `client/src/SeatMap.tsx`, `client/src/auth.tsx`).
  - Unit/integration suite (`vitest run`, `maralink_test`, prior session): 12 files, 146 tests passed, including `server/tests/phase4.test.ts` (18 tests with real PostgreSQL and parallel HTTP requests for overlapping seat conflicts, adjacent non-overlap resale, DB constraint rejection, expired hold release, server price snapshot, double-click/retry idempotency, hold limit, configurable hold duration, seat change without extension, all-or-nothing multi-seat/legs/return, owner-only access and stop-based availability). Not rerun after the client-only `useCompanies.ts` / legend edits.
  - Browser suite (Playwright, `maralink_test`): 12 tests passed across two runs after fixing a logout race in `client/src/useCompanies.ts` (unauthenticated `GET /api/v1/companies` causing a 401 redirect storm during logout) and aligning the seat-map legend swatch icon/stripe with the seat buttons — `tests/e2e/full-path.spec.ts` (3/3 passed, 1.2m) and `tests/e2e/phase4.spec.ts` + `tests/e2e/smoke.spec.ts` (9/9 passed, 56.3s), with `docs/screenshots/phase4-seatmap-desktop.png`, `docs/screenshots/phase4-seatmap-phone.png` and `docs/screenshots/phase4-booking-held-desktop.png` saved and inspected.
  - Note: a single combined 12-test Playwright invocation stalled after test 1 with `--reporter=list` and was canceled; the two split invocations above completed cleanly.
- Evidence: `server/tests/phase4.test.ts`, `tests/e2e/phase4.spec.ts`, `docs/screenshots/phase4-seatmap-desktop.png`, `docs/screenshots/phase4-seatmap-phone.png`, `docs/screenshots/phase4-booking-held-desktop.png`, migrations above.
- Risks or blockers: Phase 4 remains PARTIAL until payment confirmation and cancellation/rescheduling policy are implemented; hold expiry without a background worker relies on request-time cleanup, which is safe for new holds but leaves stale rows until next access. Browser automation on this machine needs explicit `DATABASE_URL` set to the test database and direct Node server commands.
- Owner decisions required: Phase 5 payment provider/flow; cancellation/rescheduling policy; whether guest booking is ever required.
- Next authorized action: owner review of Phase 4 screens, screenshots and PARTIAL status; then authorize Phase 5 payments/ticketing/notifications or resolve deferred policies separately.
- Commit / PR: not created.

### 6.4 Quality, security and compliance

**Status:** `PLANNED`

Required before relevant release gates:
- Unit, integration, API contract and end-to-end tests.
- Booking concurrency and overlapping-segment tests.
- Payment idempotency, callback authenticity and late-payment tests.
- Authorization and tenant/company-scope tests.
- Offline manifest signature, expiry, replay and synchronization tests.
- Security and privacy review, data retention/deletion controls and incident procedures.
- Backup restoration and disaster-recovery verification.
- Operational acceptance and support readiness.

### 6.5 External integrations

**Status:** `NOT STARTED`

Provider selection, contract review, credentials, sandbox access and production readiness are not confirmed in this baseline. No live integration is claimed.

## 7. Open decisions and blockers

These items must remain visible until resolved. Agents and contributors must not invent values or silently select providers.

| ID | Decision / dependency | Current position | Required before |
|---|---|---|---|
| D-01 | Passenger cancellation and rescheduling cutoffs | Operator-configurable within Maralink-approved minimum protections; exact values unresolved. | Policy implementation and production activation. |
| D-02 | Cancellation and rescheduling fee ceilings | Operator-configurable within approved limits; numerical ceilings unresolved. | Policy implementation and production activation. |
| D-03 | Replacement-bus materiality and passenger rejection conditions | Principles established; detailed thresholds/conditions require owner approval. | Disruption automation and production policy. |
| D-04 | Offline manifest maximum validity | Signed/versioned manifest approach established; maximum validity unresolved. | Offline boarding release. |
| D-05 | Offline device and scanner handover matrix | Controlled handover required; supported device/operating conditions need validation. | Boarding release. |
| D-06 | Commission rates and operator-specific free periods | Configurable models identified; exact values and commercial rules unresolved. | Commercial activation and financial reconciliation. |
| D-07 | Settlement cadence and provider fees | Authorized payment provider handles collection/settlement; contractual cadence and fees unresolved. | Payment production launch. |
| D-08 | Daraja production arrangement | Adapter-based integration direction; contracts, credentials and production approval not evidenced. | Live M-Pesa processing. |
| D-09 | Refund execution mechanism | Passenger outcomes and authorization controls established; provider-specific execution procedure unresolved. | Automated/operational refunds. |
| D-10 | SMS and additional notification providers | SMS and in-app are minimum; provider selection and delivery contracts unresolved. | Production notifications. |
| D-11 | Maps/routing service | OpenStreetMap/Leaflet direction documented; routing service selection unresolved. | Route planning features requiring routing. |
| D-12 | Support and incident SLAs | Not yet approved. | Operational launch. |
| D-13 | Legal, privacy and payment review | Applicable obligations and review areas identified; formal advice/assessment not evidenced. | Production activation of personal-data and payment workflows. |
| D-14 | Provisional NFR targets | PRD targets are provisional and require validation. | Performance/reliability acceptance and release. |

A decision is closed only when the owner-approved outcome is recorded in the appropriate requirements or decision document and reflected in implementation and tests where applicable.

## 8. Current risks

| Risk | Potential impact | Required response |
|---|---|---|
| Unresolved cancellation, rescheduling and replacement policies | Inconsistent passenger outcomes and disputes. | Resolve policy values and edge cases before activating affected workflows. |
| Seat inventory concurrency across journey segments | Double allocation or incorrect availability. | Design database-enforced invariants and test concurrent booking scenarios. |
| Late or missing payment callbacks | Incorrect booking/payment state or seat displacement. | Implement idempotent callbacks, provider status queries and late-payment policy tests. |
| Offline boarding across disconnected devices | Duplicate scans or inconsistent manifests. | Define limits, signed manifests, device handover and reconciliation procedures; do not promise global offline duplicate prevention. |
| Unconfirmed provider contracts and credentials | Integration delays or inability to launch. | Complete provider due diligence and sandbox validation before integration/release gates. |
| Privacy and regulatory obligations not formally assessed | Legal, operational and reputational exposure. | Obtain qualified review and implement data governance controls. |
| Provisional NFR assumptions | Inadequate performance, availability or recovery. | Validate targets with workload, monitoring and recovery tests. |

## 9. Next actions

Phase 1 is implemented and verified locally; it awaits owner review before Phase 2 is authorized.

1. Owner review of the Phase 1 foundation and exit criteria evidence.
2. Decide repository hosting/branch strategy and when CI may be configured.
3. Authorize Phase 2 (identity, access and administration) separately.
4. Create architecture decision records for security boundaries, authentication, booking/seat concurrency, payment lifecycle and offline boarding.
5. Resolve policy decisions only when required by the next implementation phase.

### Current status note (30 Dec 2026)

- Phase 5 is reported by the owner as merged, **PARTIAL** (refunds and SMS are mocked). Phase 5 evidence/details are not fully recorded in this register yet; record them before treating Phase 5 as verified.
- Phase 6 (boarding and offline operations) is authorized for planning only, on a new branch from `main`. No Phase 6 code is authorized until the owner approves the slice plan/decisions.
- **Deferred:** receipt and e-ticket redesign, including the styled PDF, is deferred (owner decision, 30 Dec 2026). Existing Phase 5 ticket/PDF behavior remains as-is until separately authorized.
- **Phase 6 scope change (owner, 2026-12-31): Phase 6 is online-only for now.** Offline manifests and offline scanning are deferred to a later phase. Offline/manifest UI and API are turned off behind a disabled flag (`OFFLINE_BOARDING_ENABLED=false` / `VITE_OFFLINE_BOARDING_ENABLED`); code is kept behind the flag. Boarding requires live server checks (no ticket shown valid without server response), shows clear “No connection” state, and records boarding only on Confirm. Socket.IO (approved) added for live passenger list/boarded-count updates (auth required, trip-staff limited, reload on reconnect). **Later offline phase note:** automatically download manifests only for the staff member's assigned trips in next 24 hours, never other companies' trips.
- **Phase 6 (boarding/online-only) implementation (PARTIAL, not fully verified):** branch `phase6-boarding-offline`, no commit. Implemented: schema/migration `20261230140000_phase6_boarding_offline` (boarding devices/manifests/events, trip assignments), BOARDING_STAFF role + permissions, Ed25519 manifest signing (private key server-only), manifest issue (one authoritative offline scanner per trip, handover warning/revoke), online scan + offline queue/sync endpoints, conflict recording/resolution endpoint, `/tickets/verify` now requires auth + `ticket:verify` permission, boarding scanner UI (`/boarding`) following mockup, staff assignment UI (`/staff`), Playwright test `tests/e2e/phase6-boarding.spec.ts` (online scan + offline scan/sync). Not complete/verified: full service-worker/PWA install/offline-shell caching, camera QR decode, full conflict-resolution UI, automatic post-sync/trip-end local data cleanup (unsynced scans never deleted), device/browser matrix evidence, production key management, and full acceptance evidence. **Real device testing is needed before launch** (Chrome on Android first per decision; other devices scan online only until verified). No applied migrations edited.

## 10. Change log

| Version | Date | Change |
|---|---|---|
| 1.0 | 27 Dec 2026 | Initial baseline created from the current SRS, PRD v1.1 and project agent instructions. |
| 1.1 | 27 Dec 2026 | Linked root document map, corrected filename references, and recorded installation and documentation of project agent skills. No implementation started. |
| 1.2 | 27 Dec 2026 | Recorded Phase 1 engineering foundation implementation and local verification evidence. CI and branch strategy remain deferred; Phase 2 not started. |
| 1.3 | 28 Dec 2026 | Added OTP rate limiting persisted in the database (resend cooldown, per-phone cap, per-IP cap, wrong-attempt cap) with configurable unapproved defaults, migration `20261228100000_add_otp_limits`, and tests including concurrent attempts. Verified locally: type check, lint, and 74 tests pass; migration status on `maralink_dev` is clean; fresh-DB migrate deploy applied cleanly. No commit; not deployed. |
| 1.4 | 28 Dec 2026 | Phase 3 tenant-isolation hardening: added `server/tests/phase3-isolation.test.ts` (24 tests) covering cross-company access for vehicles, seat layouts, routes, stops, fares, trips and location requests, plus admin-only action denial. Hardened `location-service`, `route-service`, `fare-service`, `trip-service` to enforce company ownership and scoping. Verified: type check, lint, and 119 tests pass. No commit; not deployed. |
| 1.5 | 28 Dec 2026 | Phase 3 UI usability fixes: token refresh now preserves the session ID; login/session carries company scope; company creation promotes the applicant session to OPERATOR_ADMIN; operators use the company from their account while admins choose a company by name; forms show loading, success and error messages and reload lists. Added Playwright browser E2E tests (`tests/e2e/full-path.spec.ts`, `tests/e2e/global-setup.ts`, `playwright.config.ts`) using the `maralink_test` database only. Verified locally: client/server type check and lint pass; 122 unit tests pass; 3 Playwright tests pass (full path 12 steps and admin token refresh). No commit; not deployed. |
| 1.6 | 28 Dec 2026 | Added pre-approval onboarding guard tests (applicant cannot add vehicles, layouts, routes, fares or trips; cannot approve own company; cannot see other companies; OPERATOR_ADMIN role survives logout/login) in unit and browser suites. Added explicit approved-company check for trip creation. Added shared test-database guard that refuses any database not named `maralink_test` even when `DATABASE_URL` is set. Unit and browser tests now reset and clean the test database so they pass in any order. Verified: type check and lint pass; 128 unit tests pass; 4 Playwright tests pass; unit tests also pass after browser tests; non-test `DATABASE_URL` runs refuse with exit code 1. No commit; not deployed. |
| 1.7 | 29 Dec 2026 | Added separate admin app (`admin-client/`) with TOTP setup/login, recovery codes, lockout, and screens for companies, documents, locations, routes, fares and admin users; required separate `TOTP_ENCRYPTION_KEY` with legacy AUTH_SECRET-key fallback and re-encryption; added `reset-admin-totp` server script with `admin_totp_reset` audit entry; added browser tests for admin approvals, recovery codes and lockout; added unit tests for legacy key fallback and reset. Verified locally: type check, lint, 158 unit tests and 15 browser tests pass. No commit; not deployed. |
| 1.8 | 29 Dec 2026 | Added Phase 9 work package 15 in `roadmap.md`: review query performance and indexes, then add caching for public reference data only if measurements show it is needed. Never cache availability, bookings, payments, sessions or permissions. Documentation only; no code changes, no commit. |
| 1.9 | 29 Dec 2026 | Added GitHub Actions CI workflow on branch `ci/github-actions` (`.github/workflows/ci.yml`): runs on pull requests and pushes to main; install, typecheck, lint, build, migrate deploy on an empty PostgreSQL database, unit tests, browser tests; test-only values generated in CI; browser report uploaded on failure; no deployment. Updated `playwright.config.ts` to emit an HTML report in CI. Not committed; not executed in GitHub Actions. |
| 1.10 | 30 Dec 2026 | Fixed Daraja "Pay now fails after a few seconds" defect on branch `fix/payment-flow` (uncommitted). Root cause: the STK-push status query issued ~2s after initiation can return HTTP 404 / an unparseable body while Safaricom is still processing the push; the old provider mapped every query/transport failure to `ResultCode 1`, which marked the payment `FAILED` and the client showed failure. Added an internal `indeterminate` status-query result: non-OK, unparseable, result-less, auth and network failures now leave the payment `PENDING`; only a definitive `ResultCode`/callback result changes state. `processCallback` uses an explicit callback result code when the query is indeterminate, and leaves callback events unprocessed while the outcome is unknown. Added safe Safaricom exchange logging (`step`, `httpStatus`, `errorCode`, `errorMessage`, plus `networkError`/`errorName` for transport failures) with no credentials, tokens, passwords, phone numbers or bodies logged; hardened `initiate` to throw on non-OK/malformed responses. Added `server/tests/payment-provider.test.ts` (8 fetch-stub tests incl. 404 Daraja error envelope, definitive success/failure, network/auth indeterminacy, log redaction) and 3 phase5 HTTP/DB regression tests (indeterminate status query keeps payment/booking pending; definitive failure fails; callback fallback and event processing). Verified locally: `tsc -p tsconfig.json` and `tsc -p tsconfig.build.json` pass; ESLint clean on changed files; full server suite 18 files / 194 tests pass with `DATABASE_URL=...maralink_test` (vitest run directly because the `pretest`/`test` `prisma generate` step fails in this environment with an EPERM rename). Live Safaricom sandbox was not reachable from this environment (oauth returned an empty 200 body even with configured sandbox credentials), so provider verification used fetch stubs; no live provider call is claimed. Playwright e2e not run: dev servers already occupy ports 4000/5173 and the e2e webServer/global-setup target the same stack and truncate `maralink_test`; stop the dev servers before `npm run test:e2e`. Follow-ups (not done): cache the Daraja OAuth token (currently fetched per status poll), add a client-side maximum polling duration with "check status later" guidance. No commit; not deployed. |
| 1.11 | 30 Dec 2026 | Payment hardening follow-up on `fix/payment-flow` (uncommitted), per owner review: (1) **No confirmation from a callback alone** — `processCallback` now confirms/issues tickets only after a definitive successful provider status query; a success callback with an indeterminate query leaves the payment `PENDING` and the event unprocessed for the client poll / 30s reconciliation to re-check; explicit failure callbacks may still record failure. Adds a forged-success-callback regression test plus a re-check-confirms test. (2) **Unguessable callback URL secret** — the callback route is now `POST /api/v1/payments/mpesa/callback/:callbackSecret`, compared with `PAYMENT_CALLBACK_SECRET` via SHA-256 + `timingSafeEqual`; missing/wrong secret returns 404 with no event; production startup requires a ≥32-char secret; request logging redacts the path segment (`sanitizeRequestPath`); `.env.example` documents generation. A dev secret was generated and written to git-ignored `server/.env`, and `DARAJA_CALLBACK_URL` there now ends with the secret segment (value shared with the owner out-of-band, not committed). (3) **Daraja token cache** — OAuth token cached until 60s before `expires_in`, with in-flight request coalescing; adds 3 provider tests (reuse, concurrent coalescing, expiry refresh). (4) **Client polling backoff** — `PaymentPage` polls every 2s for ~10s then backs off 4/5/7/10s capped; after ~2 minutes shows a localized "Still confirming" panel (EN + Kiswahili) with a "Check status now" button while continuing to poll; the wait is never shown as failure. Added `server/tests/request-context.test.ts` (4 redaction tests). Verification: server `tsc` and `tsconfig.build` pass; client `tsc --noEmit` passes; ESLint clean on all changed files; full server suite **19 files / 203 tests pass** with `DATABASE_URL=…maralink_test` (an initial full run under severe system commit pressure produced worker OOM/skips; after stopping the project's own dev servers with owner approval, the rerun was green). Playwright E2E (`npx playwright test`, `maralink_test`): the full run was 18 passed / 1 failed — the sole failure was the first cold admin-client login test timing out waiting for the phone input under severe system commit pressure (the same login page rendered and passed for the two later admin tests). After the machine restart stopped the project's manually-managed PostgreSQL cluster (`.local/postgres/data`, port 55432; restarted with the documented `pg_ctl -D .local/postgres/data -o "-p 55432" start`, which completed crash recovery) and memory was freed, `npx playwright test tests/e2e/admin.spec.ts --timeout=300000` passed 3/3, so all 19 E2E tests pass (including both Phase 5 payment browser flows). E2E-regenerated `test-results/` and screenshot artifacts were restored so the diff stays scoped. No commit; not deployed. |
| 1.12 | 30 Dec 2026 | Live Daraja sandbox STK-push probe (owner-authorized, KES 1, 2 runs, temporary arg-driven script deleted afterwards; no project code changed during the probe) validated OAuth/STK/query/callback against the real sandbox and found two provider defects, then fixed them with approval. Findings: (1) the app passes E.164 `+254…` as `PartyA`/`PhoneNumber`; Daraja rejects the leading `+` with HTTP 400 `400.002.02` "Invalid PhoneNumber" (real number run; no checkout created). (2) The live "still processing" status is HTTP 200 with `ResultCode 4999` / "The transaction is still under processing", which the prior code treated as definitive failure — the same premature-FAILED symptom via a different shape; the later terminal code was `1037` "DS timeout user cannot be reached". The digits-only sandbox test number `254708374149` was accepted (`ResponseCode 0`, checkout `ws_CO_…`) and Daraja delivered one callback to the secret URL; the local app answered `200 OK`, verifying ngrok → server → secret-callback routing end-to-end (the probe created no Payment row, so no event was persisted). Fixes in `DarajaPaymentProvider`: `toDarajaMsisdn` normalizes `+254…`/`07xx` to digits-only MSISDN for the STK body; `4999`/processing-description results are classified `indeterminate` (and excluded from error logging). Tests: +3 provider tests (MSISDN body for `+254` and `07xx`, 4999 indeterminate, processing-description fallback) and +1 Phase 5 regression (4999 poll leaves payment/booking pending). Verified: server `tsc` passes, ESLint clean, full suite **19 files / 207 tests pass** with `DATABASE_URL=…maralink_test`. Docs: `docs/architecture.md` callback/MSISDN notes updated. No commit; not deployed. |
| 1.13 | 30 Dec 2026 | Recorded owner status/decisions: Phase 5 reported merged as **PARTIAL** (refunds and SMS mocked); Phase 6 authorized for planning only on a new branch from `main` (no Phase 6 code until slice plan/decisions approved). Recorded deferral: receipt and e-ticket redesign, including the styled PDF, is deferred (existing Phase 5 ticket/PDF remains as-is until separately authorized). No code changes; no commit. |
| 1.14 | 01 Jan 2027 | Recorded owner decision: Maralink is a single bus company. Updated PRD, AGENTS.md, roadmap.md and progress.md accordingly: other companies remain as hidden historical data (not searchable, bookable, or used for staff assignments); all accessible data is scoped to the Maralink company; return journeys keep all legs on the Maralink company; new staff roles (Administrator, Operations, Finance, Boarding) with a permission table to be recorded in the S4 slice. |

---

## Update template

Use this compact structure when recording a phase update:

```markdown
### [Phase / workstream name]
- Status: NOT STARTED / IN PROGRESS / BLOCKED / IN REVIEW / PARTIAL / VERIFIED
- Scope:
- Completed:
- Not completed:
- Verification performed:
- Evidence:
- Risks or blockers:
- Owner decisions required:
- Next authorized action:
- Commit / PR: [identifier, or "not created"]
```

**Project rule:** Keep progress evidence-based. Do not convert a planned item into a completed item without verification, and do not imply that a feature is production-ready merely because its code or tests exist.
