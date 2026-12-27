# Maralink — System and Product Design

**Project:** Maralink — Safari Nywee  
**Document:** System and product design baseline  
**Version:** 1.0  
**Last updated:** 27 December 2026  
**Status:** Proposed design baseline — subject to owner review and architecture decisions

---

## 1. Purpose

This document describes the proposed system structure, application boundaries, domain design, interaction principles, data-integrity controls and technical patterns for Maralink V1.

It translates the approved product direction and requirements into a design that can guide architecture, implementation and review. It is not a substitute for the PRD, detailed API contracts, database schema, security design, architecture decision records (ADRs), or provider specifications.

Where a detailed implementation choice has not been approved, this document states the design intent and marks the choice as open. Contributors and coding agents must not treat a proposal as permission to select a provider, introduce a new service, change a business rule, or expand scope.

## 2. Design authority and related documents

Use these documents together:

| Document | Authority |
|---|---|
| [`../AGENTS.md`](../AGENTS.md) | Project-wide engineering rules, agent boundaries, safety and approval gates; includes the document map. |
| [`../progress.md`](../progress.md) | Evidence-based project status and current blockers. |
| [`../roadmap.md`](../roadmap.md) | Delivery phases, dependencies and exit gates. |
| [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md) | Approved PRD: product scope, requirements, business rules and acceptance criteria. |
| Approved ADRs | Decisions that resolve technical choices left open by this design. |
| [`design-system.md`](./design-system.md), [`animate.md`](./animate.md), [`architecture.md`](./architecture.md), [`database.md`](./database.md), [`legal-compliance-architecture.md`](./legal-compliance-architecture.md), [`security.md`](./security.md), [`testing.md`](./testing.md), [`deployment.md`](./deployment.md), [`agent-skills.md`](./agent-skills.md) | Supporting visual/motion, architecture, data, compliance, security, testing, deployment, and agent-tooling baselines. |
| This document | High-level system, domain and interaction design baseline. |

If this document conflicts with a later owner-approved PRD decision or ADR, follow the approved decision and update this document. Do not silently resolve conflicts in code.

## 3. Product and design goals

Maralink is a Kenyan multi-operator bus-ticketing and transport-management platform. It must support Maralink's own transport operations as well as independent bus companies that are approved to publish services.

The design must:

1. Make it straightforward for passengers to discover, compare and book available journeys.
2. Give operators controlled tools to manage companies, offices, vehicles, routes, schedules, fares and trip operations.
3. Give Maralink administrators oversight of operator approval, platform configuration, disputes, financial records and operational exceptions.
4. Prevent double allocation of seats, including when different passengers travel over non-overlapping segments of the same trip.
5. Treat payment state, booking state and seat inventory as related but distinct state machines.
6. Preserve auditable records for financial and administrative activity.
7. Support boarding verification when connectivity is unavailable, while clearly communicating offline limitations.
8. Provide English and Kiswahili at launch.
9. Work responsively across desktop, tablet and mobile web experiences.
10. Keep external providers replaceable behind application-owned interfaces.

## 4. V1 scope and boundaries

### 4.1 Included application surfaces

- **Passenger application:** search, journey selection, seat selection, booking, payment, ticket access, booking history and permitted journey management.
- **Operator portal:** company and office operations, fleet, seat layouts, routes, schedules, fares, bookings, manifests, staff and company reporting.
- **Maralink administration portal:** operator applications and approvals, users, locations, routes, platform policies, bookings, payments, refunds, commissions, reports, audit and operational oversight.
- **Boarding interface:** conductor trip assignments, manifests, QR/manual verification, boarding status and controlled offline synchronization.

These are logical product surfaces. They may share a client application and component system where that remains maintainable and secure. Separate deployment or application boundaries require an explicit architecture decision.

### 4.2 V1 exclusions and constraints

- Native Android and iOS applications are not part of V1. The boarding interface is planned as a web/PWA experience.
- The initial map feature displays journey geography and route stops; it is not live vehicle GPS tracking.
- KES and M-Pesa are the V1 currency/payment direction. Architecture should not unnecessarily prevent future payment methods or currencies.
- English and Kiswahili are launch languages.
- Do not assume Maralink holds passenger funds. The authorized payment provider handles collection and settlement under the approved arrangement; Maralink records booking, commission and settlement obligations.
- Do not promise global duplicate prevention when two offline devices cannot communicate.

## 5. High-level architecture

### 5.1 Architectural style

Use a **modular monolith** for the initial release. Keep the frontend and backend as separately structured applications, while organizing the backend into cohesive business modules with explicit interfaces.

This avoids premature distributed-system complexity while preserving internal boundaries that can be tested and evolved.

