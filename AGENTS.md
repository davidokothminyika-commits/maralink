# AGENTS.md — Maralink Project Agent Instructions

**Project:** Maralink — Safari Nywee  
**Product:** Single bus company (Maralink) bus-ticketing and transport-management platform for Kenya  
**Requirements baseline:** [Product Requirements Document (PRD) v1.1](./docs/Maralink_PRD_v1.1.md), dated 27 December 2026  
**Document status:** Project-wide instructions for AI coding agents and automated development tools

---

## 1. Purpose and authority

This file defines how AI agents and automated development tools must operate when inspecting, planning, implementing, testing, reviewing, or documenting the Maralink codebase.

The approved Maralink PRD is the authoritative product requirements baseline. These instructions govern engineering execution; they do not replace or silently amend product requirements.

Apply sources of truth in this order:

1. Explicit, current instructions from the project owner.
2. The approved Maralink PRD and any subsequently approved version.
3. Approved architecture decisions and decision records.
4. Existing implementation and tests, where they do not conflict with higher-authority requirements.
5. Agent assumptions, which must never be treated as approved product decisions.

If two authoritative sources conflict, stop the affected work, identify the exact conflict, explain its impact, and request a decision. Do not choose whichever interpretation is easiest to implement.

Do not invent requirements, policy values, provider capabilities, legal conclusions, production credentials, or operational procedures.

### 1.1 Document map and reading order

When an agent starts any task in this project, start here and follow the links below. File names are given exactly as they exist on disk; on Windows they also resolve case-insensitively.

| Order | File | Role |
|---|---|---|
| 1 | [`AGENTS.md`](./AGENTS.md) | **Auto-loaded agent entry point.** Authority order, operating rules, approval gates, workflow, and definition of done. |
| 2 | [`docs/Maralink_PRD_v1.1.md`](./docs/Maralink_PRD_v1.1.md) | **Approved requirements baseline.** Product scope, requirement groups, business rules, acceptance criteria, and unresolved decisions. |
| 3 | [`roadmap.md`](./roadmap.md) | **Delivery sequence.** Phases, dependencies, exit criteria, and decision gates. Do not start a phase that is not authorized. |
| 4 | [`progress.md`](./progress.md) | **Evidence-based status.** Verified artefacts, workstream status, open decisions, and risks. |
| 5 | [`docs/architecture.md`](./docs/architecture.md) and [`docs/design.md`](./docs/design.md) | Approved technical direction, module boundaries, workflows, and system/product design. |
| 6 | [`docs/design-system.md`](./docs/design-system.md) | Visual, motion, accessibility, and localization tokens for all four user experiences. |
| 7 | [`docs/database.md`](./docs/database.md) | Logical data model, invariants, and integrity rules. |
| 8 | [`docs/legal-compliance-architecture.md`](./docs/legal-compliance-architecture.md) | Privacy, regulatory, and compliance controls requiring qualified review. |
| 9 | [`docs/security.md`](./docs/security.md) | Agent-facing security rules derived from the PRD; proposed additions require approval. |
| 10 | [`docs/agent-skills.md`](./docs/agent-skills.md) | Installed design/animation skills, their usage, scope, and constraints. |
| 11 | [`docs/animate.md`](./docs/animate.md) | Animation and interaction specification extending the design-system motion tokens. |
| 12 | [`docs/testing.md`](./docs/testing.md) | Proposed test tooling, required coverage, UI checks and release gates. |
| 13 | [`docs/deployment.md`](./docs/deployment.md) | Proposed deployment topology, environments, configuration and rollback controls. |
| 14 | [`README.md`](./README.md) | Repository structure, local setup, development commands and environment conventions. |
| 15 | [`docs/adr/0001-phase1-foundation.md`](./docs/adr/0001-phase1-foundation.md) | Phase 1 foundation decisions (monorepo, API conventions, database foundation, client shell). |

**Task-to-file routing:**

