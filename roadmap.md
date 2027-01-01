# Maralink — Product and Engineering Roadmap

**Project:** Maralink — Safari Nywee  
**Document:** Product and engineering delivery roadmap  
**Version:** 1.1  
**Last updated:** 27 December 2026  
**Planning status:** Baseline roadmap — phase order is proposed; dates, durations and staffing are not committed

---

## 0. Document map

Read [`AGENTS.md`](./AGENTS.md) first for authority order and approval gates. Navigate from there to [`progress.md`](./progress.md), this [`roadmap.md`](./roadmap.md), and the `docs/` directory: [`Maralink_PRD_v1.1.md`](./docs/Maralink_PRD_v1.1.md), [`architecture.md`](./docs/architecture.md), [`design.md`](./docs/design.md), [`design-system.md`](./docs/design-system.md), [`database.md`](./docs/database.md), [`legal-compliance-architecture.md`](./docs/legal-compliance-architecture.md), [`security.md`](./docs/security.md), [`agent-skills.md`](./docs/agent-skills.md), [`animate.md`](./docs/animate.md), [`testing.md`](./docs/testing.md), and [`deployment.md`](./docs/deployment.md).

## 1. Purpose

This roadmap organizes Maralink V1 delivery into dependency-aware phases. It identifies intended outcomes, work packages, prerequisites, exit criteria and decision gates.

It is an execution framework, not authorization to modify a repository, install dependencies, access external services, create production resources, commit, push or deploy. Each implementation phase must be separately authorized under [`AGENTS.md`](./AGENTS.md).

## 2. Product outcome

Deliver a secure, reliable, bilingual bus booking and transport-management platform for the Kenyan market, operated as a single bus company (Maralink).

The V1 product is expected to include:
- Passenger web/PWA booking experience.
- Operator portal for transport operations, scoped to the single Maralink company.
- Maralink administration portal, scoped to the single Maralink company.
- Booking, journey-leg and segment-aware seat inventory (all legs on the Maralink company).
- KES pricing and M-Pesa payment integration.
- Tickets, QR codes and passenger notifications.
- Conductor boarding workflows, including bounded offline capability.
- Commission records, settlement visibility and operational reporting.
- English and Kiswahili across launch experiences.

Other companies, if any rows exist, are hidden historical data: they must not be searchable, bookable, or used for staff assignments.

Native Android and iOS applications are outside the current V1 scope. The installable PWA is the planned web delivery model.

## 3. Planning principles

1. **Dependency order:** Complete and verify foundational capabilities before dependent modules.
2. **Vertical slices:** Deliver usable, testable workflows rather than disconnected screens or schema-only milestones.
3. **Security first:** Authentication, authorization, company/office/trip scoping and auditability are foundational.
4. **Inventory correctness:** Seat allocation must be enforced transactionally and at database level where appropriate.
5. **Payment correctness:** External callbacks are untrusted and may be duplicated, delayed or missing.
6. **Offline honesty:** Offline boarding must have explicit validity, synchronization and duplicate-detection limits.
7. **Traceability:** Every implemented requirement should map to design decisions, code and verification.
8. **Owner approval:** Business policy, external provider selection and release decisions remain with the project owner.
9. **Evidence-based gates:** A phase advances only after its exit criteria are met or an explicit exception is approved.
10. **No hidden scope expansion:** New requirements are recorded and assessed before being added to an active phase.

## 4. Roadmap at a glance