Do not introduce microservices, message brokers, additional databases or separate deployable services without an ADR that explains the operational need and trade-offs.

### 5.2 Logical architecture

```text
+---------------------------------------------------------------+
|                       User Interfaces                         |
|                                                               |
| Passenger Web/PWA | Operator Portal | Admin Portal | Boarding |
+-------------------------------+-------------------------------+
                                |
                         HTTPS / REST API
                         /api/v1
                                |
+-------------------------------v-------------------------------+
|                    Express API Application                    |
|                                                               |
| Authentication | Validation | Authorization | Rate Limiting  |
| Error Handling | Request Context | Audit Context              |
+-------------------------------+-------------------------------+
                                |
+-------------------------------v-------------------------------+
|                      Business Modules                         |
|                                                               |
| Identity & Users       Companies & Offices                    |
| Fleet & Seat Layouts   Locations & Routes                     |
| Schedules & Fares      Search & Availability                  |
| Bookings & Inventory   Payments & Reconciliation              |
| Tickets & Boarding     Disruptions & Rescheduling              |
| Commissions & Ledger   Notifications & Reporting              |
| Administration & Audit                                         |
+-------------------------------+-------------------------------+
                                |
+-------------------------------v-------------------------------+
|                     Persistence / Services                    |
|                                                               |
| PostgreSQL + Prisma | File Storage | Background Jobs          |
| Realtime Updates (where required) | Audit Records             |
+-------------------------------+-------------------------------+
                                |
+-------------------------------v-------------------------------+
|                    External Provider Adapters                 |
|                                                               |
| Daraja/M-Pesa | SMS | Email/Optional Channels | Maps/Routing   |
| Identity Provider(s), if approved                             |
+---------------------------------------------------------------+
```

The diagram represents logical responsibilities, not a final deployment topology. Hosting, file-storage provider, job execution mechanism, realtime transport and provider choices remain subject to review.

### 5.3 Proposed technology direction

| Concern | Current direction | Notes |
|---|---|---|
| Client | React, Vite, TypeScript | Responsive web/PWA surfaces. |
| Styling | Tailwind CSS | Use shared design tokens and reusable components. |
| API | Node.js, Express, TypeScript | Versioned REST API under `/api/v1`. |
| Database | PostgreSQL | Relational integrity and transactional booking operations. |
| ORM | Prisma | Schema and migration management; raw SQL may be needed for database-specific invariants. |
| Validation | Zod | Validate untrusted input at API boundaries and share appropriate contracts. |
| Maps | OpenStreetMap data and Leaflet rendering | Routing service remains undecided. |
| PDF | Server-side PDF generation | Library to be selected and reviewed. |
| QR | QR generation and verification library | Payload format and signing approach require a detailed design. |
| Testing | Vitest, Supertest and Playwright | Exact test organization to be established in the repository. |
| Version control | Git and GitHub | Branch, CI and protection policy require owner confirmation. |

Do not interpret this table as approval to install packages or create accounts. Dependency selection and repository changes remain subject to the project workflow.

## 6. Application and module boundaries

Each business module owns its business rules and state transitions. HTTP controllers should translate requests and responses; they should not become the home of domain logic.

### 6.1 Identity and access

Responsibilities:
- User identity and authentication lifecycle.
- Phone verification and account recovery.
- Role and permission evaluation.
- Session/token lifecycle.
- User profile and passenger profile boundaries.

### 6.2 Companies and offices

Responsibilities:
- Company application and approval state.
- Company documents and verification metadata.
- Company profile and operating status.
- Maralink booking-office records.
- Booking Officer assignments and office scope.

### 6.3 Fleet and seat layouts

Responsibilities:
- Bus and vehicle records.
- Seat definitions, labels and layout versions.
- Vehicle capacity and operational availability.
- Mapping physical seats to a trip's assigned layout.

Seat-layout changes must not silently rewrite the meaning of seats already allocated to a published or booked trip. Trip-level layout snapshots or an equivalent versioning strategy must be designed before implementation.

### 6.4 Locations, routes and schedules

Responsibilities:
- Managed locations and stop records.
- Operator-proposed routes and ordered stops.
- Maralink route approval and publication.
- Schedule templates and dated trip instances.
- Trip-specific stop sequence and timing data.
- Route map geometry and display.

Routes must be represented as structured stop records, not only as a text string. The initial location catalogue is configurable; do not hard-code the initial towns into UI logic.

### 6.5 Fares and pricing

Responsibilities:
- Operator fare proposals.
- Maralink approval and publication.
- Origin-destination fare resolution.
- Approved fallback rules and platform pricing rules.
- Effective dates and immutable booking fare snapshots.