- Product rule, acceptance criterion, or policy question → `docs/Maralink_PRD_v1.1.md`, then `AGENTS.md` §§5–6 and §16 for unresolved decisions.
- Phase authorization, dependencies, or sequencing → `roadmap.md`, then `AGENTS.md` §15.
- Current status or evidence standard → `progress.md`, then `AGENTS.md` §4.4.
- Frontend, visual, motion, or UI-quality work → `docs/design-system.md`, `docs/animate.md`, `AGENTS.md` §10, and `docs/agent-skills.md`.
- Backend, API, data, security, payment, inventory, ticketing, or boarding design → `docs/architecture.md`, `docs/design.md`, `docs/database.md`, `docs/security.md`, and `docs/legal-compliance-architecture.md` as relevant.
- Testing, verification, and release gates → `docs/testing.md` and `AGENTS.md` §11.
- Deployment, environments, configuration, and rollback → `docs/deployment.md` and `AGENTS.md` §15.
- Skill selection or invocation → `docs/agent-skills.md` and `.agents/skills/<skill-name>/SKILL.md`.

Do not rely on memory or on a skill's summary instead of reading the relevant file. If a referenced document is missing or contradicts a higher-authority source, stop and report the conflict.

## 2. Project overview

Maralink serves passengers with the single Maralink bus company through a governed platform for:

- Passenger registration and phone verification.
- Single-company configuration (Maralink is the only bus company; other companies remain as hidden historical data).
- Fleet, vehicle, seat-layout, route, stop, schedule, and trip management.
- Company-proposed and Maralink-approved fares.
- Trip search and seat availability.
- Single-leg, multi-leg, and return bookings (all legs on the Maralink company).
- Segment-based seat inventory where enabled by the company.
- M-Pesa payment integration through an authorized payment-provider arrangement.
- Digital ticket issuance and verification.
- Online and controlled offline boarding.
- Cancellations, rescheduling, refunds, and trip disruptions.
- Passenger and company notifications.
- Administration, reconciliation, reporting, and audit.

The launch market is Kenya. The launch currency is Kenyan Shillings (KES). English and Kiswahili are required at launch.

## 3. Approved technical direction

Unless the owner approves a change, use the following architectural direction:

| Area | Approved direction |
|---|---|
| Frontend | React, Vite, TypeScript |
| Styling | Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| API | Versioned REST API under `/api/v1` |
| Validation | Zod |
| Ticket output | Server-generated PDF |
| Ticket verification | QR code backed by signed data or a secure opaque reference |
| Maps | OpenStreetMap with Leaflet |
| Payments | Daraja/M-Pesa integration behind a payment-provider adapter |
| Offline boarding | PWA, service workers, IndexedDB, and Web Crypto |

These choices are architectural constraints for implementation planning, not permission to introduce unapproved infrastructure or paid services. Hosting, deployment, queue, storage, monitoring, SMS, email, WhatsApp, geocoding, and other provider selections must be documented and approved where they create material cost, security, contractual, or operational commitments.

Do not introduce a second framework, ORM, state-management system, validation library, or major architectural pattern without first checking the existing repository and explaining why a change is necessary.

## 4. Agent operating principles

### 4.1 Inspect before changing

Before modifying code:

1. Read the repository's existing `README`, project instructions, package manifests, configuration, and relevant source files.
2. Inspect the current Git branch, working tree, recent history, and existing uncommitted changes.
3. Identify the relevant application, module, API, database models, and tests.
4. Trace existing conventions before proposing a new pattern.
5. Identify the requirements and acceptance criteria affected by the change.

Never assume the repository is clean or that a file is safe to overwrite.

### 4.2 Keep work bounded

- Work only on the requested task and its necessary dependencies.
- Do not expand a narrowly scoped task into a general refactor.
- Do not opportunistically redesign unrelated modules.
- Do not change unrelated formatting or generated files.
- Prefer small, reviewable changes.
- If the requested task reveals a separate defect, report it and ask whether it should be handled separately unless it blocks safe completion.

### 4.3 Preserve owner control

Unless explicitly authorized for the current task:

