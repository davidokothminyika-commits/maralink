# Maralink — Project Progress

**Project:** Maralink — Safari Nywee  
**Document:** Project progress register  
**Version:** 1.1  
**Last updated:** 27 December 2026  
**Status:** Documentation baseline plus installed agent skills; application implementation not yet started

---

## 0. Document map

Start with [`AGENTS.md`](./AGENTS.md) (auto-loaded agent entry point and authority order). Use this register to navigate the project:

- Root: [`AGENTS.md`](./AGENTS.md) · [`progress.md`](./progress.md) · [`roadmap.md`](./roadmap.md) · [`skills-lock.json`](./skills-lock.json)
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
| Architecture and technical direction | `PLANNED` | Target stack and high-level boundaries are documented; detailed architecture decisions and implementation validation remain. |
| Repository and development environment | `NOT STARTED` | No repository setup or implementation evidence is recorded in this progress baseline. |
| Application implementation | `NOT STARTED` | No feature implementation is claimed as complete in this document. |
| Automated testing | `NOT STARTED` | Test strategy is defined at a high level; project test infrastructure and test results are not yet evidenced. |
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

The current product baseline is a Kenyan multi-operator bus-ticketing and transport-management platform.

### Confirmed V1 direction

- Passenger web application with installable PWA capability.
- Operator portal for company, office, fleet, route, schedule, fare and booking operations.
- Maralink administration portal for operator governance, approvals, oversight and platform configuration.
- Boarding experience suitable for conductor use, including QR and manual verification and a controlled offline-capable workflow.
- Kenyan Shillings (KES) and M-Pesa as the V1 payment direction.
- English and Kiswahili at launch across passenger, operator, boarding and transactional notification experiences.
- One-way and return journeys, including linked bookings and journeys involving different operators.
- Operator-configured segment-based seat sales, subject to platform rules and inventory integrity.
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

**Status:** `PLANNED`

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

**Status:** `NOT STARTED`

No implementation completion is claimed for:
- Authentication, identity verification and role-based access.
- Operator/company and booking-office management.
- Fleet, vehicle seat layouts and capacity management.
- Locations, routes, intermediate stops and route approval.
- Schedules, fares and pricing rules.
- Search, booking, journey legs and seat inventory.
- Payment initiation, callback handling, reconciliation and refunds.
- Ticket generation and passenger notifications.
- Boarding manifests, QR scanning and offline synchronization.
- Commission, settlement records and financial reporting.
- Administration, audit and operational support tooling.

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

The next work should follow the roadmap and be authorized as bounded phases.

1. Confirm the repository root and establish the approved monorepo structure.
2. Create architecture decision records for security boundaries, authentication, booking/seat concurrency, payment lifecycle and offline boarding.
3. Define local development and automated test environments.
4. Implement the project foundation and verify it before proceeding to business modules.
5. Resolve policy decisions only when required by the next implementation phase; do not block unrelated foundation work on every future commercial detail.
6. Update this file with actual repository, test and review evidence after each completed phase.

## 10. Change log

| Version | Date | Change |
|---|---|---|
| 1.0 | 27 Dec 2026 | Initial baseline created from the current SRS, PRD v1.1 and project agent instructions. |
| 1.1 | 27 Dec 2026 | Linked root document map, corrected filename references, and recorded installation and documentation of project agent skills. No implementation started. |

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