Maralink cannot change an operator's proposed price without operator approval. If no valid fare can be resolved, checkout must be blocked rather than guessing or displaying a fabricated amount.

### 6.6 Search and availability

Responsibilities:
- Search by origin, destination, date and passenger count.
- Return eligible trips and published fares.
- Calculate availability using trip, seat and journey-segment rules.
- Exclude expired holds and invalid trip states.
- Avoid exposing another passenger's personal or booking information.

Search availability is informative until a hold or booking transaction succeeds. The final booking operation must revalidate inventory transactionally.

### 6.7 Booking and inventory

Responsibilities:
- Booking and booking-leg lifecycle.
- Passenger records attached to bookings.
- Seat holds and expiry.
- Seat allocation and release.
- Return journeys and linked bookings.
- Booking references and booking history.
- Cancellation and rescheduling requests.

This module is a critical integrity boundary. It must coordinate with payments without allowing a payment callback to bypass booking or inventory rules.

### 6.8 Payments and reconciliation

Responsibilities:
- Payment intent and transaction records.
- Provider adapter calls.
- Callback validation and idempotent event handling.
- Provider status queries.
- Payment reconciliation and exception queues.
- Refund request and execution records.

Provider-specific payloads must not leak throughout the domain model. Normalize provider responses into application-owned payment states.

### 6.9 Tickets and boarding

Responsibilities:
- Consolidated ticket generation per booking, with relevant journey and passenger details.
- QR payload creation and validation.
- Trip manifest generation.
- Conductor assignment and trip-scoped access.
- Online and offline boarding verification.
- Synchronization and conflict reconciliation.

A ticket is evidence of an authorized booking/payment outcome; a QR image alone is not authorization.

### 6.10 Disruptions and service recovery

Responsibilities:
- Operator disruption reporting.
- Breakdown and replacement-bus workflow.
- Capacity comparison and reseating.
- Passenger acceptance/rejection.
- Operator cancellation request and Maralink decision.
- Emergency override with authorization and audit.
- Passenger cancellation, rescheduling and refund outcomes.

Keep disruption decisions explicit and auditable. Do not silently mutate confirmed journeys or seats.

### 6.11 Financial records and reporting

Responsibilities:
- Commission policy versions and calculations.
- Operator-specific commercial terms.
- Append-only financial ledger.
- Settlement obligations and status.
- Reconciliation and reporting.
- Authorized compensating adjustments.

Payment-provider settlement and Maralink's internal commission/obligation records are separate concepts and must be represented separately.

## 7. Domain model overview

This is a conceptual model, not a final Prisma schema. Names and relationships may be refined in an ADR and data dictionary.

| Domain | Core concepts |
|---|---|
| Identity | `User`, `PassengerProfile`, role/permission assignments, verification records, sessions. |
| Operator governance | `Company`, `CompanyApplication`, `CompanyDocument`, `BookingOffice`, staff assignments. |
| Fleet | `Bus`, `SeatLayout`, `Seat`, layout/version records. |
| Network | `Location`, `Route`, `RouteStop`, route approval/publication records. |
| Operations | `Schedule`, trip instance, `ScheduleStop`, conductor assignment. |
| Pricing | Fare proposal, approved fare, pricing rule, fare snapshot. |
| Booking | `Booking`, `BookingLeg`, `BookingPassenger`, `SeatHold`, seat allocation. |
| Payment | `Payment`, provider event/callback record, reconciliation record, `Refund`. |
| Ticketing | `Ticket`, QR credential/payload metadata, `TicketVerification`, `BoardingManifest`. |
| Disruptions | `Disruption`, replacement assignment, reseating decision, cancellation/reschedule request. |
| Finance | Commission policy/version, commission entry, ledger entry, settlement obligation. |
| Platform | Notification, audit event, administrative configuration. |

### 7.1 Booking and journey legs

A booking may contain multiple journey legs. A return journey may be represented as multiple legs in one booking or as separately linked bookings, according to the approved booking flow.

The design must support:
- A return leg operated by a different company.
- Independent eligibility and rescheduling of a leg.
- Passenger and seat allocations scoped to the correct trip.
- Fare, policy and operator snapshots for each confirmed leg.
- A consolidated passenger-facing ticket where required by the approved ticket design.

Do not assume that one booking always maps to one trip, one operator or one physical seat allocation.

### 7.2 Trip and stop sequence

A route describes an ordered path. A dated trip instance provides the actual operational service and its stop sequence.

Journey-segment comparisons must use the trip's ordered stop sequence, not lexical location names or approximate map coordinates.

### 7.3 Seat allocation and segment overlap

Represent a passenger's occupied journey interval using the boarding and alighting stop sequence positions:

```text
[boardingSequence, alightingSequence)
```