- Do not commit, amend, rebase, reset, cherry-pick, merge, or push Git changes.
- Do not create or merge pull requests.
- Do not publish packages or deploy applications.
- Do not modify production data or run production migrations.
- Do not create, rotate, or revoke production credentials.
- Do not incur paid provider usage or create paid infrastructure.
- Do not change account, organization, repository, billing, or access settings.
- Do not run destructive commands.
- Do not overwrite user-authored work.

If an action could destroy data, alter shared state, incur cost, expose information, or be difficult to reverse, stop and obtain explicit approval.

### 4.4 No false completion claims

Report only work actually performed and verified. Distinguish clearly between:

- Implemented.
- Unit-tested.
- Integration-tested.
- End-to-end tested.
- Manually verified.
- Not tested.
- Blocked.
- Deferred.

Do not describe mocked provider tests as live provider verification. Do not describe a successful build as proof that a feature works. Do not claim production readiness based only on automated tests.

## 5. Requirements traceability

Every non-trivial feature or change must be traceable to the PRD.

Before implementation, identify:

- Requirement or requirement group.
- User role(s) affected.
- Business rules.
- Data entities and state transitions affected.
- Authorization requirements.
- Failure and recovery behavior.
- Acceptance criteria.
- Required tests.

Use the PRD requirement groups and identifiers as the initial taxonomy:

| Prefix | Domain |
|---|---|
| `MAR-ID` | Identity and authentication |
| `MAR-OP` | Operator management |
| `MAR-FLT` | Fleet and vehicles |
| `MAR-TRP` | Routes, stops, schedules, and trips |
| `MAR-PRC` | Pricing and fare governance |
| `MAR-BKG` | Search and booking |
| `MAR-INV` | Seat inventory |
| `MAR-PAY` | Payments |
| `MAR-REF` | Refunds |
| `MAR-DIS` | Disruptions |
| `MAR-TKT` | Ticketing |
| `MAR-BRD` | Boarding |
| `MAR-NOT` | Notifications |
| `MAR-ADM` | Administration |
| `MAR-SEC` | Security and privacy |
| `MAR-NFR` | Non-functional requirements |
| `MAR-L10N` | Localization |

Do not fabricate a specific requirement number if the project has not established one. Propose a stable identifier in the relevant requirements or issue document and keep it consistent.

Every implementation task should record its requirement reference, acceptance criteria, dependencies, tests, evidence, and status.

## 6. Core product rules — do not violate

The following rules are mandatory. They must be enforced by authoritative backend logic and, where applicable, database constraints.

### 6.1 Company and platform governance (single-company configuration)

- The Maralink company (the only company) proposes routes; Maralink approves routes before publication.
- The Maralink company proposes fares; Maralink approves fares before publication.
- Maralink must not change the Maralink company's proposed price without company approval.
- The Maralink company configures whether segment-based seat sales are enabled, within Maralink policy.
- The Maralink company requests trip cancellation; Maralink makes the final decision.
- Authorized Maralink administrators may force-cancel a trip for emergency, safety, or regulatory reasons. The action requires authorization, a reason, an audit record, and appropriate passenger communication.
- Unapproved routes, fares, vehicles, or trips must not become publicly bookable.
- Other companies (if any rows exist) are hidden historical data: they must not be searchable, bookable, or used for staff assignments.

### 6.2 Identity and account security

- Verify phone-number ownership before account activation or account association.
- Guest bookings must use a verified contact channel before finalization.
- Distinguish the account holder, booking contact, and actual traveller.
- OTPs must expire, resist replay, be rate-limited, and be stored securely (preferably hashed).
- Do not expose whether a phone number has an account before the requester proves control of that number.
- Account recovery must verify control of the registered contact channel.

### 6.3 Booking legs and returns

- A `Booking` may contain multiple `BookingLeg` records.
- Separate bookings may be linked as a return journey.
- Outbound and return legs are on the same (single Maralink) company.
- Each leg independently identifies its trip, boarding stop, alighting stop, fare snapshot, and seat allocation.
- One leg may be rescheduled independently without silently changing another leg.
- Do not model a booking as necessarily having exactly one trip or one operator (the operator is the single Maralink company).