| Phase | Name | Primary outcome | Dependency | Initial status |
|---|---|---|---|---|
| 0 | Product and delivery baseline | Approved requirements, agent rules, roadmap and progress controls | None | `VERIFIED` for documentation baseline |
| 1 | Repository and engineering foundation | Reproducible development environment and secure application skeleton | Phase 0 | `PLANNED` |
| 2 | Identity, access and administration | Secure user, role, company and office foundation | Phase 1 | `NOT STARTED` |
| 3 | Operator, fleet and transport configuration | Approved locations, vehicles, seat layouts, routes, schedules and fares | Phase 2 | `NOT STARTED` |
| 4 | Booking and inventory engine | Search, holds, passenger details, booking legs and concurrency-safe seat allocation | Phases 2–3 | `PARTIAL` |
| 5 | Payments, ticketing and notifications | Payment lifecycle, ticket issuance and passenger communications | Phase 4 | `NOT STARTED` |
| 6 | Boarding and offline operations | Manifest management, QR/manual verification and controlled offline synchronization | Phases 3–5 | `NOT STARTED` |
| 7 | Financial management and reporting | Commission accounting, settlement visibility and financial reports | Phase 5; operational data from Phase 6 as needed | `NOT STARTED` |
| 8 | Disruptions and service recovery | Cancellation, breakdown, replacement, reseating, rescheduling and refunds | Phases 3–7 | `NOT STARTED` |
| 9 | System hardening and release readiness | Security, performance, resilience, UAT, operations and deployment | All V1-critical phases | `NOT STARTED` |
| 10 | Controlled launch and stabilization | Limited production rollout, monitoring and issue resolution | Phase 9 approval | `NOT STARTED` |

Phase 0 is documentation preparation, not software implementation. The current project baseline has not verified implementation of Phases 1–10.

**Single-company configuration (approved):** Maralink is a single bus company. Other companies, if any rows exist, are hidden historical data: they must not be searchable, bookable, or used for staff assignments. All accessible business data is scoped to the Maralink company. Return journeys keep all legs on the Maralink company.

## 5. Phase 0 — Product and delivery baseline

**Status:** `VERIFIED` for the documentation baseline.

### Outcomes
- Establish the product purpose, users, scope and business rules.
- Record requirements and interview decisions.
- Establish coding-agent operating rules and approval gates.
- Create a traceable progress and roadmap baseline.

### Deliverables
- SRS and development blueprint.
- PRD v1.1.
- Root [`AGENTS.md`](./AGENTS.md).
- Root [`progress.md`](./progress.md).
- Root [`roadmap.md`](./roadmap.md).
- Requirements groups and acceptance criteria.

### Exit criteria
- Product scope and V1 exclusions are explicit.
- Major business rules are documented.
- Unresolved decisions are visible rather than guessed.
- Development agents have clear authority boundaries.

## 6. Phase 1 — Repository and engineering foundation

**Status:** `PLANNED`

### Objective
Create a reproducible, maintainable monorepo foundation for the client, API, shared contracts and database.

### Work packages
1. Confirm repository location, ownership and branch strategy.
2. Establish the monorepo structure:
   - `client/` — React/Vite application.
   - `server/` — Express API, Prisma schema and migrations.
   - `shared/` — shared TypeScript types and validation contracts.
   - `docs/` — architecture decisions, specifications and operational documentation.
3. Configure TypeScript, linting, formatting and build scripts.
4. Establish environment-variable conventions and a safe `.env.example`.
5. Establish local PostgreSQL development configuration.
6. Configure Prisma and a controlled migration workflow.
7. Add health/readiness endpoints and structured server logging.
8. Add baseline automated checks and CI workflow, subject to owner approval.
9. Establish error handling, request validation and API versioning conventions.
10. Create the initial responsive application shell and design tokens without implementing unapproved business workflows.

**Completed prerequisite (not Phase 1 implementation):** Project-level design/animation skills from `emilkowalski/skills` are installed and documented in [`docs/agent-skills.md`](./docs/agent-skills.md). Repository setup, dependency installation, and application scaffolding remain `PLANNED` and require separate authorization.

### Exit criteria
- A clean checkout can install, build and run using documented steps.
- Client and server type checks pass.
- Database connection and Prisma migration workflow are reproducible.
- Secrets are not committed or printed in logs.
- Health/readiness behavior is tested.
- CI checks run successfully if CI has been authorized and configured.
- Repository structure and development commands are documented.

### Gate
Do not begin business-module implementation until the foundation is reviewed and verified.

## 7. Phase 2 — Identity, access and administration

**Status:** `PARTIAL` (slices 1–4 verified; slice 5 partial; deferrals: account recovery, location/platform configuration)

### Objective
Establish secure identity, authentication, authorization and the administrative operating structure.