Two allocations for the same physical seat on the same trip conflict when their intervals overlap. Adjacent intervals do not overlap.

Example:

```text
Passenger A: Nairobi ---------------- Nakuru
Passenger B:                         Nakuru -------- Kisumu

A: [0, 1)
B: [1, 2)

These intervals are adjacent and do not overlap.
```

The database must enforce the critical no-overlap invariant, not rely solely on a frontend check or a prior availability query. PostgreSQL exclusion constraints may be appropriate; confirm the exact implementation, extension requirements and migration strategy in an ADR. A raw SQL migration may be necessary where the ORM does not express the constraint.

The operator's segment-sales setting controls whether this reuse model is enabled for the relevant service. When segment sales are disabled, the stricter whole-trip allocation rule applies.

### 7.4 Temporary holds

A hold temporarily reserves inventory while a passenger completes the required booking/payment step. The PRD records a provisional default hold duration; confirm the approved value and expiry semantics before treating it as final.

Hold creation, expiry, confirmation and release must be concurrency-safe. Expired holds must not continue to block availability. A background expiry job is not the sole integrity mechanism: booking transactions must also treat expired holds as inactive based on authoritative server time.

## 8. Booking lifecycle and state design

Use explicit state machines and validate transitions in backend services. The following is a conceptual lifecycle; final enum names and transition tables belong in the detailed domain/API specification.

### 8.1 Booking

```text
DRAFT / INITIATED
       |
       v
   HELD (where applicable)
       |
       +------> EXPIRED
       |
       v
 PAYMENT_PENDING
       |
       +------> PAYMENT_FAILED / CANCELLED
       |
       v
 CONFIRMED
       |
       +------> RESCHEDULE_PENDING
       |              |
       |              +----> CONFIRMED (new leg/trip details)
       |              +----> prior state retained / request rejected
       |
       +------> CANCELLATION_PENDING
                      |
                      +----> CANCELLED / REFUND_PENDING
                      +----> CONFIRMED (request rejected)
```

This diagram is illustrative. Do not implement transitions literally without reconciling payment timing, hold expiry, cash bookings, multi-leg bookings and owner-approved policy.

### 8.2 Payment

Payment state must be separate from booking state. A booking may be pending while a provider transaction is pending, and provider events may arrive late or more than once.

Design for:
- Initiated.
- Pending.
- Succeeded.
- Failed.
- Expired or timed out.
- Reversed/refund pending/refunded, where supported by the provider workflow.
- Reconciliation required for ambiguous outcomes.

Use provider transaction identifiers and application idempotency keys to prevent duplicate processing. Preserve raw provider event evidence securely where required for reconciliation, with sensitive fields redacted from ordinary logs.

### 8.3 Ticket and boarding

Ticket issuance follows the approved confirmation/payment rules. Boarding verification records should distinguish:
- A locally recorded offline scan.
- A server-accepted scan.
- A rejected scan.
- A duplicate or conflicting scan requiring review.

Do not present a locally queued scan as server-confirmed.

## 9. Payment integration design

### 9.1 Provider adapter

Keep provider-specific details behind an application-owned interface, conceptually:

```ts
interface PaymentProvider {
  initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentResult>;
  queryPayment(input: QueryPaymentInput): Promise<PaymentStatusResult>;
  requestRefund?(input: RefundInput): Promise<RefundResult>;
  verifyCallback(input: ProviderCallbackInput): Promise<VerifiedProviderEvent>;
}
```

This is illustrative pseudocode, not a final API contract. Actual method signatures and refund capabilities depend on the selected provider and approved integration.

### 9.2 Callback handling

1. Receive the callback at a protected API endpoint.
2. Validate authenticity and required fields using the provider's documented mechanism.
3. Persist a provider event/idempotency record.
4. Reject or safely ignore duplicate events.
5. Resolve the related payment and booking using trusted server-side identifiers.
6. Apply an allowed payment transition in a database transaction.
7. Reconcile booking and inventory state without displacing a confirmed passenger.
8. Record an audit/reconciliation outcome.
9. Return the provider-required response without exposing internal data.

If a callback is missing, query the provider using the appropriate transaction reference. A client redirect or screenshot is never proof of payment.

### 9.3 Late payment

If a payment succeeds after the original seat has been released or resold:
- Do not displace the passenger whose seat is already confirmed.
- Offer an alternative seat only if it is genuinely available and the passenger accepts.
- Otherwise follow the approved alternative-trip or refund path.
- Record the original transaction and all subsequent decisions for reconciliation.

### 9.4 Funds and settlement boundary

The authorized provider handles collection and settlement under the approved arrangement. Maralink records booking/payment status, commission calculations and settlement obligations. Do not design an internal wallet or custody flow unless a separately approved legal, commercial and architecture decision requires it.