### 6.4 Seat inventory and segment sales

- Segment sales are controlled by the relevant operator.
- Represent a passenger's journey segment as the half-open interval `[boardingSequence, alightingSequence)`.
- For the same trip and physical seat, active allocations must not overlap.
- Adjacent ranges are non-overlapping. For example, a passenger alighting at stop sequence 3 and another boarding at sequence 3 may use the same seat, if segment sales are enabled.
- Enforce the no-overlap invariant at the database level, not only in application code.
- Use a PostgreSQL range/exclusion-constraint strategy where appropriate. If Prisma cannot express the required constraint, use a reviewed SQL migration and document it.
- Define consistently which allocation states reserve inventory.
- Seat holds must expire. The PRD's default hold duration is 10 minutes.
- Revalidate inventory before confirmation. Concurrent requests must not create overlapping confirmed allocations.
- Preserve the seat-layout version used for each confirmed allocation.

Never weaken inventory safety to make a test pass.

### 6.5 Fare and policy snapshots

- Calculate fares from approved, applicable fare data and approved platform pricing rules.
- Do not invent a fare when no valid fare applies; block checkout and return a clear error.
- Preserve an immutable snapshot of the fare and applicable policy at confirmation.
- Subsequent fare or policy edits must not silently change an existing confirmed booking.
- Do not invent cancellation cutoffs, fee ceilings, rescheduling cutoffs, commission rates, or replacement-materiality thresholds. These remain configuration decisions until approved.

### 6.6 Payments and financial records

- An authorized payment provider handles collection and settlement under the approved commercial and legal arrangement.
- Do not assume Maralink is authorized to hold or distribute customer funds.
- Never trust a frontend payment-success state.
- A booking must not be confirmed solely from an unverified client message or callback.
- Payment callbacks must be authenticated or verified using the provider's supported mechanism and processed idempotently.
- Duplicate callbacks must not duplicate payments, booking confirmations, tickets, commission, or refunds.
- A timeout or missing callback means the payment may be `UNKNOWN`; it does not prove failure.
- Query the provider's transaction status when required before finalizing an unknown payment.
- A late successful payment must never displace an already-confirmed passenger.
- If the original seat is unavailable, offer an alternative seat only with passenger acceptance, offer another trip, or refund.
- Keep provider transaction references and reconciliation evidence.
- Maintain an append-only financial ledger. Correct historical financial entries through compensating entries, not destructive edits.
- Financial actions must be authorized and audited.

### 6.7 Cancellations, rescheduling, and disruptions

- The original operator is responsible for providing a replacement vehicle when its vehicle breaks down before departure.
- If replacement capacity is insufficient, prioritize passengers by booking confirmation time.
- Preserve original vehicle and seat assignment history when reassigning passengers.
- Communicate material changes and obtain passenger acceptance where required by the approved policy.
- Operator-requested trip cancellation requires Maralink's final decision.
- For an operator-cancelled trip, offer the passenger a full refund or alternative transport. Disclose and handle any price difference transparently.
- Passenger cancellation and rescheduling policies are operator-configurable only within Maralink-approved limits.
- A passenger may reschedule one leg of a multi-leg or return journey independently.
- Do not invent unresolved thresholds, fees, or policy exceptions.

### 6.8 Tickets and boarding

- Tickets must be verifiable and tied to the correct booking leg, trip, and passenger or booking identity as required.
- Do not trust editable information embedded in a QR code unless its authenticity is cryptographically verified.
- A cancelled or revoked ticket must not be accepted.
- Record boarding events with trip, ticket, time, staff identity, device identity where available, and validation result.
- Offline boarding must use signed, versioned manifests and verify signatures before trusting manifest contents.
- A disconnected device cannot know with certainty what another disconnected device has scanned.
- Use one authoritative offline scanner per trip at a time, or a controlled and auditable handover procedure.
- Do not claim global duplicate prevention across disconnected devices.
- Post-manifest manual additions require signed authorization or another approved verifiable mechanism; staff entry alone does not create a confirmed booking.
- Synchronize offline events and retain conflict and audit evidence.