### Work packages
1. User identity and phone-number verification. ✅ Implemented (slice 1).
2. Authentication, session/token lifecycle. ✅ Implemented (slices 1–2). Account recovery: `DEFERRED`.
3. Role-based access control for passenger, operator staff, conductor and Maralink administrators. ✅ Implemented (slice 3).
4. Company and office ownership relationships. ✅ Implemented (slice 4).
5. Company/office/trip-level authorization checks in backend services. ✅ Implemented (slice 4).
6. Operator application and approval workflow. ✅ Implemented (slice 4).
7. Licence/document submission and verification controls. ✅ Implemented (slice 5, partial).
8. Administrative user management and audit events. ✅ Implemented (slice 5, partial).
9. Initial location and platform configuration management. `DEFERRED`.

### Key requirements
- Do not reveal whether a phone number has an account before the required verification step. ✅ Verified.
- Do not create shared default passwords for automatically created passenger accounts. ✅ Verified.
- Enforce authorization in the backend; frontend route hiding is not an access-control mechanism. ✅ Verified.
- Scope operator data by company and office, and trip data by authorized operational assignment. ✅ Verified.
- Record sensitive administrative actions in an audit trail. ✅ Verified (partial — admin user management and document actions).

### Exit criteria
- Authentication and recovery flows pass automated tests. ✅ Auth tests pass; recovery deferred.
- Unauthorized cross-company and cross-office access is denied and tested. ✅ Verified.
- Role permissions are documented and tested. ✅ Verified.
- Operator approval and document access are auditable. ✅ Verified (partial).
- Security review of the identity/access foundation is complete. Not yet performed.

### Verification performed (28 Dec 2026, local, PostgreSQL 18.6 on port 55432):
- `npm run typecheck` — passed.
- `npm run lint` — passed.
- `npm test` — passed: 7 files, 64 tests (auth, companies, admin-users, health, env, cors, logger).

### Deferrals
- Account recovery: no approved policy or workflow; marked `DEFERRED`.
- Location and platform configuration management: no approved scope or data model; marked `DEFERRED`.

## 8. Phase 3 — Operator, fleet and transport configuration

**Status:** `PARTIAL` (backend slices 1-3 implemented: locations, fleet/seat layouts, routes/stops, trips, fares; screens in progress)

### Objective
Enable approved operators to configure the transport services from which passengers can book.

### Work packages
1. Company profile and booking-office management.
2. Fleet and vehicle records.
3. Seat-layout editor or controlled layout configuration.
4. Capacity and seat-label validation.
5. Initial location catalogue and approved additional stops.
6. Route proposal and Maralink approval workflow.
7. Ordered route stops and intermediate-stop management.
8. Route map display using the approved map approach.
9. Schedule and trip-instance management.
10. Origin-destination fare configuration and pricing approval.
11. Operator-specific policies within platform-approved limits.

### Initial location baseline
The initial location set documented in the PRD includes Nairobi, Mombasa, Kakamega, Bungoma, Kisumu, Eldoret, Homa Bay, Kisii, Busia, Migori, Nyamira, Vihiga and Siaya. Additional stops may be introduced through the approved administrative process.

### Key requirements
- Operators propose routes; Maralink approves them before publication.
- Operators propose fares; Maralink approval is required before publication.
- Maralink must not alter an operator's proposed price without operator approval.
- No checkout should proceed when a valid origin-destination fare cannot be resolved.
- Fare and policy values used by a confirmed booking must be snapshotted.

### Exit criteria
- Company, office, fleet, seat-layout, route and schedule workflows pass role-scoped tests.
- Route publication requires approval.
- Fare precedence and fallback behavior are specified and tested.
- Invalid route/stop/fare combinations are rejected.
- Route and schedule data can be consumed by the search and booking engine.

## 9. Phase 4 — Booking and inventory engine

**Status:** `PARTIAL` (28 Dec 2026 — search, holds, seat map, one-way, multi-leg and return inventory implemented and verified; payment confirmation, cancellation/rescheduling and guest booking deferred)

### Objective
Implement the core passenger journey: search, select a trip and seat, provide passenger details, reserve inventory and confirm a booking.

