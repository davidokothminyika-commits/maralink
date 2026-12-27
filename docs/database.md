# Maralink — Database Architecture

**Baseline:** Maralink PRD v1.1 · 27 December 2026  
**Database:** PostgreSQL · **ORM:** Prisma

> This is a logical database design derived from the PRD's conceptual entity groups and invariants. It is not a final Prisma schema or migration set. Field-level choices, retention periods, and inventory-reserving statuses must be explicitly finalized during implementation.

## 1. Database design principles

1. PostgreSQL is the authoritative store for bookings, trips, seat inventory, payments, tickets, and audit evidence.
2. Enforce critical invariants in the database, not only in application code.
3. Use foreign keys, unique constraints, check constraints, transactions, and PostgreSQL range/exclusion constraints where appropriate.
4. Preserve immutable snapshots for confirmed commercial commitments.
5. Keep financial history append-only; corrections use compensating entries.
6. Scope operator-owned records to an operator and enforce tenant authorization in the backend.
7. Use UTC timestamps internally and format for the Kenyan market at the presentation boundary.
8. Store money using integer minor units or an appropriately precise decimal representation; never use floating-point arithmetic for monetary values.
9. Use explicit status enums/state transitions and record material changes.
10. Use Prisma for ordinary access and raw SQL migrations for PostgreSQL-specific constraints where Prisma cannot express them.

## 2. Domain relationship overview

```mermaid
erDiagram
    USER ||--o| PASSENGER_PROFILE : has
    USER ||--o{ USER_ROLE : assigned
    ROLE ||--o{ USER_ROLE : grants
    OPERATOR ||--o{ OPERATOR_STAFF : employs
    OPERATOR ||--o{ VEHICLE : owns
    OPERATOR ||--o{ ROUTE : proposes
    ROUTE ||--o{ ROUTE_STOP : contains
    STOP ||--o{ ROUTE_STOP : appears
    OPERATOR ||--o{ SCHEDULE_TEMPLATE : defines
    SCHEDULE_TEMPLATE ||--o{ TRIP : generates
    TRIP ||--o{ TRIP_STOP : contains
    TRIP ||--o{ SEAT_ALLOCATION : has
    BOOKING ||--|{ BOOKING_LEG : contains
    BOOKING_LEG ||--o{ SEAT_ALLOCATION : reserves
    BOOKING_LEG ||--o{ TICKET : issues
    BOOKING ||--o{ PAYMENT : paid_by
    PAYMENT ||--o{ REFUND : may_have
    PAYMENT ||--o{ FINANCIAL_LEDGER_ENTRY : records
    TRIP ||--o{ BOARDING_MANIFEST : manifests
    BOARDING_MANIFEST ||--o{ BOARDING_EVENT : records
    TRIP ||--o{ TRIP_DISRUPTION : experiences
```

The diagram is a high-level relationship guide. The detailed entities below define the required groups; exact cardinalities and optionality must be reflected in the Prisma schema and migrations.

## 3. Identity and access

### Core entities
- `User`: account identity and authentication state.
- `PassengerProfile`: passenger-specific profile data.
- `OperatorStaff`: staff membership / assignment to an operator.
- `Role`, `Permission`, `UserRole`: role-based access model.
- `OTPVerification`: phone verification and recovery challenges.
- `Session` or `RefreshToken`: revocable session credentials.

### Requirements
- Distinguish account holder, booking contact, and actual traveller.
- Phone number is a primary passenger identity and communication channel.
- Store OTPs securely, preferably hashed; include expiry, consumed/verified state, attempt limits, and replay protection.
- Avoid account enumeration in registration, login, and recovery responses.
- A booking contact may book for another traveller.
- Enforce operator scope on staff memberships and authorization.

## 4. Operator, documents and terminals

Entities:
- `Operator`
- `OperatorDocument`
- `OperatorApproval`
- `Terminal`
- `OperatorStaffAssignment`

