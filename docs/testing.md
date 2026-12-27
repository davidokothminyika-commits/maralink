# Maralink — Testing

> Follow [`../AGENTS.md`](../AGENTS.md) §1.1 for document authority. Requirements come from [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md); UI rules come from [`design-system.md`](./design-system.md) and [`animate.md`](./animate.md). Testing starts with development, not at the end.

## 1. Tools (proposed, not set by the PRD)

| Layer | Tool |
|---|---|
| Unit | Vitest |
| API and integration | Supertest with a real PostgreSQL instance |
| Components | React Testing Library |
| End to end | Playwright |
| Accessibility | axe-core plus manual keyboard and screen-reader checks |
| Load | k6 |

Do not mock the database for inventory tests: the overlap constraint is part of what is tested.

## 2. Required coverage

### Unit
Fare calculation and precedence, booking and payment state transitions, seat range overlap, cancellation and rescheduling calculations, commission, ticket verification, authorization policies.

### Integration
Database constraints, booking and seat allocation, payment provider adapters, callback idempotency, refunds, route and trip publication, notification adapters, manifest generation and verification.

### Concurrency
- Same trip and seat, overlapping segments: at most one succeeds.
- Adjacent segments: both succeed only when segment sales are enabled.
- Concurrent hold creation, and hold expiry during checkout (10-minute default).
- Payment success during a competing booking attempt.

### Payments
Success, failure, delayed, missing, duplicate and invalid callbacks, status query, reversal, late success after seat resale, refund start and completion. A timeout stays pending or unknown, never failed.

### Disruptions
Replacement with enough and with fewer seats (priority by confirmation time), passenger rejection, trip cancellation, full refund, alternative transport, rescheduling one return leg only.

### Offline boarding
Valid, invalid-signature and expired manifests; valid and invalid tickets offline; duplicate scan on one device; scanner handover; synchronization and conflicts; unauthorized manual additions. Never assert global duplicate prevention across disconnected devices.

### Security
Unauthorized and cross-operator access, account enumeration, OTP replay, rate limits, privilege escalation, forged callbacks and tickets, unauthorized admin actions.

## 3. End-to-end journeys

1. Passenger: search, stops, seat, details, fare and policy, M-Pesa sandbox payment, ticket.
2. Operator: onboarding, fleet, route and fare proposal, trip publication.
3. Administrator: approvals, cancellation decision, reconciliation, audit log.
4. Boarding: download manifest, go offline, scan, reconnect, synchronize.

## 4. UI checks

- Each important screen: loading, empty, success, validation error, network error, permission denied, stale data, pending, offline, expired session, conflict, not found.
- Skeletons appear after 200ms, match the layout, and end in content, empty, or error.
- No hover motion on touch; reduced motion removes movement; no magnetic effect on payment or operational screens.
- English and Kiswahili complete, with no clipped text. Amounts show in KES.
- Keyboard focus, labels, contrast, and 44px touch targets.

## 5. Performance targets (provisional)

| Operation | p95 |
|---|---|
| Trip search | 2.5s or less |
| Common reads | 1s or less |
| Booking and seat hold | 2s or less |

Define the load profile before measuring. Payment provider response time is excluded.

## 6. Release gates

- Unit, integration, concurrency, and end-to-end tests pass in CI.
- Every acceptance criterion AC-01 to AC-20 has linked evidence.
- No known critical defect is open.
- Backup restoration tested against RPO 15 minutes and RTO 4 hours.
- Offline behavior verified on the approved device and browser matrix (still to be decided).

## 7. Related documents

Start at [`../AGENTS.md`](../AGENTS.md) §1.1 for the authority order and document map.

- [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md) — approved requirements baseline, including AC-01 to AC-20.
- [`../roadmap.md`](../roadmap.md) — delivery phases and gates.
- [`../progress.md`](../progress.md) — verified project status and open decisions.
- [`architecture.md`](./architecture.md) — system boundaries and workflows to test.
- [`database.md`](./database.md) — constraints and concurrency invariants to test.
- [`design-system.md`](./design-system.md) and [`animate.md`](./animate.md) — UI and motion rules for UI checks.
- [`security.md`](./security.md) — required security tests and prohibited actions.
- [`deployment.md`](./deployment.md) — environment setup and release gates.
- [`agent-skills.md`](./agent-skills.md) — installed design/animation skills and usage constraints.