## 10. Ticket, QR and boarding design

### 10.1 Ticket content

The ticket should present the approved booking reference, passenger and journey information, operator/service details, seat information, payment/booking status and QR credential.

The ticket must not expose unnecessary personal data. Final field-level content and retention should be confirmed in the ticket specification.

### 10.2 QR security

The QR payload should carry a minimal opaque or cryptographically verifiable reference, not a copy of the passenger's full personal record.

The detailed QR design must define:
- Credential format and version.
- Issuer and signature/verification method.
- Binding to booking, leg, trip and passenger/seat as required.
- Expiry and revocation behavior.
- Replay and duplicate-scan handling.
- Key management and rotation.
- Offline verification data and server reconciliation.

Do not invent signing algorithms, key storage or expiry values in feature code. Resolve them through a security ADR.

### 10.3 Offline manifest model

1. An authorized conductor downloads the assigned trip manifest before departure.
2. The server issues a signed/versioned manifest with an approved validity window.
3. The client stores only the minimum required verification data using protected local storage.
4. The conductor scans or manually verifies tickets against the downloaded data.
5. The client records local scan events with stable identifiers and local sequence information.
6. When connectivity returns, queued events are submitted for server validation and reconciliation.
7. The interface distinguishes local acceptance from server synchronization status.
8. Conflicts and duplicate scans are surfaced for review rather than silently overwritten.

Offline design must address device loss, local data protection, device handover, manifest revocation limits, clock manipulation and duplicate scans across disconnected devices. A disconnected device cannot know that another disconnected device has scanned the same ticket.

Post-manifest bookings require an approved signed authorization or controlled update procedure. The exact mechanism and maximum manifest validity remain open decisions.

## 11. Route and map design

The map experience is a journey visualization, not live vehicle tracking.

Display:
- Origin and destination.
- Ordered intermediate stops.
- Route line/geometry.
- The selected trip's route during booking.
- Relevant route information in booking details and ticket views where practical.

Store locations as managed records with coordinates and routes as structured ordered stops. Do not store a route only as a display string.

OpenStreetMap data and Leaflet rendering are the current direction. A road-routing/geometry service has not been selected. The design must tolerate unavailable map tiles or routing services without preventing core booking operations where the route data is already known.

## 12. Frontend information architecture

The following is a proposed navigation model. Exact labels, page hierarchy and permission-specific variations should be validated during UX design.

### 12.1 Passenger experience

Primary areas:
- Home / journey search.
- Search results.
- Journey and seat selection.
- Passenger details.
- Booking review and payment.
- Booking confirmation and ticket.
- My journeys / booking history.
- Journey details.
- Permitted cancellation or rescheduling request.
- Account and language preferences.

Core passenger flow:

```text
Search journey
     |
     v
Compare available trips
     |
     v
Select trip and seats
     |
     v
Enter passenger details
     |
     v
Review fare and policy
     |
     v
Create hold / initiate booking
     |
     v
Complete payment
     |
     v
Confirm booking and issue ticket
     |
     v
View ticket / receive notification
```

The interface must clearly show fare components and applicable policies before the passenger commits. A seat shown as available in search must be revalidated when selected and held.

### 12.2 Operator portal

Primary areas:
- Company overview.
- Company profile and documents.
- Booking offices and staff, where authorized.
- Fleet and seat layouts.
- Routes and route proposals.
- Schedules and trip operations.
- Fare proposals and approved fares.
- Bookings and passenger manifests.
- Conductor assignments.
- Disruption reporting.
- Commission/settlement visibility.
- Company reports.

Operator users must see only the data and actions permitted for their company and assigned responsibilities.

### 12.3 Maralink administration portal

Primary areas:
- Platform overview.
- Passenger and staff management.
- Company applications and verification.
- Company and office administration.
- Locations, routes and approval queues.
- Fleet/schedule oversight.
- Booking and payment oversight.
- Refund and disruption decisions.
- Commission and settlement records.
- Notifications and support operations.
- Audit logs and platform configuration.

High-impact actions must require appropriate authorization, clear confirmation and reason capture. Emergency actions must be separately permissioned and audited.

### 12.4 Boarding interface

Primary areas:
- Assigned trips.
- Trip and manifest details.
- QR scanner.
- Manual booking-reference lookup.
- Boarding status.
- Offline readiness and manifest validity.
- Pending local scans.
- Synchronization status and conflicts.

The interface must make the current connectivity and synchronization state visible. Do not hide offline warnings or imply that queued data has reached the server.

## 13. Visual and interaction design principles

### 13.1 Visual direction

The product should feel like a dependable transport service: clear, practical, professional and approachable.