Operator lifecycle should support Draft, Submitted, Under Review, Approved, Rejected, Suspended, and Deactivated. An unapproved operator cannot publish trips. Store document type, reference/storage metadata, review status, expiry, reviewer, and review timestamps as appropriate. Expired or suspended documentation must trigger configurable operational restrictions.

## 5. Fleet and seat layouts

Entities:
- `Vehicle`
- `VehicleDocument`
- `SeatLayout`
- `SeatLayoutVersion`
- `Seat`
- `VehicleAssignment` / `TripVehicleAssignment`

A seat layout must represent seat identifiers, positions, aisles/non-seat spaces, and unavailable seats. Version layouts. Every confirmed allocation must retain the layout version applicable at allocation time. A later vehicle layout edit must not silently invalidate historic or confirmed allocations.

## 6. Routes, stops, schedules and trips

Entities:
- `Stop`
- `Route`
- `RouteStop`
- `ScheduleTemplate`
- `Trip`
- `TripStop`
- `TripVehicleAssignment`

Rules:
- Route stops are ordered; sequence is unique within a route.
- Boarding sequence must be lower than alighting sequence.
- A passenger cannot board and alight at the same stop.
- A route edit must not silently alter existing trip stop sequences.
- Distinguish route definitions, schedule templates, actual trip instances, and trip-specific stop sequences.
- A booking references a concrete `Trip`, never only a schedule template.
- Trips are not publicly bookable until operator, route, vehicle, schedule, fare, and inventory requirements are valid and approved.

The initial launch locations listed by the PRD are Nairobi, Mombasa, Kakamega, Bungoma, Kisumu, Eldoret, Homa Bay, Kisii, Busia, Migori, Nyamira, Vihiga, and Siaya. Additional approved locations may be added administratively.

## 7. Pricing and commercial snapshots

Entities:
- `Fare`
- `FareRule`
- `FareApproval`
- `PricingPolicy`
- `CommissionRule`
- `FareSnapshot`

Support independently configured origin-destination fares, approved platform pricing rules, and explicitly configured fallback pricing. Never invent a fare. If no valid fare applies, block checkout.

Operators propose fares; Maralink approves them. Maralink cannot unilaterally change an operator's proposed price. Store approval and price-change history.

A confirmed booking leg must retain an immutable fare snapshot including:
- operator fare;
- platform charges, if applicable;
- discounts or adjustments;
- taxes or other approved charges;
- total payable;
- currency;
- applicable pricing policy/version.

Support fixed, percentage, and hybrid commission models. Record the actual model and rate applied against the relevant booking or financial transaction. KES is the launch currency; do not hard-code the data model so tightly that future currency support is impossible.

## 8. Booking, legs and inventory

Entities:
- `Booking`
- `BookingLeg`
- `BookingPassenger`
- `SeatAllocation`
- `SeatHold`
- `BookingLink`
- `CancellationRequest`
- `ReschedulingRequest`

### Booking model
A booking can contain multiple `BookingLeg` records. Each leg independently references:
- concrete trip;
- operator;
- boarding stop;
- alighting stop;
- fare snapshot;
- seat allocation.

Return journeys may be represented as separate bookings linked by `BookingLink`, including different operators. Rescheduling one leg must not automatically alter another leg.

### Segment-based allocation
When an operator enables segment-based sales, the same physical seat can be sold to passengers on non-overlapping route portions.

Represent journey ranges as half-open intervals:

```text
[boardingSequence, alightingSequence)
```

Two allocations overlap if their ranges intersect. Adjacent ranges such as `[1, 3)` and `[3, 5)` do not overlap.

**Mandatory invariant:** for the same trip and physical seat, active allocations must never overlap.

Recommended PostgreSQL enforcement:
- Store the segment as an `int4range` or equivalent range expression.
- Use `btree_gist` where needed.
- Add a GiST exclusion constraint combining equality on trip and physical seat with `&&` overlap on the range.
- Implement via Prisma-compatible raw SQL migration if required.
- Ensure the constraint applies to all inventory-reserving states, including active holds and confirmed allocations as defined by the final status policy.