### Work packages
1. Search by origin, destination, travel date and passenger count.
2. Search results with operator, schedule, fare and available-seat information.
3. One-way and return journey selection.
4. Support one booking with multiple `BookingLeg` records and linked separate return bookings.
5. Support return journeys with all legs on the single Maralink company.
6. Seat map and seat selection.
7. Temporary seat holds and expiry.
8. Passenger details and booking references.
9. Booking confirmation and immutable fare/policy snapshots.
10. Independent rescheduling of an eligible return leg.
11. Segment-aware seat allocation and availability calculation.
12. Transactional booking state transitions and concurrency controls.

### Inventory invariants
- Represent each journey leg with ordered boarding and alighting stop positions.
- Use half-open segment ranges `[boardingSequence, alightingSequence)`.
- Adjacent journey segments do not overlap.
- Prevent overlapping active allocations for the same physical seat on the same trip.
- Enforce critical no-overlap rules at the database level where supported; application checks alone are insufficient.
- Operators control whether segment-based sales are enabled, subject to platform policy.
- Hold expiry and booking confirmation must be safe under concurrent requests.

### Exit criteria
- Search and booking journeys pass API and end-to-end tests.
- Concurrent attempts cannot confirm overlapping seat allocations.
- Hold expiry releases inventory correctly.
- One-way, return, multi-leg and cross-operator return cases are tested.
- Fare/policy snapshots remain stable after confirmation.
- Booking cancellation and rescheduling transitions are guarded by explicit policy.
- No unresolved inventory race is accepted as a known production limitation.

### Current status notes (28 Dec 2026)
- Implemented and verified: work packages 1–8, 11 and 12 (search, operator/schedule/fare/seat results, one-way/return selection, multi-leg bookings, cross-operator linked returns, seat map, temporary holds, passenger details/references, segment-aware allocation, transactional concurrency controls).
- Deferred: work package 9 booking confirmation (bookings stay `PENDING_PAYMENT` until Phase 5 payments; fare snapshots are already saved) and work package 10 independent return-leg rescheduling (depends on unresolved cancellation/rescheduling policy).
- Guest booking is deferred; signed-in verified users only. Cancellation and rescheduling are deferred. See `progress.md` Phase 4 section for details and evidence.

## 10. Phase 5 — Payments, ticketing and notifications

**Status:** `NOT STARTED`

### Objective
Complete the passenger booking lifecycle with payment processing, ticket issuance and communications.

### Work packages
1. Payment provider adapter boundary.
2. Daraja/M-Pesa sandbox integration after provider access and approval.
3. Payment initiation and pending-state management.
4. Callback authentication/validation and idempotent processing.
5. Provider status query for missing callbacks.
6. Late-payment handling and reconciliation.
7. Refund request and execution workflow, subject to approved provider procedure.
8. Ticket generation with booking and journey-leg details.
9. QR payload design and validation.
10. Server-side PDF ticket generation.
11. SMS and in-app notifications.
12. Additional channels only after provider selection, consent handling and approval.

### Key requirements
- The authorized payment provider handles collection and settlement under the approved arrangement.
- Maralink records booking, payment, commission and settlement obligations; do not assume Maralink holds passenger funds.
- Never trust a client-side payment success indication as proof of payment.
- Payment callbacks must be validated and idempotent.
- Query provider status when a callback is missing or ambiguous.
- A late payment must never displace a passenger whose seat is already confirmed.
- If the original seat is no longer available, offer alternatives only with passenger acceptance, or use the approved refund/alternative-trip path.

### Exit criteria
- Sandbox payment success, failure, timeout, duplicate callback and missing callback cases pass.
- Payment and booking state transitions are consistent under retries.
- Late-payment and seat-resale scenarios pass.
- Tickets are issued only under the approved booking/payment rules.
- QR validation rejects malformed or invalid tickets.
- Notification delivery outcomes are recorded and retry behavior is controlled.
- Refund workflow is tested against the approved provider procedure.

## 11. Phase 6 — Boarding and offline operations

**Status:** `PARTIAL` (online-only scope active; offline deferred)

### Objective
Give conductors and authorized staff reliable passenger manifests and boarding verification. **Offline manifests/scanning are deferred to a later phase** (owner scope change, 2026-12-31). The current scope is online-only boarding.