### 6.9 Localization and currency

- English and Kiswahili are mandatory at launch across passenger, operator, boarding, and transactional notification experiences.
- Do not hard-code user-facing strings in a way that prevents localization.
- KES is the launch currency.
- Keep currency handling extensible; do not scatter currency-specific assumptions throughout business logic.

## 7. Security, privacy, and compliance

Treat passenger identity, contact information, journey history, payment references, and operator documentation as sensitive business data.

Required practices:

- Enforce least privilege and server-side authorization on every protected operation.
- Scope operator access to that operator's records.
- Scope passenger access to their own account and authorized bookings.
- Separate platform administration, support, and finance permissions.
- Validate all untrusted input at API boundaries.
- Use secure password hashing and secure session/token handling.
- Apply rate limits to authentication, OTP, search abuse, and sensitive endpoints as appropriate.
- Protect secrets using environment or secret-management facilities; never commit credentials.
- Use HTTPS in production.
- Avoid logging OTPs, passwords, access tokens, full payment credentials, or unnecessary personal data.
- Use safe error messages that do not disclose internal details or enable account enumeration.
- Record security-sensitive administrative and financial actions in protected audit logs.
- Apply data minimization, purpose limitation, retention/deletion rules, and access controls.
- Support data-subject requests and document controller/processor responsibilities as required.
- Conduct DPIAs where legally required.
- Obtain qualified legal review of applicable Kenyan data-protection, transport, consumer-protection, and payment requirements before production.

Agents must not provide definitive legal conclusions or mark regulatory compliance as achieved without appropriate evidence and review.

## 8. Backend and API engineering standards

- Keep business rules in backend/domain services, not only in React components.
- Use typed request and response contracts.
- Validate untrusted request data with the project's established Zod conventions.
- Keep API routes versioned under `/api/v1`.
- Apply authentication and authorization middleware consistently.
- Use stable machine-readable error codes and safe human-readable messages.
- Use pagination for potentially large collections.
- Apply filtering and sorting consistently where appropriate.
- Use idempotency for sensitive operations where retries may occur.
- Verify payment webhooks and other provider callbacks.
- Do not expose internal stack traces, secrets, or sensitive database details.
- Avoid controllers containing large amounts of business logic.
- Keep provider-specific code behind adapters so provider changes do not rewrite booking and accounting logic.
- Use database transactions for operations that must be atomic.
- Consider transaction isolation, unique constraints, locking, and race conditions for inventory and payment workflows.
- Add structured logs and useful operational context without logging secrets or unnecessary personal data.
- Document API behavior and breaking changes.

## 9. Database and migration standards

- PostgreSQL is the authoritative transactional datastore.
- Prisma is the approved ORM direction.
- Model relationships and constraints explicitly.
- Use foreign keys and unique constraints for integrity.
- Add indexes based on query patterns and measured needs.
- Use database constraints for critical invariants that must survive concurrent requests.
- Do not rely on application-level pre-checks as the sole protection against race conditions.
- Migrations must be reviewed, deterministic, and safe for the intended environment.
- Never run destructive migrations against shared or production data without explicit authorization and a verified recovery plan.
- Do not rewrite or delete migration history to conceal a problem.
- Do not use production data in local tests unless explicitly authorized and properly protected.
- Seed data must be clearly identified as development/test data and must not resemble real customer or payment records unnecessarily.
- Keep monetary values in a representation that avoids floating-point rounding errors, with currency and scale handled explicitly.
- Preserve immutable snapshots for confirmed bookings and financial history.

Before finalizing a schema change, consider:
- Concurrent writes.
- Referential integrity.
- Deletion and retention behavior.
- Auditability.
- Data migration and rollback strategy.
- Query performance.
- Company data isolation (all accessible data is scoped to the single Maralink company in the single-company configuration; other companies are hidden historical data).

## 10. Frontend and UX standards