Illustrative SQL pattern (adapt names and status semantics before migration):

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Example only: use a generated/stored range column or an expression
-- appropriate to the final schema.
ALTER TABLE seat_allocations
  ADD CONSTRAINT seat_allocations_no_active_overlap
  EXCLUDE USING gist (
    trip_id WITH =,
    physical_seat_id WITH =,
    journey_range WITH &&
  )
  WHERE (status IN ('HELD', 'CONFIRMED'));
```

Do not deploy the illustrative constraint until the actual schema, range representation, and reserving statuses are finalized and tested.

### Holds
- Default duration: 10 minutes.
- Expired holds must stop blocking inventory.
- Backend jobs release/expire abandoned holds.
- Revalidate inventory before booking confirmation.
- Concurrent hold creation and payment races must be tested.
- Expiry logic must not depend on a browser timer.

## 9. Payments and accounting

Entities:
- `Payment`
- `PaymentProviderEvent`
- `Refund`
- `ReconciliationRecord`
- `CommissionEntry`
- `FinancialLedgerEntry`
- `SettlementRecord`

Payment states include Initiated, Pending, Unknown, Succeeded, Failed, Reversed, Refund Pending, and Refunded. A timeout is not automatically failure. Missing callbacks require a provider status query.

Use a unique provider transaction reference (and event identifier where supplied) to deduplicate provider events. Persist callback evidence securely and process idempotently.

The financial ledger is append-only:
- no destructive edits to historical financial entries;
- corrections use compensating entries;
- refunds reference the original payment or financial obligation;
- reconciliation exceptions remain traceable to resolution;
- operator obligations, platform commission, refunds, reversals, and settlements are represented explicitly.

Maralink uses an authorized provider for collection and settlement and must not assume it may directly hold customer funds.

## 10. Tickets and boarding

Entities:
- `Ticket`
- `TicketSignature` or equivalent verification data
- `TicketRevocation`
- `BoardingManifest`
- `ManifestVersion`
- `BoardingEvent`
- `BoardingDevice`
- `OfflineAuthorization`

A ticket belongs to a valid booking leg. QR data must be signed or use a secure opaque reference; do not embed unrestricted trusted passenger or booking data. Validation checks authenticity, ticket status, trip, association, revocation/cancellation, validity, and version.

A manifest is tied to one trip and version, is signed, and contains enough information for offline validation. A device verifies the signature before trusting it. Each offline event retains manifest version and synchronization evidence.

A device prevents duplicate scans within its local authoritative manifest. Global duplicate prevention across disconnected devices is not guaranteed. Use one authoritative scanner per trip at a time or a controlled handover procedure. Post-manifest additions require signed authorization or another verifiable approval.

## 11. Disruptions and communications

Entities:
- `TripDisruption`
- `VehicleReplacement`
- `SeatReassignment`
- `PassengerDisruptionNotification`
- `DisruptionResolution`
- `Notification`
- `NotificationDelivery`
- `SupportCase`
- `AuditLog`
- `SystemConfiguration`

Preserve original trip, vehicle, seat allocation, reason, affected passengers, passenger decisions, replacement details, final resolution, and staff/admin actions. Capacity reduction prioritizes passengers by booking confirmation time. Never overwrite the original seat allocation; record reassignment history.

Notification delivery records should include type, recipient, channel, attempt, provider reference, status, timestamp, and failure reason. Failed SMS delivery must not change booking state.

## 12. Database-wide integrity requirements

| Invariant | Enforcement approach |
|---|---|
| Unique booking and ticket references | Unique constraints |
| Valid relationships | Foreign keys |
| Valid trip stop sequence | Unique/check constraints and service validation |
| Boarding precedes alighting | Check/service validation using trip-stop sequence |
| No overlapping active allocations | PostgreSQL exclusion constraint |
| Provider event idempotency | Unique provider identifiers and transaction logic |
| Immutable financial history | Append-only permissions/service design and compensating entries |
| Traceable booking legs | Foreign keys and booking-leg relationship |
| Versioned seat layouts/manifests | Explicit version entities and immutable references |
| Tenant isolation | Operator foreign keys plus server-side authorization |

## 13. Transactions and concurrency

Use database transactions for operations that must commit together, particularly:
- creating a booking and its legs;
- acquiring a seat hold;
- converting a hold to a confirmed allocation;
- applying a verified payment outcome;
- issuing tickets after confirmation;
- recording financial ledger entries and commission;
- cancellation/refund state changes where atomicity is required.

Use appropriate isolation/locking alongside the exclusion constraint. Treat constraint violations as expected concurrency outcomes and return a safe availability response. Never rely on a prior search result as a guarantee that inventory remains available.

## 14. Indexing guidance

Add indexes based on actual query plans and measured workloads. Likely candidates:
- phone number and normalized identity lookup;
- operator ID on tenant-owned records;
- trip origin/destination/date and publication state;
- trip stop sequence;
- booking reference and passenger ownership;
- booking leg trip ID;
- seat allocation trip/seat/range;
- payment provider transaction reference;
- payment and refund status;
- ticket identifier;
- manifest trip/version;
- boarding event trip/time/device;
- audit actor/entity/time;
- notification recipient/status/created time.

Unique constraints should be preferred over application-only uniqueness checks where the rule is truly unique.

## 15. Migration and data lifecycle

- Use version-controlled migrations.
- Review destructive migrations and preserve historical booking/financial/ticket evidence.
- Seed only non-production reference data and approved roles/permissions.
- Keep personal data only for a documented purpose and applicable retention requirement.
- Define deletion, anonymization, and legal-retention handling with the compliance owner before production.
- Back up and test restore procedures against the provisional RPO of 15 minutes and RTO of 4 hours.

## 16. Required database tests

Test foreign keys, uniqueness, stop order, fare snapshots, layout version retention, and append-only ledger behavior. Concurrency tests must include same trip/same seat, overlapping segments, adjacent non-overlapping segments, concurrent holds, hold expiry during checkout, and payment success during a competing booking attempt. Include duplicate provider events and late successful payments after seat resale.

## 17. Open schema decisions

The PRD explicitly leaves some implementation/configuration details open. Resolve and document before production:
- exact fields, data types, nullability, and retention for each entity;
- exact statuses that reserve inventory and how expired holds are excluded;
- fare fallback and pricing-policy configuration;
- commission rates;
- cancellation/rescheduling cutoffs and fee ceilings;
- manifest validity duration;
- materiality thresholds for replacement arrangements;
- provider identifiers, callback semantics, and settlement/reconciliation contract.

Do not invent these values in schema defaults.

## 18. Related documents

Start at [`../AGENTS.md`](../AGENTS.md) for the authority order and document map.

- [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md) — approved requirements baseline.
- [`../roadmap.md`](../roadmap.md) — delivery phases and gates.
- [`../progress.md`](../progress.md) — verified project status and open decisions.
- [`architecture.md`](./architecture.md) — system boundaries and workflows.
- [`design.md`](./design.md) — system and product design baseline.
- [`design-system.md`](./design-system.md) — visual, motion, and interaction system.
- [`legal-compliance-architecture.md`](./legal-compliance-architecture.md) — privacy, regulatory, and compliance controls.
- [`security.md`](./security.md) — agent-facing security rules and prohibited actions.
- [`testing.md`](./testing.md) — test coverage, concurrency tests, and release gates.
- [`deployment.md`](./deployment.md) — migrations, environments, and rollback controls.
- [`agent-skills.md`](./agent-skills.md) — installed design/animation skills and usage constraints.