### Work packages
1. Trip manifest generation and access control. *(implemented behind disabled offline flag; deferred)*
2. Conductor assignment and trip-scoped permissions.
3. Online QR scanning and manual ticket lookup (server-verified, live passenger/seat/trip/payment status; confirm before boarding).
4. Duplicate boarding detection while connected.
5. Signed/versioned offline manifest generation. *(deferred; code kept behind disabled flag)*
6. Offline manifest validity and device binding rules. *(deferred)*
7. Offline scan queue and secure local storage. *(deferred)*
8. Controlled scanner/device handover. *(deferred)*
9. Synchronization and conflict reconciliation after connectivity returns. *(deferred)*
10. Post-manifest booking additions using signed authorization or an approved controlled procedure. *(deferred)*
11. Audit trail for boarding actions and reconciliation outcomes.
12. Live boarding updates (Socket.IO) for passenger list and boarded count; staff-limited, auth required; reload after reconnect.

### Offline constraints (deferred phase)
- A disconnected device cannot guarantee global duplicate prevention across other disconnected devices.
- The product must communicate this limitation and mitigate it through manifest validity, device assignment, controlled handover and later reconciliation.
- Do not invent manifest expiry values or claim stronger guarantees than the architecture can enforce.
- Offline authorization must be cryptographically verifiable and resistant to tampering and replay.
- **Later offline phase note:** automatically download manifests only for the staff member's assigned trips in the next 24 hours, never other companies' trips.

### Exit criteria (online-only scope)
- Online boarding, manual verification and duplicate detection pass.
- Scanning checks the server and never shows a ticket as valid without a server response.
- Live passenger list/boarded count updates for authorized staff; reload after reconnect.
- Offline manifest/scan features remain disabled (flagged off) until deferred phase is activated.
- Supported device and connectivity conditions are documented.

## 12. Phase 7 — Financial management and reporting

**Status:** `NOT STARTED`

### Objective
Provide transparent, auditable financial records for platform commissions and operator settlement visibility.

### Work packages
1. Commission model configuration: fixed, percentage and approved combined/hybrid models.
2. Operator-specific commercial terms and any approved free periods.
3. Commission calculation using immutable booking/payment snapshots.
4. Append-only financial ledger and compensating entries.
5. Operator statements and transaction history.
6. Settlement obligation and status records.
7. Reconciliation reports against provider records.
8. Administrative financial reporting and controlled adjustments.
9. Export and audit capabilities subject to access control.

### Key requirements
- Do not hardcode unapproved commission rates or settlement periods.
- Do not destructively edit historical financial records.
- Financial adjustments must be authorized, reasoned and auditable.
- Distinguish provider settlement from Maralink's internal commission and operator-obligation records.

### Exit criteria
- Commission calculations pass representative and boundary tests.
- Ledger entries reconcile to booking/payment events.
- Duplicate processing cannot create duplicate financial entries.
- Adjustments use compensating entries.
- Financial reports are role-scoped and reconcile to source records.
- Commercial values are configured only after owner approval.

## 13. Phase 8 — Disruptions and service recovery

**Status:** `NOT STARTED`

### Objective
Handle service changes and failures without compromising passenger safety, confirmed bookings or financial integrity.

### Work packages
1. Operator disruption reporting.
2. Breakdown before departure and replacement-bus workflow.
3. Replacement vehicle capacity and seat-layout comparison.
4. Passenger reseating and capacity-shortage handling.
5. Replacement acceptance/rejection and passenger communication.
6. Operator cancellation request and Maralink decision workflow.
7. Authorized emergency force-cancellation with reason, audit and notification.
8. Passenger cancellation and rescheduling policy enforcement.
9. Independent rescheduling of an eligible journey leg.
10. Refund or alternative-transport outcomes.
11. Disruption history and operational reporting.