Avoid:
- Decorative gradients used as a substitute for hierarchy.
- Excessive glassmorphism, glow effects or cyberpunk styling.
- Dense dashboards with unnecessary decoration.
- Inconsistent spacing, typography or icon styles.
- Color-only status communication.
- Unexplained abbreviations and technical language in passenger-facing screens.

The official Maralink logo supplied for the project is the branding source. Do not redraw or replace it with an invented mark. The final palette, type scale and brand tokens should be documented after the official assets and visual direction are reviewed.

### 13.2 Layout and responsive behavior

- Design mobile-first for passenger booking and boarding tasks.
- Support tablet and desktop layouts for operator and administrative workflows.
- Use consistent spacing and alignment rules.
- Keep primary actions visible at the point they are needed.
- Use progressive disclosure for advanced configuration.
- Avoid wide data tables on narrow screens; provide a deliberate responsive alternative.
- Preserve essential actions and status information across breakpoints.

### 13.3 Components and interaction states

Build reusable components for:
- Navigation and application shell.
- Buttons and action menus.
- Form controls and validation messages.
- Search filters and result cards.
- Seat maps and seat-state indicators.
- Status labels and timeline/history views.
- Tables and responsive data lists.
- Dialogs and confirmation flows.
- Toasts and inline alerts.
- Empty, loading, error and retry states.
- Ticket and QR presentation.
- Offline and synchronization indicators.

Every interactive control must have a real, defined action. Do not ship decorative or fake buttons.

### 13.4 Status communication

Never rely on color alone. Pair status color with text and, where useful, an icon.

Examples of distinct states:
- Available / unavailable.
- Held / hold expired.
- Payment pending / confirmed / failed / reconciliation required.
- Booking confirmed / cancelled / reschedule pending.
- Ticket valid / invalid / already boarded.
- Offline locally recorded / synchronization pending / server-confirmed / conflict.

### 13.5 Forms and validation

- Label every input.
- Explain required formats and constraints before or at the point of entry.
- Preserve user input when safe after validation errors.
- Show field-level errors and a useful form-level summary where appropriate.
- Prevent accidental duplicate submissions.
- Confirm destructive or high-impact actions.
- Do not reveal sensitive account existence before the required verification process.

## 14. Localization and currency

- English and Kiswahili are required at launch.
- Localize passenger, operator, boarding and transactional notification experiences.
- Keep translation strings outside business logic.
- Store canonical timestamps and amounts in stable machine-readable forms; localize presentation.
- Use KES for V1 monetary presentation.
- Do not hard-code currency symbols or date formatting throughout components.
- Preserve a path to additional languages and payment methods without implementing them in V1 unless approved.

Translations must be reviewed for meaning and operational clarity, especially payment, cancellation, refund, boarding and safety messages.

## 15. Security, privacy and audit design

Security and privacy are cross-cutting design requirements, not a final-phase add-on.

### 15.1 Access control

- Enforce role-based access on the server.
- Scope queries and mutations to the relevant passenger, company, office, trip or platform authority.
- Do not rely on frontend route guards as the authorization boundary.
- Apply least privilege to staff, conductors and administrative roles.
- Protect company licence documents and passenger information.
- Re-check authorization for sensitive actions at execution time.

### 15.2 Authentication and account privacy

- Never store plaintext passwords.
- Use secure authentication/session practices and protect credentials.
- Do not assign shared default passwords to automatically created passenger accounts.
- Require phone verification before disclosing whether an account exists or enabling the protected account flow, as specified in the approved requirements.
- Rate-limit authentication and verification endpoints.
- Do not log OTPs, passwords, tokens or other authentication secrets.

The exact session model, token storage strategy, OTP provider and account-recovery controls require a security ADR.

### 15.3 Privacy controls

Design for:
- Data minimization.
- Purpose limitation.
- Defined retention and deletion rules.
- Access controls and auditable access to sensitive records.
- Data-subject request handling.
- Documented controller and processor roles.
- Privacy impact assessment where required.
- Secure file and document handling.
- Redaction of personal and payment data from logs.

Do not interpret this design as legal advice or as confirmation that regulatory obligations have been discharged. Obtain appropriate Kenyan legal and privacy review before production activation.

### 15.4 Auditability

Record, at minimum, sensitive administrative, financial and operational actions with:
- Actor identity and role.
- Action and affected resource.
- Timestamp from the trusted server context.
- Relevant before/after state or a safe change summary.
- Reason where required.
- Correlation/reference identifiers.

Audit records must not become a place to copy secrets or unnecessary personal data.

## 16. API design conventions

### 16.1 General rules