- Follow the existing component, routing, styling, and state-management conventions in the repository.
- Build responsive interfaces, prioritizing mobile usability for passengers.
- Provide clear loading, empty, success, error, and disabled states.
- Display fares, fees, journey stops, booking policies, and passenger choices clearly before confirmation.
- Never imply a booking or payment is confirmed before the backend confirms it.
- Do not hide material journey changes or policy terms.
- Use accessible labels, semantic elements, keyboard navigation, visible focus states, and adequate contrast.
- Provide useful validation messages and preserve user input where safe.
- Keep localized strings in the established localization mechanism.
- Do not use frontend state as the source of truth for permissions, seat availability, payment status, or ticket validity.

### 10.1 Project-installed design and animation skills

Project-level skills from `emilkowalski/skills` are installed under `.agents/skills/` and pinned in `skills-lock.json`. Usage, scope, maintenance commands, and applicable constraints are documented in [`docs/agent-skills.md`](./docs/agent-skills.md).

- `emil-design-eng` is the successor to the former `animate` skill for web UI motion; `improve-animations`, `choreograph`, `gestures`, `mobile-native`, `break-ui`, `fix-layout-shift`, and related skills support specific UI tasks.
- Skills are advisory engineering aids, **not** product requirements, design approvals, or authorization to install dependencies or start development.
- Apply `docs/design-system.md` tokens first; extend them rather than introducing parallel motion values. Honor reduced-motion, accessibility, and English/Kiswahili requirements.
- Skills must never imply confirmed booking, payment, seat hold, ticket, or offline synchronization state.

## 11. Testing and verification

Tests must be written alongside implementation, not deferred to a final testing phase.

Use the repository's existing test framework and conventions. Do not introduce a new testing stack without justification and approval.

### 11.1 Required test layers

- **Unit tests:** Domain calculations, state transitions, validation, policies, and pure business logic.
- **Integration tests:** Database constraints, transactions, API authorization, provider adapters, and persistence behavior.
- **Concurrency tests:** Simultaneous holds, seat allocation, payment events, and state transitions.
- **End-to-end tests:** Critical passenger, operator, administration, payment, and boarding journeys.
- **Security tests:** Cross-operator access, privilege escalation, OTP replay, account enumeration, forged callbacks, and ticket forgery.
- **Manual verification:** Browser/device behavior and provider/device capabilities that cannot be established by automated tests.

### 11.2 Mandatory edge cases

Where relevant to a change, test:

- Unapproved operator, route, fare, or trip.
- Missing applicable fare.
- Invalid and replayed OTP.
- Cross-operator data access.
- Same-seat overlapping segments.
- Adjacent non-overlapping segments.
- Segment sales disabled.
- Concurrent hold or booking attempts.
- Hold expiry during checkout.
- Duplicate, delayed, missing, malformed, or forged payment callbacks.
- Payment status `UNKNOWN`.
- Late payment after the seat has been resold.
- Refund retry and duplicate refund events.
- Reduced-capacity replacement vehicle.
- Passenger rejection of a replacement.
- Independent rescheduling of one booking leg.
- Cancelled or revoked ticket.
- Invalid or expired manifest.
- Duplicate scan on one authoritative device.
- Disconnected offline scanners and handover.
- Unauthorized post-manifest addition.
- Offline synchronization conflicts.
- English and Kiswahili coverage.

### 11.3 Test integrity

- Do not delete, weaken, skip, or rewrite a failing test merely to obtain a green result.
- If a test is invalid, explain why and obtain review before changing its intent.
- Do not replace integration or concurrency coverage with mocks and claim equivalent evidence.
- Do not claim live provider verification when using mocks, simulators, or sandbox responses.
- Report skipped tests and explain why they were skipped.
- Run the narrowest relevant tests first, then broader regression tests appropriate to the scope.
- Record exact commands and results in the completion report.

## 12. Non-functional requirements

The PRD defines provisional targets that require validation against the eventual infrastructure and workload:

| Measure | Provisional target |
|---|---:|
| Monthly availability | 99.5% |
| Trip search latency | p95 ≤ 2.5 seconds |
| Common read latency | p95 ≤ 1 second |
| Booking/seat-hold latency | p95 ≤ 2 seconds, excluding external provider latency |
| Recovery Point Objective | 15 minutes |
| Recovery Time Objective | 4 hours |

Do not claim these targets are achieved without measurement under a documented test profile and environment.

Agents should consider:
- Performance and query efficiency.
- Scalability and backpressure.
- Reliability and retry safety.
- Observability and alerting.
- Backup restoration and disaster recovery.
- Accessibility and localization.
- Browser and device compatibility for PWA functionality.

## 13. Background jobs and asynchronous processing

Background jobs may be required for:
- Seat-hold expiry.
- OTP expiry.
- Trip reminders.
- Payment status reconciliation.
- Missing callback status queries.
- Refund reconciliation.
- Notification delivery and retry.
- Manifest synchronization.
- Document expiry checks.
- Schedule-based trip generation.
- Reporting.

All jobs must:
- Be safe to retry.
- Be idempotent where they affect bookings, money, or tickets.
- Record useful execution status and failure details.
- Have bounded retry behavior and a recoverable failure path.
- Avoid silently dropping critical work.

Do not introduce a queue or scheduler dependency until the repository and deployment architecture have been inspected and the choice is justified.

## 14. Development workflow

For each assigned task, follow this sequence.

### Step 1 — Understand

- Start with the document map in §1.1 and read the relevant authoritative files, including PRD sections and the current phase in `roadmap.md`.
- For UI or motion work, read `docs/design-system.md` and `docs/agent-skills.md`, then the specific skill's `SKILL.md` where applicable.
- Inspect repository state and related implementation.
- Identify affected requirements, users, APIs, models, and tests.
- Identify assumptions, dependencies, and risks.

### Step 2 — Plan

Provide a concise plan for non-trivial work:
- Files or modules likely to change.
- Intended behavior.
- Data or API impact.
- Security and authorization impact.
- Tests to add or update.
- Risks and stop conditions.

Do not produce a large plan for a trivial, isolated change.

### Step 3 — Implement narrowly

- Make the smallest complete change.
- Follow established code conventions.
- Preserve unrelated work.
- Add or update tests.
- Update documentation when behavior, configuration, or setup changes.
- Avoid unrelated refactoring.

### Step 4 — Verify

Run appropriate checks, such as:
- Formatting.
- Linting.
- Type checking.
- Unit tests.
- Integration tests.
- Concurrency tests.
- Build.
- Relevant end-to-end or manual checks.

Do not run destructive, costly, production-facing, or externally visible operations without authorization.

### Step 5 — Review

Inspect the final diff for:
- Scope creep.
- Accidental file changes.
- Secrets or sensitive data.
- Authorization gaps.
- Data-integrity problems.
- Race conditions.
- Missing tests.
- Incomplete documentation.
- Unresolved assumptions.

### Step 6 — Report and stop

Provide a concise, evidence-based report containing:
1. Verdict: PASS, PARTIAL, FAIL, or BLOCKED.
2. Summary of changes.
3. Requirements addressed.
4. Files changed.
5. Tests and exact results.
6. Checks not run and why.
7. Known limitations and unresolved decisions.
8. Risks or follow-up work.
9. Git status and confirmation that no unapproved commit, push, or deployment occurred.

Stop at the requested scope. Do not automatically begin the next phase.

## 15. Approval and stop gates

Stop and request owner approval before:

- Changing an approved product rule or architecture direction.
- Choosing an unresolved business-policy value.
- Selecting a production payment, messaging, hosting, storage, or mapping provider where approval is required.
- Introducing a material new dependency or paid service.
- Making a breaking API or data-model change with broad downstream impact.
- Performing destructive data operations or irreversible migrations.
- Accessing or modifying production systems or data.
- Committing, pushing, merging, releasing, or deploying.
- Changing security boundaries, role permissions, or financial authorization rules.
- Weakening tests or acceptance criteria.
- Proceeding when required credentials, provider contracts, legal review, device evidence, or operational decisions are missing.