### Key requirements
- Original operator is responsible for providing a replacement bus after a pre-departure breakdown.
- If replacement capacity is insufficient, booking confirmation time is the stated prioritization basis, subject to the approved detailed policy.
- Passenger acceptance is required where the policy says a materially different replacement must be accepted.
- Operator cancellation requests require Maralink's decision.
- Emergency overrides are restricted to authorized Maralink administrators and must record the reason and notify affected passengers.
- Operator cancellation refund outcomes must transparently offer the approved full-refund or alternative-transport choice, with price differences handled transparently.
- Numerical cutoffs, materiality thresholds and fee ceilings remain owner decisions.

### Exit criteria
- Breakdown, replacement, capacity-shortage and cancellation scenarios pass.
- No workflow silently moves or displaces a confirmed passenger.
- Passenger choices and notifications are recorded.
- Refund/alternative outcomes reconcile with payment and booking records.
- Emergency actions are access-controlled and auditable.
- All required policy values have owner approval before production activation.

## 14. Phase 9 — System hardening and release readiness

**Status:** `NOT STARTED`

### Objective
Demonstrate that the complete V1 product is secure, reliable, supportable and ready for controlled production use.

### Work packages
1. Full requirements traceability and acceptance review.
2. Unit, integration, contract and end-to-end regression suites.
3. Booking concurrency and inventory stress tests.
4. Payment and financial reconciliation tests.
5. Security testing, dependency review and authorization penetration scenarios.
6. Privacy review, data minimization, retention/deletion and data-subject request workflows.
7. Performance testing against validated NFR targets.
8. Backup and restore drills.
9. Monitoring, alerting, log redaction and incident response.
10. Deployment and rollback procedures.
11. Support procedures, escalation paths and operational training.
12. Accessibility, localization and device/browser compatibility testing.
13. User acceptance testing with authorized stakeholders.
14. Release checklist and go/no-go review.
15. Review query performance and indexes, then add caching for public reference data only if measurements show it is needed. Never cache availability, bookings, payments, sessions or permissions.

### Provisional targets
The PRD records provisional availability, latency, RPO and RTO targets. They must be validated and approved before being treated as contractual release criteria. Do not silently relax or claim achievement of a target without measurements.

### Exit criteria
- All V1-critical requirements have passing acceptance evidence or an explicitly approved exception.
- No unresolved critical/high security defect remains.
- Payment, booking, inventory, refund and boarding integrity tests pass.
- Backup restoration and recovery objectives are demonstrated.
- Privacy and legal reviews required for launch are complete.
- Monitoring, incident response and support ownership are established.
- Stakeholder UAT is accepted.
- The owner explicitly approves the release.

## 15. Phase 10 — Controlled launch and stabilization

**Status:** `NOT STARTED`

### Objective
Introduce the platform in a controlled manner, validate real operating conditions and stabilize before broader expansion.

### Work packages
1. Confirm production environment, secrets, provider credentials and access controls.
2. Confirm approved operators, routes, vehicles, fares and policies.
3. Verify payment provider and notification production readiness.
4. Execute production smoke tests with controlled test cases.
5. Start with an owner-approved limited operator/route cohort.
6. Monitor booking conversion, payment reconciliation, seat integrity, boarding and support incidents.
7. Triage defects and operational feedback.
8. Apply controlled fixes through the normal review and release process.
9. Review launch evidence and obtain approval before expanding the cohort.

### Exit criteria
- Production smoke tests pass.
- Financial and booking reconciliation is operational.
- Support and incident response are active.
- No unresolved critical integrity or security issue remains.
- Expansion is approved based on observed evidence.

## 16. Cross-phase requirements

These concerns apply throughout the roadmap and must not be postponed until the final phase.

### Security and privacy
- Least privilege and server-side authorization.
- Data minimization and purpose limitation.
- Documented retention and deletion rules.
- Secure handling of identity, licence, payment and passenger data.
- Audit trails for sensitive administrative and financial actions.
- Appropriate controller/processor role documentation and assessments.

### Localization and accessibility
- English and Kiswahili support from the start of user-facing architecture.
- Store stable identifiers and locale-neutral values; localize presentation.
- Currency is KES for V1, with architecture that does not unnecessarily prevent future currencies.
- Test long/short translations, date/time formats and mobile layouts.

### Observability and support
- Correlation identifiers across API, booking and payment flows.
- Structured logs with secrets and sensitive personal data redacted.
- Metrics for booking failures, payment states, inventory conflicts, notification delivery and boarding synchronization.
- Operational audit and support views with strict access controls.

