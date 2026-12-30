# Maralink — System Architecture

**Baseline:** Maralink PRD v1.1 · 27 December 2026  
**Status:** Engineering architecture derived from the approved PRD  
**Scope:** V1

> This document translates the PRD into an implementation architecture. It does not override the PRD. Unresolved provider, hosting, policy, and operational choices remain configuration or release decisions; developers must not invent them.

## 1. Architectural goals

Maralink is a multi-operator bus-ticketing and transport-management platform governed by Maralink. The architecture must:

- Provide one authoritative backend and business-rule implementation for all clients.
- Support passengers, operators, Maralink administration, and boarding staff.
- Protect seat inventory across overlapping journey segments, including concurrent requests.
- Support single-leg, multi-leg, and linked return journeys, including different operators.
- Make payments, refunds, commissions, settlements, and operational decisions traceable.
- Keep payment providers behind adapters.
- Support controlled offline boarding without claiming impossible global consistency across disconnected devices.
- Support English and Kiswahili from launch and KES as the launch currency.
- Allow additional operators, routes, payment providers, and client applications without rewriting core business logic.

## 2. Approved technology direction

| Layer | Approved direction |
|---|---|
| Passenger, operator, admin interfaces | React, Vite, TypeScript |
| Styling | Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| API | Versioned REST under `/api/v1` |
| Validation | Zod |
| Ticket document | Server-side PDF generation |
| Ticket verification | QR code with signed payload or secure opaque reference |
| Maps | OpenStreetMap with Leaflet |
| Payments | Daraja through a payment-provider adapter |
| Offline boarding | PWA, IndexedDB, service workers, Web Crypto |

Specific hosting, infrastructure, provider contracts, and deployment topology remain subject to implementation and operational validation.

## 3. Logical system context

```mermaid
flowchart TB
    Passenger[Passenger Web App / PWA]
    Operator[Operator Portal]
    Admin[Maralink Admin Portal]
    Boarding[Boarding PWA]
    API[Versioned REST API]
    Domain[Application and Domain Services]
    DB[(PostgreSQL)]
    Jobs[Background Job Workers]
    Payment[Payment Provider Adapter]
    Daraja[Authorized Daraja / Payment Provider]
    Notify[Notification Adapters]
    SMS[SMS Provider]
    InApp[In-app Notifications]
    Storage[Document / Ticket Storage]

    Passenger --> API
    Operator --> API
    Admin --> API
    Boarding --> API
    API --> Domain
    Domain --> DB
    Domain --> Payment
    Payment <--> Daraja
    Domain --> Notify
    Notify --> SMS
    Notify --> InApp
    Domain --> Storage
    Jobs <--> DB
    Jobs --> Payment
    Jobs --> Notify
```

All clients use the same authoritative backend. Client-side checks improve usability but never replace backend authorization, inventory, payment, or state-transition validation.

## 4. Application boundaries

### 4.1 Passenger application
Responsive web application with installable PWA capabilities. Owns the passenger-facing experience: registration, phone verification, search, stop selection, fares, seat selection, passenger details, checkout, ticket access, booking history, cancellation/rescheduling requests, refund status, disruption notices, language selection, and support access.

### 4.2 Operator portal
Supports operator onboarding and company profile management; terminals; fleet and seat layouts; route and fare proposals; schedules and trips; booking visibility; manifests; boarding status; disruptions and replacement vehicles; staff permissions; and operational reports.

### 4.3 Maralink administration portal
Supports operator, route, and fare approval; pricing and commission configuration; platform settings; trip and booking oversight; disruption escalation; cancellation decisions; refund oversight; reconciliation; user and role administration; audit access; support; and reporting.

### 4.4 Boarding PWA
Supports staff authentication, assigned-trip selection, signed manifest download and verification, QR scanning, online/offline validation, boarding events, local duplicate-scan detection, controlled offline additions, synchronization, and audit evidence.

## 5. Backend architecture

Use a modular monolith for V1: one deployable backend with explicit domain modules and boundaries. This keeps transactions involving bookings, inventory, and payments tractable while allowing modules to be extracted later if operational evidence justifies it. This is an implementation recommendation, not a change to the PRD's approved technology direction.

Suggested module boundaries:

| Module | Responsibilities |
|---|---|
| Identity & Access | Users, passenger profiles, OTP, sessions, roles, permissions |
| Operators | Onboarding, approvals, documents, staff assignments |
| Terminals | Operator terminals and boarding locations |
| Fleet | Vehicles, documents, seat layouts and versions |
| Network | Stops, routes, route-stop order, approvals |
| Scheduling | Schedule templates, trip instances, trip stops, vehicle assignments |
| Pricing | Fare proposals, approvals, pricing policies, commission rules, snapshots |
| Search | Trip discovery and availability projection |
| Booking | Bookings, legs, passengers, holds, allocations, linked returns |
| Payments | Provider adapters, payment events, status queries, refunds |
| Accounting | Ledger, commissions, settlement obligations, reconciliation |
| Ticketing | Ticket issuance, QR payloads, revocation and verification |
| Boarding | Manifests, scanner devices, boarding events, offline authorization |
| Disruptions | Delays, cancellations, replacements, reassignment and resolution |
| Communications | Notifications, delivery attempts, support cases |
| Administration & Audit | Governance actions, audit logs, configuration and reporting |