When blocked, state:
- What is blocked.
- The exact missing decision, evidence, or permission.
- Why it is necessary.
- The safest next action.

Do not bypass a stop gate by using a mock, fallback, hard-coded value, or permissive default unless that behavior is explicitly approved for the task.

## 16. Configuration and unresolved decisions

The following are intentionally unresolved in PRD v1.1. Agents must not invent values:

- Passenger cancellation cutoffs.
- Rescheduling cutoffs.
- Operator cancellation/rescheduling fee limits and Maralink minimum protections.
- Materiality thresholds for replacement-vehicle changes.
- Offline manifest maximum validity.
- Supported offline boarding device/browser matrix.
- Scanner handover and recovery procedure details.
- Customer support hours and response SLAs.
- Commission rates and exact commission configuration.
- Payment provider contract, production credentials, and settlement cadence.
- Production SMS, WhatsApp, and email provider choices.
- Production maps/geocoding provider choice.
- Hosting and production infrastructure choices.
- Legal review of payment and settlement activities.
- Privacy documentation and confirmed controller/processor roles.
- Production monitoring, incident response, backup, and disaster-recovery evidence.

Use clearly named configuration placeholders only where implementation can safely proceed without deciding the value. If a missing value affects a critical user or financial decision, fail closed rather than guessing.

## 17. Documentation conventions

- Use Markdown for project documentation.
- Use descriptive filenames and stable headings.
- Keep the root document map in §1.1 accurate whenever documents are added, renamed, or moved, and update `progress.md` and `roadmap.md` links to match actual filenames.
- Keep documentation close to the feature or workflow it describes.
- Update setup instructions when commands, environment variables, or prerequisites change.
- Document environment variables without including real secrets.
- Document API contracts and state transitions.
- Record material architecture decisions in an Architecture Decision Record (ADR) when the project adopts that convention.
- Keep examples clearly marked as illustrative or test-only.
- Use exact requirement identifiers where established.
- Do not leave contradictory or obsolete instructions in place; identify and reconcile them.

## 18. Definition of done

A task is complete only when all applicable conditions are satisfied:

- The change implements the approved requirement.
- Business rules are enforced server-side.
- Authorization is correct and tested.
- Data integrity is protected by appropriate constraints and transactions.
- Failure, retry, and recovery behavior is defined.
- Relevant automated tests pass.
- Security and privacy implications are addressed.
- Audit requirements are implemented.
- English and Kiswahili are handled for affected user-facing functionality.
- Documentation is updated.
- The final diff is reviewed.
- Limitations and unverified behavior are disclosed.
- No unapproved commit, push, deployment, or production action has occurred.

A frontend screen, successful compilation, or passing isolated unit test is not sufficient evidence for completion of a critical booking, payment, inventory, ticketing, or boarding workflow.

## 19. Initial implementation priorities

Follow the dependency order in the PRD. At a high level:

1. Repository and environment foundation.
2. Identity, authentication, authorization, and audit.
3. Operator onboarding and governance.
4. Fleet, versioned seat layouts, routes, stops, schedules, and trips.
5. Fare governance and pricing.
6. Search, booking legs, holds, and database-enforced seat inventory.
7. Payment adapter, idempotency, reconciliation, and refunds.
8. Ticket issuance and verification.
9. Operator operations and disruption workflows.
10. Online and offline boarding.
11. Localization, notifications, administration, reporting, and hardening.
12. Production readiness, legal/compliance validation, operational controls, and recovery evidence.

Do not start a downstream phase while a prerequisite invariant or dependency is unresolved.

---

## 20. Final instruction

Build Maralink as a reliable, auditable single-bus-company transport platform. Preserve the approved product behavior, protect passenger and financial data, enforce critical rules in the backend and database, and report evidence honestly.

**When uncertain, do not guess or silently change the product. Inspect, explain the uncertainty, and ask for the smallest decision needed to proceed safely.**