- REST APIs use `/api/v1`.
- Validate request bodies, path parameters and query parameters.
- Authenticate and authorize every protected operation.
- Enforce organization and resource scope in the backend.
- Use consistent response and error structures.
- Use pagination and bounded filtering for collection endpoints.
- Use idempotency for operations that may be retried.
- Avoid returning internal stack traces or sensitive provider payloads.
- Document state transitions and side effects.

### 16.2 Logical API areas

The exact endpoint inventory belongs in a separate API specification. Logical areas include:

| Area | Responsibilities |
|---|---|
| `/auth` | Registration, login, verification, OAuth if approved, recovery and session lifecycle. |
| `/users` | User profiles and authorized user administration. |
| `/companies` | Company applications, verification and company profiles. |
| `/offices` | Booking offices and staff assignments. |
| `/fleet` | Vehicles, seat layouts and fleet availability. |
| `/locations` | Managed geographical locations. |
| `/routes` | Route proposals, stops, approval and publication. |
| `/schedules` | Schedule templates and trip instances. |
| `/fares` | Fare proposals, approvals and fare lookup. |
| `/search` | Passenger trip search and availability. |
| `/bookings` | Booking, journey legs, holds and booking history. |
| `/payments` | Payment initiation, provider events and reconciliation. |
| `/tickets` | Ticket retrieval and validation. |
| `/boarding` | Manifests, scan events and synchronization. |
| `/disruptions` | Breakdown, replacement, cancellation and recovery workflows. |
| `/commissions` | Commission policy and calculation records. |
| `/settlements` | Settlement obligations and reconciliation views. |
| `/reports` | Role-scoped operational and financial reports. |
| `/admin` | Platform configuration and administrative workflows. |

Do not create every route in advance as empty scaffolding. Implement endpoints with their owning vertical slice and contract tests.

## 17. Background processing and realtime updates

Use background processing where work must be retried or should not block a user request, such as:
- Hold expiry.
- Payment status reconciliation.
- Notification delivery and retry.
- Refund status reconciliation.
- Offline boarding event reconciliation.
- Scheduled reports where approved.

Jobs must be idempotent, observable and safe to retry. A job must not be the only protection for a critical invariant.

Realtime updates may be used for operationally useful state changes, such as seat availability or boarding updates. The exact transport (the SRS mentions Socket.IO) and event contracts require an ADR. REST/database state remains authoritative; clients must recover from missed events by refetching.

## 18. File and document storage

Use a controlled storage abstraction for company documents, licence evidence and generated tickets.

The detailed design must define:
- Allowed file types and size limits.
- Content validation and malware scanning approach where appropriate.
- Private access and time-limited retrieval.
- Encryption and backup expectations.
- Retention and deletion.
- File naming and metadata.
- Access audit for sensitive documents.

Do not place private documents in a publicly served static directory or expose storage credentials to the browser.

## 19. Error handling and resilience

- Use typed application errors and consistent API error responses.
- Distinguish validation, authorization, conflict, unavailable-provider and internal errors.
- Provide user-facing recovery guidance without leaking internal details.
- Treat provider timeouts as ambiguous until status is reconciled.
- Use bounded retries with idempotency for retryable operations.
- Do not retry non-idempotent financial actions without a safe deduplication key.
- Preserve a traceable record of failed or ambiguous payment and boarding operations.
- Core booking and payment state must remain consistent if notifications or map services are temporarily unavailable.

## 20. Performance, availability and recovery

The PRD records provisional targets for availability, latency, RPO and RTO. They are not final service commitments until validated and approved.

Design considerations:
- Index search and availability access patterns.
- Avoid N+1 query patterns in trip, seat and booking views.
- Keep critical booking transactions short.
- Avoid holding database locks while waiting for external provider responses.
- Cache only data whose staleness is acceptable and explicitly bounded.
- Measure search, booking, payment and boarding paths separately.
- Back up the database and verify restoration through drills.
- Define monitoring, alerting, incident response and rollback before launch.

## 21. Testing implications

Tests must validate business invariants, not only whether screens render.

### 21.1 Domain and unit tests
- Fare resolution and approval rules.
- Booking and payment state transitions.
- Segment-overlap logic.
- Hold expiry.
- Commission calculation.
- Cancellation and rescheduling eligibility.
- Permission evaluation.

### 21.2 Database and integration tests
- Concurrent seat allocation.
- Database-enforced non-overlap.
- Transaction rollback on failed booking/payment transitions.
- Idempotent callback processing.
- Missing and late callback reconciliation.
- Cross-company and cross-office authorization.
- Audit event creation.
- Offline synchronization conflict handling.