Modules should expose application services rather than directly manipulating another module's tables. Cross-module workflows should use explicit service calls and database transactions where atomicity is required.

## 6. Request and workflow architecture

### 6.1 Standard request path
1. Client sends HTTPS request to `/api/v1`.
2. Middleware applies request ID, authentication, rate limits where applicable, and structured logging.
3. Route handler validates input with Zod.
4. Authorization policy checks role, permission, ownership, and operator scope.
5. Application service executes domain rules and database transaction.
6. Response uses a consistent success/error envelope.
7. Durable side effects are queued through an outbox or equivalent reliable job mechanism where appropriate.

### 6.2 Booking and inventory workflow
1. Search returns concrete trip instances, ordered trip stops, valid fares, and availability.
2. Passenger selects boarding/alighting stops and a seat.
3. Backend validates stop order, fare, trip publication, operator segment-sales setting, and seat layout version.
4. Backend creates a time-limited hold (default 10 minutes) while enforcing the same inventory overlap invariant used for confirmed allocations.
5. Booking is created in `PENDING_PAYMENT`; fare and policy snapshots are stored.
6. Payment is initiated through the provider adapter.
7. On authoritative success, backend revalidates payment and inventory, then confirms the booking and issues tickets atomically or through a recoverable workflow.
8. If payment is unknown, query provider status; do not assume failure.
9. If payment succeeds after the seat has been resold, do not displace the confirmed passenger. Offer alternatives only with passenger acceptance or refund.

### 6.3 Payment callback workflow
- Verify provider authenticity and callback integrity.
- The Daraja callback URL carries an unguessable per-environment secret path segment (`PAYMENT_CALLBACK_SECRET`, at least 32 random characters). The endpoint is `/api/v1/payments/mpesa/callback/<secret>`; missing or wrong secrets return `404` and create no event. The secret is never logged — request-path logging redacts the segment — and `server/.env` is git-ignored. This capability URL is the Phase 5 callback authentication control; it does not replace Daraja signature verification where the provider supports it.
- Persist provider event evidence securely.
- Deduplicate using provider transaction/event identifiers.
- Apply state changes idempotently.
- Never trust client-reported payment success.
- Never confirm a booking from a callback alone. A success callback whose provider status query is indeterminate leaves the payment `PENDING` and the callback event unprocessed; the client status poll and the 30-second reconciliation job re-query the provider, and confirmation/ticket issuance happens only after a definitive successful status query. Indeterminate covers a 404/unparseable/no-result query and the live sandbox interim response HTTP 200 `ResultCode 4999` "The transaction is still under processing"; terminal codes such as 0 (success), 1032 (cancelled) and 1037 (DS timeout) are definitive. An explicit failure callback may record a failed attempt because failure never confirms a booking.
- The Daraja adapter normalizes the stored E.164 phone to the digits-only MSISDN Daraja requires for `PartyA`/`PhoneNumber` (`+254700000000` and `0700000000` → `254700000000`); sending the leading `+` is rejected with HTTP 400 `400.002.02` "Invalid PhoneNumber".
- If callbacks are missing or delayed, query provider status.
- Keep reconciliation capable of comparing internal records with provider records.
- Cache the Daraja OAuth access token until near its `expires_in` expiry and coalesce concurrent token requests; status polling backs off after the first ~10 seconds and the client shows a "still confirming" state after ~2 minutes without treating the wait as failure.

### 6.4 Offline boarding workflow
1. Authorized staff authenticate online and select an assigned trip.
2. Backend issues a trip-specific, versioned, signed manifest.
3. PWA verifies the signature before trusting the manifest and stores required data in IndexedDB.
4. Offline scans validate against the local manifest and record staff/device, manifest version, time, and result.
5. One authoritative offline scanner per trip is used, or a controlled handover is recorded.
6. On reconnection, events synchronize; backend detects conflicts and retains evidence.
7. Offline manual additions require signed authorization or another verifiable approval mechanism.

Disconnected devices cannot guarantee global duplicate prevention. The product must not claim otherwise.

## 7. Data ownership and tenancy

- Every operator-owned operational record must be scoped to an operator.
- Operator staff may access only their own company's data and only within assigned duties.
- Passenger access is restricted to the passenger's own account and authorized booking information.
- Maralink administrative permissions are separated by responsibility.
- Finance and refund actions require explicit permissions.
- Backend authorization is mandatory on every protected operation; hiding a frontend page is not authorization.