### Data integrity
- Transactional state transitions for booking and payment.
- Idempotency for retried external events.
- Immutable snapshots for confirmed commercial terms.
- Append-only financial history.
- Database constraints for critical invariants.

## 17. Dependencies and critical path

The principal dependency chain is:

```text
Product baseline
    |
    v
Repository and engineering foundation
    |
    v
Identity, access and administration
    |
    v
Operator, fleet and transport configuration
    |
    v
Booking and inventory engine
    |
    v
Payments, ticketing and notifications
    |
    +----------------------+
    |                      |
    v                      v
Boarding and offline       Financial management
operations                 and reporting
    |                      |
    +-----------+----------+
                |
                v
       Disruptions and recovery
                |
                v
       Hardening and release readiness
                |
                v
       Controlled launch and stabilization
```

This is a dependency view, not a promise that every phase must be completed strictly serially. Work may overlap only when its prerequisites, interfaces and risks are understood and the owner approves the overlap. Do not start a dependent workflow on unverified assumptions.

## 18. Owner decisions required by phase

| Decision | Needed by | Notes |
|---|---|---|
| Repository and CI operating model | Phase 1 | Confirm hosting, branch protection and CI permissions before configuration. |
| Authentication/session details | Phase 2 | Select mechanisms based on security review and product UX. |
| Phone verification provider and cost | Phase 2 | Do not expose account existence before verification. |
| Operator verification policy | Phase 2 | Define acceptable documents, review process and renewal rules. |
| Route and fare approval workflow details | Phase 3 | Core approval principle is already established. |
| Seat-hold duration and expiry behavior | Phase 4 | PRD contains a provisional hold duration; validate before implementation hardening. |
| Daraja integration contract and credentials | Phase 5 | Sandbox first; production only after approval. |
| Refund execution procedure | Phase 5 / 8 | Confirm provider capabilities, authorization and reconciliation. |
| Notification providers and consent | Phase 5 | SMS and in-app minimum; other channels optional. |
| Offline manifest validity and device policy | Phase 6 | Must be explicit before offline release. |
| Commission rates and settlement cadence | Phase 7 | Do not invent commercial values. |
| Cancellation/rescheduling cutoffs and fee ceilings | Phase 8 | Numerical policy remains unresolved. |
| Replacement materiality and rejection rules | Phase 8 | Define passenger choice and reseating conditions. |
| NFR targets and support SLAs | Phase 9 | Validate against operating expectations and budget. |
| Launch cohort and go/no-go | Phase 10 | Explicit owner approval required. |

## 19. Change control

When a new requirement or scope change is proposed:

1. Record the source and business reason.
2. Identify affected PRD requirements and acceptance criteria.
3. Assess security, privacy, payment, operational and data-model impact.
4. Identify phase dependencies and schedule impact.
5. State whether it is V1, deferred or rejected.
6. Obtain owner approval before implementation.
7. Update the PRD, architecture decisions, roadmap and tests as applicable.

Do not silently change product policy through implementation defaults.

## 20. Definition of a completed phase

A phase is complete only when:
- Its deliverables are implemented or produced as specified.
- Its acceptance criteria are satisfied.
- Required tests and reviews pass.
- Known defects and exceptions are recorded with disposition.
- Documentation and progress records are updated.
- Evidence is available for review.
- The owner accepts the phase or explicitly approves a documented exception.

A phase marked `PARTIAL`, `IN REVIEW` or `BLOCKED` must not be presented as complete.

## 21. Change log

| Version | Date | Change |
|---|---|---|
| 1.0 | 27 Dec 2026 | Initial dependency-aware V1 roadmap based on SRS, PRD v1.1 and `AGENTS.md`. |
| 1.1 | 27 Dec 2026 | Added linked document map, corrected root filename references, and recorded project agent skill installation as a Phase 1 prerequisite without starting development. |

---

**Roadmap control:** This document defines the intended order and gates. It does not authorize implementation, external service activation, production changes, commits, pushes or deployment. Obtain the required owner authorization before each implementation phase.