### 21.3 End-to-end tests
- Passenger one-way booking.
- Return booking with multiple legs.
- Cross-operator return journey.
- Payment success, failure, timeout and late success.
- Ticket retrieval and boarding verification.
- Operator route/fare proposal and Maralink approval.
- Breakdown, replacement and passenger choice.
- Cancellation, rescheduling and refund paths.
- English/Kiswahili user journeys.
- Responsive passenger and staff workflows.

### 21.4 Quality gate

A feature is not complete because its UI exists. Its domain rules, authorization, persistence, error states, audit effects and relevant tests must also be implemented and verified.

## 22. Observability

Use structured logs and metrics with correlation identifiers across request, booking, payment and provider events.

At minimum, plan to observe:
- API errors and latency.
- Search and booking conversion/failure.
- Hold creation, expiry and contention.
- Seat allocation conflicts.
- Payment initiation, callback delay, duplicate events and reconciliation backlog.
- Refund state and provider errors.
- Notification delivery and retries.
- Boarding scans, offline queue size and synchronization conflicts.
- Administrative and financial high-impact actions.

Logs must redact secrets, authentication tokens, payment credentials and unnecessary personal data.

## 23. Open design decisions

These decisions must be resolved in ADRs or approved specifications before the affected capability is finalized.

| ID | Decision | Current state |
|---|---|---|
| AD-01 | Authentication/session model and token storage | Security design required. |
| AD-02 | Phone OTP provider, rate limits and delivery fallback | Provider and policy not selected. |
| AD-03 | Exact role/permission matrix | Role boundaries known; detailed permission matrix required. |
| AD-04 | Monorepo tooling and workspace package manager | Technical direction known; repository decision pending. |
| AD-05 | Deployment topology and hosting provider | Not selected. |
| AD-06 | File storage provider and document scanning | Not selected. |
| AD-07 | Background job mechanism and retry/dead-letter strategy | Not selected. |
| AD-08 | Realtime transport and event contracts | Socket.IO is mentioned in the SRS; final decision pending. |
| AD-09 | PostgreSQL exclusion constraint implementation and extension management | Required invariant identified; migration design pending. |
| AD-10 | Seat-layout versioning and replacement-bus mapping | Detailed model required. |
| AD-11 | QR credential format, signature, key management and revocation | Security ADR required. |
| AD-12 | Offline manifest validity, device binding and handover | Owner policy and security design pending. |
| AD-13 | Daraja integration details, callback validation and refund capability | Provider documentation and sandbox validation required. |
| AD-14 | SMS/email providers and delivery guarantees | Provider selection pending. |
| AD-15 | Map tile and road-routing provider | Leaflet/OpenStreetMap direction; routing provider pending. |
| AD-16 | Numerical cancellation/rescheduling limits and replacement materiality | Owner business-policy decisions pending. |
| AD-17 | Commission rates, free-period rules and settlement cadence | Commercial values pending. |
| AD-18 | Final brand palette, typography and component tokens | Official logo is source asset; detailed design system pending. |
| AD-19 | Validated availability, latency, RPO/RTO and support targets | PRD targets are provisional. |

## 24. Recommended design artefacts to produce next

As implementation planning progresses, split detailed decisions into focused documents rather than expanding this file into every specification:

1. `architecture.md` or ADR set — deployment, module boundaries and infrastructure decisions.
2. `database.md` — conceptual/logical schema, relationships, constraints and migration strategy.
3. `api.md` — endpoint contracts, authorization, request/response schemas and error model.
4. `auth-and-security.md` — identity, session, OTP, permissions, secrets and threat controls.
5. `booking-and-inventory.md` — booking state machine, segment allocation, holds and concurrency.
6. `payments.md` — provider adapter, callback, reconciliation and refund workflows.
7. `boarding.md` — ticket QR, manifests, offline verification and synchronization.
8. `ui-ux.md` — approved visual tokens, detailed navigation, screen specifications and accessibility.

Create each artefact when its phase is approaching and its decisions can be grounded. Do not pre-emptively lock unresolved choices.

## 25. Change control

For every material design change:
1. Identify the affected requirement and user workflow.
2. Explain the reason and alternatives considered.
3. Assess security, privacy, data integrity, payment, operational and migration impact.
4. Identify affected modules, APIs, data structures and tests.
5. Record the decision in an ADR where it resolves a technical choice.
6. Obtain owner approval where the change affects product behavior, cost, provider choice, scope or risk.
7. Update this document and dependent specifications.

## 26. Change log

| Version | Date | Change |
|---|---|---|
| 1.0 | 27 Dec 2026 | Initial system and product design baseline derived from the SRS, PRD v1.1 and project instructions. |

---

**Design control:** This document is a proposed design baseline. It does not authorize repository changes, dependency installation, provider activation, production data access, commits, pushes or deployment. Resolve open decisions through the project approval process before implementation depends on them.