## 8. API conventions

Base path: `/api/v1`.

Domain groups:
- `/auth`, `/passengers`, `/operators`, `/terminals`, `/fleet`
- `/routes`, `/stops`, `/schedules`, `/trips`, `/fares`
- `/search`, `/bookings`, `/payments`, `/refunds`
- `/tickets`, `/boarding`, `/disruptions`, `/notifications`
- `/admin`, `/reports`, `/audit`

Conventions:
- Zod validation at API boundaries.
- Stable machine-readable error codes and safe messages.
- Pagination, filtering, and sorting for suitable list endpoints.
- Idempotency keys for sensitive create/execute operations.
- Rate limiting for OTP, authentication, search abuse, and other sensitive public endpoints.
- Authenticated provider callbacks with provider-specific verification.
- API documentation and structured logs.
- Do not expose secrets or internal implementation details in errors.

## 9. Background processing

Use retry-safe workers for:
- Seat-hold expiration and OTP expiration.
- Trip reminders and notification retries.
- Payment status reconciliation and missing-callback queries.
- Refund status reconciliation.
- Manifest synchronization.
- Document expiry checks.
- Scheduled trip generation where applicable.
- Operational reports.

Jobs must be observable, recoverable, and idempotent where financial or booking state is affected. A failed job must not silently alter a booking's business state.

## 10. Security and operational architecture

- HTTPS in production; secure secret management; no production secrets in source control or frontend bundles.
- Modern password hashing, secure sessions, OTP hashing/expiry/replay prevention, and rate limits.
- Server-side authorization and least privilege.
- Input validation and protection against common web vulnerabilities.
- Signed ticket payloads or opaque verifiable references.
- Signed, versioned offline manifests.
- Protected audit records.
- Backups and tested recovery procedures.
- Structured application logs, error monitoring, performance metrics, background-job monitoring, payment monitoring, and critical alerts.

Provisional PRD targets (validate against selected infrastructure):
- Monthly availability: 99.5%.
- Trip search: p95 ≤ 2.5 seconds.
- Common reads: p95 ≤ 1 second.
- Booking and seat holds: p95 ≤ 2 seconds.
- RPO: 15 minutes.
- RTO: 4 hours.

## 11. Environments and configuration

Maintain separate Development, Testing, Staging, and Production environments. Configuration must be external to source code and validated at startup. Secrets include database credentials, auth secrets, OTP credentials, payment credentials, webhook verification secrets, notification credentials, signing keys, and storage credentials.

## 12. Delivery sequence

Follow PRD dependencies:
1. Foundation: project, environments, database, identity, authorization, audit, API conventions, localization foundation.
2. Operator and transport management: onboarding, terminals, fleet, seat layouts, routes, schedules, trips, approvals.
3. Search and booking: fares, inventory, segment sales, holds, multi-leg and return journeys, concurrency protection.
4. Payments and ticketing: provider adapter, callbacks, idempotency, status queries, reconciliation, refunds, QR verification.
5. Operations and disruptions: manifests, replacement vehicles, reassignment, cancellation, rescheduling, notifications.
6. Offline boarding and localization: PWA, signed manifests, scanner handover, synchronization, English/Kiswahili.
7. Administration and hardening: reporting, support, security/performance tests, recovery tests, monitoring.

## 13. Architecture decision and change control

The PRD is the approved product baseline. Any implementation decision that affects business behavior, data integrity, security, or external contracts must be documented. Do not silently change:
- operator proposal / Maralink approval governance;
- segment-based seat allocation and no-overlap enforcement;
- independent booking-leg and return-leg behavior;
- payment authority and late-payment rules;
- passenger consent for alternatives;
- cancellation authority and replacement-vehicle responsibility;
- offline scanner limitations;
- audit and append-only financial history.

## 14. Related documents

Start at [`../AGENTS.md`](../AGENTS.md) for the authority order and document map.

- [`../roadmap.md`](../roadmap.md) — delivery phases and gates.
- [`../progress.md`](../progress.md) — verified project status and open decisions.
- [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md) — approved requirements baseline.
- [`design.md`](./design.md) — system and product design baseline.
- [`database.md`](./database.md) — relational model and integrity rules.
- [`design-system.md`](./design-system.md) — visual, motion and interaction system.
- [`animate.md`](./animate.md) — animation and interaction specification.
- [`legal-compliance-architecture.md`](./legal-compliance-architecture.md) — privacy, regulatory and compliance controls.
- [`security.md`](./security.md) — agent-facing security rules derived from the PRD.
- [`testing.md`](./testing.md) — proposed test tooling, required coverage, and release gates.
- [`deployment.md`](./deployment.md) — proposed deployment topology, environments, and rollback controls.
- [`agent-skills.md`](./agent-skills.md) — installed design/animation skills and usage constraints.
