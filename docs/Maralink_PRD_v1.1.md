# MARALINK – SAFARI NYWEE

**Product Requirements Document (PRD)**

Version 1.1 · 27 December 2026 · Kenya

**Document status:** Owner-approved requirements baseline; ready for architecture and implementation planning.

**Document navigation:** This PRD is the authoritative requirements baseline. Derived engineering and agent documents link back to it and are governed by it: [`../AGENTS.md`](../AGENTS.md) (agent rules and document map), [`../roadmap.md`](../roadmap.md) (delivery phases), [`../progress.md`](../progress.md) (status and open decisions), [`architecture.md`](./architecture.md), [`design.md`](./design.md), [`design-system.md`](./design-system.md), [`animate.md`](./animate.md), [`database.md`](./database.md), [`legal-compliance-architecture.md`](./legal-compliance-architecture.md), [`security.md`](./security.md), [`agent-skills.md`](./agent-skills.md), [`testing.md`](./testing.md), and [`deployment.md`](./deployment.md).

**Purpose:** Define the product vision, scope, functional and non-functional requirements, business rules, workflows, security controls, architecture constraints, acceptance criteria and implementation expectations for Maralink.

# 1. Product Overview and Scope

## 1.1 Product vision

Maralink is a digital bus-ticketing and transport-management platform for the single Maralink bus company, serving passengers through a centralized booking, payment, ticketing and journey-management system.

The platform enables passengers to discover available trips, compare fares, reserve seats, pay using supported payment methods, receive digital tickets and manage their journeys.

Bus operators use Maralink to manage their companies, vehicles, routes, schedules, fares, seat inventory, bookings, boarding and operational disruptions.

Maralink administrators govern the platform, approve operators and routes, oversee transactions and commercial rules, monitor operations, resolve escalations and enforce platform policies.

## 1.2 Product objectives

1. Make intercity bus travel easier to discover and book.
2. Provide accurate, real-time trip and seat availability.
3. Support operators in managing transport services digitally.
4. Prevent duplicate or conflicting seat allocations.
5. Provide secure and traceable payment and refund workflows.
6. Support multi-leg and return journeys.
7. Improve passenger communication during operational disruptions.
8. Provide verifiable digital tickets and controlled boarding.
9. Establish a scalable platform that can accommodate routes and payment providers.
10. Support English and Kiswahili from launch.
## 1.3 Target users

- **Passengers:** Search, book, pay for and manage journeys.
- **Operator administrators:** Manage a bus company and its operational settings.
- **Operator booking staff:** Manage bookings and passenger records within their permissions.
- **Terminal and boarding staff:** Validate tickets and manage boarding.
- **Maralink administrators:** Govern operators, routes, fares, transactions and platform operations.
- **Maralink support staff:** Assist passengers and operators within assigned permissions.
- **Finance and reconciliation staff:** Review payments, commissions, refunds and settlement records.
## 1.4 V1 scope

V1 includes:

- Passenger-facing responsive web application.
- Installable passenger PWA experience.
- Operator management portal.
- Maralink administration portal.
- Installable PWA boarding interface.
- Single-company configuration: Maralink is the only bus company; other companies remain as hidden historical data.
- Fleet and vehicle management.
- Route and stop management.
- Trip and schedule management.
- Fare management and approval.
- Seat inventory and segment-based sales.
- Single-leg, multi-leg and return bookings.
- M-Pesa payment integration through an authorized payment provider.
- Booking confirmation and ticket issuance.
- QR-based ticket validation.
- Offline boarding with signed manifests.
- Cancellation, rescheduling and refund workflows.
- Trip disruption and replacement vehicle workflows.
- SMS and in-app notifications.
- English and Kiswahili localization.
- Reporting, audit and operational administration.
## 1.5 Excluded from V1

- Native Android and iOS applications.
- Unapproved payment methods.
- Maralink directly holding customer funds.
- Uncontrolled operator self-publication of routes and fares.
- Unrestricted manual seat reassignment.
- Guaranteed global duplicate prevention across disconnected offline devices.
- Automated cross-operator replacement without passenger consent.
- Advanced loyalty, rewards and promotional programmes unless separately approved.
- International transport and foreign-currency settlement.
# 2. Product Principles and Architecture

## 2.1 Product principles

1. **Passenger trust:** Booking, payment, ticket and refund information must be accurate and traceable.
2. **Operator accountability:** Operators remain responsible for providing the transport service they publish.
3. **Platform governance:** Maralink controls platform approval, publication and policy enforcement.
4. **Financial traceability:** Every financial transaction must be auditable.
5. **Fail-safe inventory:** A seat must never be confirmed for overlapping journey segments for two passengers.
6. **Explicit passenger consent:** Material changes to a passenger's journey must not be imposed silently.
7. **Security by design:** Authentication, authorization, data protection and auditability must be built into the system.
8. **Operational resilience:** The system must support controlled recovery from payment, network and transport disruptions.
9. **Localization:** English and Kiswahili must be supported throughout the launch experience.
10. **Extensibility:** Payment providers, routes and future application clients must be accommodated without redesigning core business logic.
## 2.2 Recommended technology architecture

| Layer | Technology |
| --- | --- |
| Passenger and operator interfaces | React, Vite, TypeScript |
| Styling | Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| API | REST, versioned under `/api/v1` |
| Validation | Zod |
| Ticket generation | Server-side PDF generation |
| Ticket verification | QR code with signed ticket payload |
| Maps | OpenStreetMap with Leaflet |
| Payment integration | Daraja through a payment-provider adapter |
| Offline boarding | PWA, IndexedDB, service workers and Web Crypto |

These are the approved architectural directions for planning. Specific hosting, infrastructure and provider choices remain subject to implementation and operational validation.

## 2.3 Application boundaries

The platform consists of four principal application experiences:

1. Passenger application.
2. Operator portal.
3. Maralink administration portal.
4. Boarding PWA.
All applications must use the same authoritative backend and business rules. Client-side validation must never replace server-side authorization, inventory or financial validation.

# 3. Applications and Functional Modules

## 3.1 Passenger application

The passenger application must provide:

- Registration and sign-in.
- Phone-number verification.
- Trip search.
- Route and stop selection.
- Departure and arrival information.
- Fare display.
- Seat selection.
- Passenger information.
- Multi-leg and return journey booking.
- Payment initiation.
- Booking confirmation.
- Digital ticket access.
- Booking history.
- Cancellation and rescheduling requests.
- Refund status.
- Disruption notifications.
- Language selection.
- Customer support access.
## 3.2 Operator portal

The operator portal must provide:

- Operator registration and onboarding.
- Company profile management.
- Terminal management.
- Fleet and vehicle management.
- Seat layout configuration.
- Route proposals.
- Schedule and trip management.
- Fare proposals.
- Booking visibility.
- Passenger manifests.
- Boarding status.
- Disruption reporting.
- Replacement vehicle management.
- Cancellation and rescheduling requests.
- Operational reporting.
- Staff and permission management.
## 3.3 Maralink administration portal

The administration portal must provide:

- Operator approval and suspension.
- Route approval.
- Fare approval.
- Pricing policy management.
- Commission configuration.
- Platform-wide configuration.
- Trip and booking oversight.
- Disruption escalation.
- Cancellation approval.
- Refund oversight.
- Payment reconciliation.
- User and role administration.
- Audit log access.
- Support tools.
- Operational and financial reporting.
## 3.4 Boarding application

The boarding PWA must provide:

- Staff authentication.
- Assigned trip selection.
- Manifest download.
- Manifest signature verification.
- QR ticket scanning.
- Online and offline ticket validation.
- Boarding status recording.
- Duplicate-scan detection within the local authoritative manifest.
- Controlled offline passenger additions.
- Synchronization when connectivity returns.
- Audit records for boarding actions.
# 4. Roles, Permissions and Governance

## 4.1 Roles

| Role | Primary responsibility |
| --- | --- |
| Passenger | Own bookings and journeys |
| Administrator | Staff and settings administration |
| Operations | Buses, routes, trips, fares |
| Finance | Payments, reconciliation, refunds |
| Boarding | Ticket validation and boarding operations |
| Maralink administrator | Platform governance |

One person may hold several roles.

## 4.2 Authorization requirements

- All protected backend operations must enforce authorization.
- Permissions must be checked server-side.
- Users must only access their own company data (the single Maralink company in the single-company configuration).
- Company-scoped permissions and staff assignments must be enforced for all staff roles, even in the single-company configuration.
- Passenger users must only access their own account and authorized booking information.
- Maralink administrative privileges must be separated by responsibility.
- Financial actions must be restricted to authorized roles.
- Sensitive administrative actions must create audit records.
- Administrative actions must not be authorized solely because a user can access a particular frontend page.
## 4.3 Governance rules

- The Maralink company (the only company) proposes routes; Maralink approves routes before publication.
- The Maralink company proposes fares; Maralink approves fares.
- Maralink cannot change the Maralink company's proposed price without company approval.
- The Maralink company configures segment sales within Maralink's approved policy.
- The Maralink company requests trip cancellations; Maralink makes the final decision.
- Authorized Maralink administrators may force-cancel a trip for emergency, safety or regulatory reasons, with a documented reason and audit trail.
# 5. Authentication, Accounts and Passenger Identity

## 5.1 Phone-number verification

Phone numbers are a primary passenger identity and communication channel.

The system must:

- Support phone-number registration.
- Send a one-time verification code.
- Require successful verification before account activation or association.
- Enforce OTP expiry.
- Prevent OTP replay.
- Rate-limit OTP requests and verification attempts.
- Store OTPs securely, preferably as hashes.
- Avoid exposing whether a phone number already has an account.
- Prevent unauthorized access through phone-number guessing.
## 5.2 Passenger identity model

The system must distinguish:

- Account holder.
- Booking contact.
- Actual traveller or passenger.
A person may book a ticket for another traveller. Booking ownership must not be confused with traveller identity.

## 5.3 Guest booking

Guest booking may be supported, but the contact number used for booking must be verified before the booking can be finalized.

## 5.4 Account recovery

Account recovery must verify ownership of the registered contact channel. The system must not reveal account details before verification.

# 6. Operator Onboarding and Terminals

## 6.1 Operator registration

Under the single-company configuration, operator onboarding is not applicable: the Maralink company already exists as the only company. Operator registration requirements are retained for reference only.

## 6.2 Company status

The platform must support company statuses such as:

- Draft.
- Submitted.
- Under review.
- Approved.
- Rejected.
- Suspended.
- Deactivated.

## 6.3 Terminals

Operators must manage their terminals and boarding locations.

Terminal records should include:

- Name.
- Location.
- Address or descriptive location.
- Contact information.
- Associated operator.
- Active status.
## 6.4 Licensing and compliance

The system must allow relevant vehicle and operator documentation to be recorded, reviewed and monitored for expiry.

Expired or suspended documentation must trigger configurable operational restrictions.

# 7. Fleet, Routes, Stops and Trips

## 7.1 Fleet management

Operators must be able to:

- Register vehicles.
- Edit vehicle details.
- Assign vehicle identifiers and registration numbers.
- Configure vehicle capacity.
- Define seat layouts.
- Mark vehicles inactive.
- Record licensing and inspection information.
- Assign vehicles to trips.
## 7.2 Seat layout management

Seat layouts must support:

- Different vehicle configurations.
- Seat identifiers.
- Seat positions.
- Aisles and non-seat spaces.
- Disabled or unavailable seats.
- Versioning.
A confirmed booking must retain the seat-layout version applicable when the seat was allocated.

Changing a vehicle's layout must not silently invalidate existing confirmed allocations.

## 7.3 Routes and stops

Operators propose routes and associated stops. Maralink approves them before publication.

The initial supported locations are:

1. Nairobi
2. Mombasa
3. Kakamega
4. Bungoma
5. Kisumu
6. Eldoret
7. Homa Bay
8. Kisii
9. Busia
10. Migori
11. Nyamira
12. Vihiga
13. Siaya
Additional locations may be added through administration. Intermediate stops may exist outside this initial list where approved.

## 7.4 Route stop sequence

A route must have an ordered list of stops.

Each stop must have a sequence number. The system must validate that:

- Stop sequence is unique within the route.
- Boarding occurs before alighting.
- A passenger cannot board and alight at the same stop.
- Route changes do not silently alter existing trip records.
## 7.5 Schedules and trips

The system must distinguish:

- Schedule templates.
- Actual trip instances.
- Route definitions.
- Trip-specific stop sequences.
- Vehicle assignments.
A schedule template generates or supports the creation of actual trip instances. A booking must reference a concrete trip, not merely a schedule template.

## 7.6 Trip publication

Trips must not become publicly bookable until required operator, route, vehicle, schedule, fare and inventory information is approved and valid.

# 8. Pricing, Fare Governance and Commission

## 8.1 Fare configuration

The platform must support a combination of:

- Independently configured origin-destination fares.
- Platform pricing rules.
- Explicitly configured fallback pricing where approved.
The fare engine must not invent a fare when no valid fare applies.

If a valid fare cannot be determined, checkout must be blocked.

## 8.2 Fare approval

- Operators propose fares.
- Maralink reviews and approves fares.
- Unapproved fares must not be published.
- Maralink cannot unilaterally alter an operator's proposed price.
- Any price change requiring operator approval must be recorded and traceable.
## 8.3 Fare snapshots

A confirmed booking must retain an immutable fare snapshot containing the relevant pricing components, including:

- Operator fare.
- Platform charges, if applicable.
- Applicable discounts or adjustments.
- Taxes or other approved charges.
- Total amount payable.
- Currency.
- Applicable pricing policy/version.
Later changes to a fare configuration must not alter an existing confirmed booking.

## 8.4 Commission

The platform must support:

- Fixed commission.
- Percentage commission.
- Combined or hybrid commission.
The commission model and applicable rate must be recorded against the relevant booking or financial transaction.

Exact commission rates remain configuration decisions.

## 8.5 Currency

Kenyan Shillings (KES) is the launch currency.

The architecture must not hard-code assumptions that prevent future currency support.

# 9. Search, Booking, Multi-Leg Journeys and Seat Inventory

## 9.1 Search

Passengers must be able to search by:

- Origin.
- Destination.
- Travel date.
- Passenger count.
- Journey type.
Search results must display relevant information such as:

- Operator.
- Departure location and time.
- Arrival location and estimated time.
- Journey duration where available.
- Fare.
- Available seats.
- Intermediate stops where relevant.
## 9.2 Booking model

A booking may contain multiple journey legs.

The system must support:

1. A single booking containing multiple legs.
2. Separate bookings linked together as a return journey.
3. All legs belong to the single Maralink company.
4. Independent rescheduling of one leg without automatically changing the other.
Each BookingLeg must independently reference its trip, operator, boarding stop, alighting stop, fare snapshot and seat allocation.

## 9.3 Segment-based seat sales

Each operator configures whether segment-based seat sales are allowed.

Where enabled, the same physical seat may be allocated to passengers on non-overlapping portions of the route.

Journey ranges must use half-open intervals:

[boardingSequence, alightingSequence)

Two allocations overlap if their journey ranges intersect.

For example:

- Passenger A: Nairobi to Nakuru.
- Passenger B: Nakuru to Eldoret.
These journeys are adjacent and do not overlap. The same physical seat may be sold to both passengers if segment sales are enabled and all other conditions are satisfied.

## 9.4 Inventory invariant

For the same trip and physical seat, two confirmed or active allocations must never overlap.

The database must enforce this invariant, not merely the frontend.

Recommended PostgreSQL implementation:

- Use a range representation for stop sequences.
- Use a GiST exclusion constraint.
- Use btree_gist where required to combine trip and seat equality with range overlap checks.
- Implement the constraint through a Prisma-compatible raw SQL migration where necessary.
## 9.5 Seat holds

The system must support temporary seat holds during checkout.

The default hold duration is **10 minutes**.

Requirements:

- A hold must expire automatically.
- An expired hold must not block future bookings.
- The system must validate inventory again before confirming payment.
- Concurrent booking attempts must not produce overlapping confirmed allocations.
- The system must release abandoned holds.
- Hold expiry must be handled reliably by backend logic.
## 9.6 Booking states

The booking lifecycle should support states such as:

- Draft.
- Pending payment.
- Confirmed.
- Cancelled.
- Expired.
- Disrupted.
- Completed.
State transitions must be validated by the backend.

## 9.7 Booking confirmation

A booking must not be confirmed solely because the frontend reports payment success.

Confirmation requires authoritative payment verification and successful inventory validation.

# 10. Payments, Reconciliation and Refunds

## 10.1 Payment model

Maralink uses an authorized payment provider to collect and settle payments.

Maralink manages:

- Booking payment records.
- Payment status.
- Provider references.
- Commission records.
- Settlement obligations.
- Reconciliation.
- Refund tracking.
Maralink must not assume it can directly hold customer funds.

## 10.2 M-Pesa integration

V1 must support M-Pesa through the authorized provider integration, using an adapter boundary so the internal booking and payment systems are not tightly coupled to a single provider.

The integration must support:

- Payment initiation.
- Payment callback processing.
- Provider transaction references.
- Payment status updates.
- Transaction reconciliation.
- Refund initiation where supported.
- Provider status queries where necessary.
## 10.3 Payment states

Payment records should distinguish states including:

- Initiated.
- Pending.
- Unknown.
- Succeeded.
- Failed.
- Reversed.
- Refund pending.
- Refunded.
A timeout must not automatically be treated as a failed payment.

## 10.4 Callback idempotency

Payment callbacks must be idempotent.

Repeated delivery of the same provider callback must not:

- Create duplicate payments.
- Confirm duplicate bookings.
- Issue duplicate tickets.
- Record duplicate commission entries.
- Initiate duplicate refunds.
Provider transaction identifiers must be used to detect duplicate events.

## 10.5 Missing callbacks

Where a payment callback is absent or delayed, the system must support a provider transaction status query before making a final payment decision.

## 10.6 Late payment

If a payment succeeds after the original seat has been resold:

- The system must not displace the already-confirmed passenger.
- It must check whether the original seat is still available.
- It may offer an alternative seat only with passenger acceptance.
- It may offer another trip.
- It may refund the payment.
No alternative seat or trip may be imposed without consent.

## 10.7 Financial ledger

The platform must maintain an append-only financial ledger.

Financial corrections must be represented through compensating entries, not destructive editing of historical records.

The ledger must support traceability across:

- Passenger payments.
- Provider transaction references.
- Booking values.
- Operator obligations.
- Maralink commission.
- Refunds.
- Reversals.
- Settlement records.
## 10.8 Reconciliation

The system must support comparison of internal transaction records against payment-provider records.

Exceptions must be visible to authorized finance personnel and traceable through resolution.

# 11. Disruptions, Cancellations and Rescheduling

## 11.1 Disruption types

The system must support:

- Vehicle breakdown.
- Vehicle replacement.
- Trip delay.
- Trip cancellation.
- Capacity reduction.
- Route or stop changes.
- Other operator-reported operational disruptions.
## 11.2 Replacement vehicle

If a vehicle breaks down before departure, the original operator is responsible for providing a replacement bus.

The operator must record the replacement vehicle and its seat layout.

If the original operator cannot provide an acceptable replacement, Maralink may coordinate or escalate alternative transport arrangements.

## 11.3 Capacity reduction

If a replacement bus has fewer seats than the original bus, affected passengers must be prioritized by booking confirmation time.

Passengers with earlier booking confirmation times receive priority over later confirmations.

The system must retain the original seat allocation and record any reassignment.

## 11.4 Passenger rejection

Passengers may reject a replacement arrangement under defined conditions.

Material differences must be communicated clearly. The system must provide the applicable alternative or refund path.

Exact materiality thresholds remain a configuration decision.

## 11.5 Disruption records

The system should maintain explicit records for:

- Trip disruption.
- Vehicle replacement.
- Seat reassignment.
- Passenger disruption notification.
- Disruption resolution.
Disruption records must preserve:

- Original trip and vehicle details.
- Original seat allocation.
- Replacement details.
- Reason for disruption.
- Affected passengers.
- Passenger decisions.
- Final resolution.
- Staff and administrator actions.
## 11.6 Trip cancellation

The operator requests cancellation. Maralink makes the final decision.

An authorized Maralink administrator may force-cancel a trip for emergency, safety or regulatory reasons.

Every cancellation must record:

- Reason.
- Requesting party.
- Approving party.
- Timestamp.
- Affected bookings.
- Passenger notifications.
- Refund or alternative transport outcomes.
## 11.7 Cancellation refunds

When an operator cancels a trip, passengers must be offered:

1. A full refund; or
2. Alternative transport.
Any price difference must be disclosed and handled transparently.

## 11.8 Passenger cancellation

Operators may configure cancellation cutoffs and fees within Maralink-approved minimum protections and maximum limits.

The applicable cancellation policy must be snapshotted against the confirmed booking.

## 11.9 Rescheduling

Operators may configure rescheduling rules within Maralink-approved limits.

A passenger must be able to reschedule one leg of a multi-leg or return journey independently.

The system must calculate and disclose any applicable fare difference or rescheduling fee before confirmation.

Exact cutoff times and fee ceilings remain unresolved configuration decisions.

# 12. Ticketing, Transfers and Boarding

## 12.1 Ticket issuance

A confirmed booking must generate a digital ticket.

The ticket should contain:

- Booking reference.
- Ticket identifier.
- Passenger or traveller details.
- Operator.
- Trip details.
- Boarding and alighting stops.
- Departure information.
- Seat identifier.
- QR code.
- Ticket status.
## 12.2 QR security

QR codes must not contain unrestricted, trusted passenger or booking data that can be manipulated to forge a ticket.

The system must use a verifiable signed payload or secure opaque ticket reference.

Ticket validation must verify:

- Authenticity.
- Ticket status.
- Trip association.
- Passenger or booking association where required.
- Revocation or cancellation status.
- Validity and version.
## 12.3 Ticket lifecycle

The system must support ticket states such as:

- Issued.
- Valid.
- Used.
- Cancelled.
- Revoked.
- Expired.
A ticket must not be accepted after its booking has been validly cancelled or revoked.

## 12.4 Boarding

Boarding staff must authenticate and access only authorized trips.

The system must record:

- Ticket scan.
- Scan timestamp.
- Staff identity.
- Device identity where available.
- Validation result.
- Boarding status.
- Rejected scan reason.
## 12.5 Offline boarding

The boarding PWA must support controlled offline operation.

The recommended implementation includes:

- Service workers.
- IndexedDB.
- Web Crypto.
- Signed and versioned manifests.
- Signed ticket data or verifiable ticket references.
- Controlled manifest synchronization.
The device must verify the manifest signature before trusting its contents.

## 12.6 Offline manifest

A manifest must be tied to a specific trip and version.

It must include enough information for offline ticket validation and boarding.

Manifest validity duration remains a configuration decision.

## 12.7 Duplicate scans

A device must prevent duplicate boarding scans within its local authoritative manifest.

Global duplicate prevention across disconnected devices cannot be guaranteed without connectivity or a coordination mechanism.

Therefore:

- Each trip must have one authoritative offline scanner at a time, or
- An explicit controlled handover procedure must be used.
The system must not claim that two disconnected devices can guarantee global duplicate prevention.

## 12.8 Post-manifest bookings

Bookings made after a manifest has been issued require controlled handling.

Offline additions must not be treated as confirmed merely because a staff member enters a passenger manually.

The system must require signed authorization or another verifiable approval mechanism.

## 12.9 Synchronization

When connectivity returns, offline boarding events must synchronize with the backend.

The system must detect conflicts, duplicates and invalid records and retain audit evidence.

# 13. Notifications and Customer Support

## 13.1 Required channels

Minimum launch channels:

- SMS.
- In-app notifications.
Additional channels:

- WhatsApp.
- Email.
Additional channels must be used only where available and appropriately consented to.

## 13.2 Notification events

Notifications must be generated for relevant events, including:

- OTP.
- Booking confirmation.
- Payment status.
- Ticket issuance.
- Trip reminders.
- Departure changes.
- Delays.
- Vehicle replacement.
- Seat reassignment.
- Trip cancellation.
- Refund updates.
- Rescheduling confirmation.
## 13.3 Notification reliability

Notifications must be traceable.

The platform should record:

- Notification type.
- Recipient.
- Channel.
- Delivery attempt.
- Provider reference where available.
- Delivery status.
- Timestamp.
- Failure reason.
A failed SMS must not silently change a booking's business state.

## 13.4 Localization

Passenger-facing notifications must support English and Kiswahili.

# 14. Reporting and Administration

## 14.1 Operator reports

Operators should be able to view:

- Trips.
- Bookings.
- Passenger manifests.
- Seat occupancy.
- Revenue summaries.
- Cancellations.
- Rescheduling.
- Disruptions.
- Boarding progress.
## 14.2 Maralink reports

Maralink administrators should be able to view:

- Operator activity.
- Published routes and trips.
- Booking volumes.
- Payment status.
- Refund status.
- Commission.
- Settlement obligations.
- Disruption activity.
- Cancellation rates.
- Platform activity.
## 14.3 Financial reports

Financial reporting must distinguish:

- Gross booking value.
- Successful passenger payments.
- Refunds.
- Reversals.
- Operator settlement obligations.
- Maralink commission.
- Provider charges where applicable.
- Outstanding reconciliation items.
## 14.4 Audit logs

Audit logs must record significant actions, including:

- Authentication and access-sensitive events.
- Operator approval.
- Route approval.
- Fare approval.
- Pricing changes.
- Booking state changes.
- Payment state changes.
- Refunds.
- Seat reassignment.
- Trip cancellation.
- Role and permission changes.
- Offline manifest issuance and synchronization.
Audit records must be protected from unauthorized modification.

# 15. Data Model Requirements

The database design must reflect the business rules rather than relying on frontend conventions.

The following are conceptual entity groups, not a final Prisma schema.

## 15.1 Identity and access

- User.
- PassengerProfile.
- OperatorStaff.
- Role.
- Permission.
- UserRole.
- OTPVerification.
- Session or RefreshToken.
## 15.2 Operator management

- Operator.
- OperatorDocument.
- OperatorApproval.
- Terminal.
- OperatorStaffAssignment.
## 15.3 Fleet

- Vehicle.
- VehicleDocument.
- SeatLayout.
- SeatLayoutVersion.
- Seat.
- VehicleAssignment.
## 15.4 Routes and trips

- Route.
- RouteStop.
- Stop.
- ScheduleTemplate.
- Trip.
- TripStop.
- TripVehicleAssignment.
## 15.5 Pricing

- Fare.
- FareRule.
- FareApproval.
- PricingPolicy.
- CommissionRule.
- FareSnapshot.
## 15.6 Booking

- Booking.
- BookingLeg.
- BookingPassenger.
- SeatAllocation.
- SeatHold.
- BookingLink.
- CancellationRequest.
- ReschedulingRequest.
## 15.7 Payments and accounting

- Payment.
- PaymentProviderEvent.
- Refund.
- ReconciliationRecord.
- CommissionEntry.
- FinancialLedgerEntry.
- SettlementRecord.
## 15.8 Ticketing and boarding

- Ticket.
- TicketSignature or equivalent verification data.
- TicketRevocation.
- BoardingManifest.
- ManifestVersion.
- BoardingEvent.
- BoardingDevice.
- OfflineAuthorization.
## 15.9 Disruptions

- TripDisruption.
- VehicleReplacement.
- SeatReassignment.
- PassengerDisruptionNotification.
- DisruptionResolution.
## 15.10 Communications and administration

- Notification.
- NotificationDelivery.
- SupportCase.
- AuditLog.
- SystemConfiguration.
## 15.11 Database invariants

The schema must enforce:

- Unique booking and ticket references.
- Valid foreign-key relationships.
- Valid trip stop sequences.
- Valid boarding and alighting order.
- No overlapping active seat allocations for the same trip and physical seat.
- Idempotent provider transaction processing.
- Immutable financial history.
- Traceable booking-leg relationships.
- Versioned vehicle seat layouts and boarding manifests.
# 16. API Requirements

## 16.1 API conventions

The backend must expose a versioned REST API under:

/api/v1

Requirements:

- Consistent request and response structures.
- Server-side validation.
- Authentication and authorization middleware.
- Standardized error handling.
- Pagination for list endpoints.
- Filtering and sorting where appropriate.
- Idempotency support for sensitive operations.
- Rate limiting for sensitive public endpoints.
- Structured logging.
- API documentation.
## 16.2 API domain groups

| Domain | Example responsibilities |
| --- | --- |
| Authentication | Registration, OTP, login, recovery |
| Passengers | Profile and account management |
| Operators | Onboarding, company and staff management |
| Fleet | Vehicles and seat layouts |
| Routes | Routes, stops and approval |
| Trips | Schedules, trip instances and publication |
| Fares | Fare proposals and approvals |
| Search | Trip discovery and availability |
| Bookings | Holds, bookings and booking legs |
| Payments | Initiation, callbacks and reconciliation |
| Refunds | Refund requests and status |
| Tickets | Ticket issuance and verification |
| Boarding | Manifest issuance and boarding events |
| Disruptions | Replacement, cancellation and resolution |
| Notifications | Notification preferences and delivery |
| Administration | Platform governance and reporting |

## 16.3 Payment webhook security

Payment callbacks must be authenticated or verified using the provider's supported mechanism.

The system must:

- Validate provider identity.
- Validate transaction references.
- Reject malformed or inconsistent events.
- Process callbacks idempotently.
- Record callback payload evidence securely.
- Avoid trusting client-submitted payment status.
## 16.4 Error handling

API errors must provide stable machine-readable codes and safe human-readable messages.

Internal implementation details and sensitive information must not leak through error responses.

# 17. UI/UX, Accessibility and Localization

## 17.1 Design principles

The user experience must prioritize:

- Clear information hierarchy.
- Predictable navigation.
- Fast booking.
- Readable fare and journey information.
- Clear status communication.
- Accessible controls.
- Consistent forms and validation.
- Mobile-first passenger experience.
## 17.2 Passenger journey

The booking process should be straightforward:

1. Select origin and destination.
2. Select travel date.
3. Review available trips.
4. Select trip.
5. Select boarding and alighting stops.
6. Select seat.
7. Enter passenger details.
8. Review price and policy.
9. Initiate payment.
10. Confirm booking.
11. Receive ticket.
## 17.3 Accessibility

The interfaces should support:

- Keyboard navigation.
- Visible focus states.
- Accessible form labels.
- Screen-reader-friendly semantics.
- Adequate contrast.
- Clear validation messages.
- Touch-friendly controls.
- Responsive layouts.
## 17.4 Localization

English and Kiswahili are mandatory at launch across:

- Passenger application.
- Operator portal.
- Boarding interface.
- Notifications.
- Relevant transactional messages.
The system must avoid hard-coded user-facing strings that prevent localization.

Currency must display as KES for launch.

Date, time and phone-number formatting must be consistent and appropriate for the Kenyan market.

# 18. Security, Privacy and Compliance

## 18.1 Security principles

The platform must implement:

- Least-privilege access.
- Server-side authorization.
- Secure authentication.
- Password hashing using an appropriate modern algorithm.
- OTP protection.
- Rate limiting.
- Secure session management.
- Input validation.
- Protection against common web vulnerabilities.
- Secure secret management.
- HTTPS in production.
- Audit logging.
- Backup and recovery procedures.
## 18.2 Data protection

Maralink must implement privacy-by-design and data minimization.

The system must support:

- Purpose limitation.
- Data retention rules.
- Deletion rules.
- Access controls.
- Data-subject request handling.
- Documented controller and processor roles.
- Privacy notices.
- Consent records where required.
- DPIAs where legally required.
- Secure handling of passenger and financial information.
## 18.3 Data retention

Retention periods must be defined according to the purpose of the data and applicable legal obligations.

The system must not retain personal data indefinitely without a documented purpose or lawful basis.

## 18.4 Financial and payment compliance

Maralink's payment architecture must use an authorized payment provider for collection and settlement.

Before production, the legal and operational model must be reviewed to establish whether Maralink's actual activities create any payment-service or other regulatory obligations.

The platform must not assume that recording commission or settlement obligations authorizes it to hold or distribute customer funds.

## 18.5 Kenyan regulatory review

Before production, the business must validate applicable requirements, including:

- Data Protection Act and relevant regulations.
- Office of the Data Protection Commissioner requirements.
- Applicable transport-sector licensing and regulatory obligations.
- Payment provider authorization and contractual requirements.
- Consumer protection and refund obligations.
- Applicable electronic transaction and records requirements.
The company must obtain appropriate legal review of its controller/processor role and payment settlement model.

# 19. Non-Functional Requirements

The following are provisional engineering targets. They must be validated against expected traffic, infrastructure and provider capabilities.

## 19.1 Availability

**99.5% monthly availability**

The platform should target 99.5% monthly service availability, excluding explicitly agreed maintenance windows.

## 19.2 Performance

| Operation | Provisional target |
| --- | --- |
| Trip search | p95 ≤ 2.5 seconds |
| Common read operations | p95 ≤ 1 second |
| Booking and seat-hold operations | p95 ≤ 2 seconds |
| Payment provider response | Excluded from internal API target |

Targets must be measured under a defined load profile.

## 19.3 Scalability

The architecture must support increasing numbers of:

- Operators.
- Vehicles.
- Routes.
- Trips.
- Passengers.
- Concurrent searches.
- Concurrent booking attempts.
- Payment callbacks.
- Boarding events.
## 19.4 Reliability

The system must:

- Avoid duplicate booking confirmation.
- Avoid overlapping seat allocation.
- Process payment callbacks idempotently.
- Recover from transient provider failures.
- Preserve financial history.
- Detect and recover from failed background jobs.
- Maintain reliable booking and ticket state transitions.
## 19.5 Recovery objectives

Provisional recovery targets:

| Metric | Target |
| --- | --- |
| Recovery Point Objective (RPO) | 15 minutes |
| Recovery Time Objective (RTO) | 4 hours |

These must be validated against the selected hosting, database and backup architecture.

## 6. Observability

The system must provide:

- Structured application logs.
- Error monitoring.
- Performance metrics.
- Background job monitoring.
- Payment integration monitoring.
- Audit trails.
- Alerts for critical operational failures.
# 20. Background Jobs and Automation

The system must support reliable background processing for:

- Seat-hold expiration.
- OTP expiration.
- Trip reminders.
- Payment status reconciliation.
- Missing payment callback queries.
- Refund status reconciliation.
- Notification delivery and retries.
- Manifest synchronization.
- Document expiry checks.
- Scheduled trip generation where applicable.
- Operational reports.
Background jobs must be safe to retry.

Sensitive financial and booking jobs must be idempotent.

Failed jobs must be visible and recoverable by authorized staff.

# 21. Testing and Quality Requirements

Testing must begin throughout development, not be deferred until the final phase.

## 21.1 Unit tests

Unit tests must cover:

- Fare calculation.
- Fare precedence.
- Booking state transitions.
- Seat range overlap.
- Cancellation policy calculations.
- Rescheduling calculations.
- Commission calculations.
- Payment state transitions.
- Ticket verification.
- Authorization policies.
## 21.2 Integration tests

Integration tests must cover:

- Database constraints.
- Booking and seat allocation.
- Payment provider adapters.
- Payment callback idempotency.
- Refund workflows.
- Route and trip publication.
- Notification delivery adapters.
- Manifest generation and verification.
## 21.3 Concurrency tests

The system must verify that simultaneous booking attempts cannot allocate overlapping seat segments.

Tests must include:

- Same trip and same seat.
- Overlapping journey segments.
- Adjacent non-overlapping segments.
- Concurrent hold creation.
- Hold expiry during checkout.
- Payment success during a competing booking attempt.
## 21.4 Payment tests

Tests must include:

- Successful payment.
- Failed payment.
- Delayed callback.
- Missing callback.
- Duplicate callback.
- Invalid callback.
- Payment reversal.
- Late successful payment after seat resale.
- Refund initiation and completion.
- Provider status query.
## 21.5 Disruption tests

Tests must include:

- Replacement vehicle with sufficient capacity.
- Replacement vehicle with reduced capacity.
- Booking-time priority.
- Passenger rejection.
- Trip cancellation.
- Full refund.
- Alternative transport.
- Independent rescheduling of a return leg.
## 21.6 Offline boarding tests

Tests must include:

- Valid signed manifest.
- Invalid manifest signature.
- Expired manifest.
- Valid ticket offline.
- Invalid ticket offline.
- Duplicate scan on one device.
- Controlled scanner handover.
- Offline event synchronization.
- Conflicting synchronization.
- Unauthorized manual passenger addition.
## 21.7 Security tests

Tests must cover:

- Unauthorized access.
- Cross-operator data access.
- Passenger account enumeration.
- OTP replay.
- Rate limiting.
- Privilege escalation.
- Invalid payment callbacks.
- Ticket forgery.
- Unauthorized administrative actions.
## 21.8 End-to-end tests

End-to-end testing must cover the critical passenger, operator, administrator, payment and boarding journeys.

Production readiness must not be inferred solely from passing unit tests.

# 22. Development Roadmap and Dependencies

Implementation should proceed in controlled phases, with dependencies respected.

## Phase 1 — Foundation

- Project setup.
- Environment configuration.
- Database foundation.
- Authentication.
- Authorization.
- Audit logging.
- Shared API conventions.
- Localization foundation.
**Exit criteria:** Identity, permissions, data access boundaries and core infrastructure verified.

## Phase 2 — Operator and transport management

- Operator onboarding.
- Operator approval.
- Terminals.
- Fleet.
- Seat layouts and versions.
- Routes and stops.
- Schedule templates.
- Trip instances.
- Route and fare approval.
**Exit criteria:** Approved operators can configure valid transport services without publishing unapproved routes or fares.

## Phase 3 — Search and booking engine

- Trip search.
- Fare calculation.
- Seat inventory.
- Segment-based seat allocation.
- Seat holds.
- Booking and booking legs.
- Return journeys.
- Concurrent allocation protection.
**Exit criteria:** Booking and inventory invariants verified, including database-level overlap prevention.

## Phase 4 — Payments and ticketing

- M-Pesa provider adapter.
- Payment initiation.
- Callback verification.
- Idempotent payment processing.
- Transaction status queries.
- Reconciliation.
- Refund workflows.
- Ticket issuance.
- QR verification.
**Exit criteria:** End-to-end payment and ticket lifecycle verified, including late payment and duplicate callbacks.

## Phase 5 — Operator operations and disruptions

- Passenger manifests.
- Boarding management.
- Trip disruption reporting.
- Replacement vehicles.
- Seat reassignment.
- Trip cancellation.
- Rescheduling.
- Passenger notifications.
**Exit criteria:** Operational disruption workflows verified and auditable.

## Phase 6 — Offline boarding and localization

- Boarding PWA.
- Signed manifests.
- Offline validation.
- Controlled scanner handover.
- Synchronization.
- English and Kiswahili.
- Notification localization.
**Exit criteria:** Offline behavior verified against the supported device and browser matrix.

## Phase 7 — Administration, reporting and hardening

- Administration dashboards.
- Financial reporting.
- Reconciliation tools.
- Support workflows.
- Security testing.
- Performance testing.
- Backup and recovery testing.
- Production monitoring.
**Exit criteria:** Operational, compliance, security and production-readiness gates pass.

# 23. Environment and Configuration

The application must support separate environments:

- Development.
- Testing.
- Staging.
- Production.
Configuration must be managed outside source code.

Sensitive configuration includes:

- Database credentials.
- Authentication secrets.
- OTP provider credentials.
- M-Pesa or payment provider credentials.
- Webhook verification secrets.
- Notification provider credentials.
- Signing keys.
- Storage credentials.
Production secrets must not be committed to Git or exposed in frontend bundles.

Environment-specific configuration must be validated at startup.

# 24. Definition of Done

A feature is not complete merely because its interface exists.

A feature is complete when:

1. Requirements are implemented.
2. Business rules are enforced server-side.
3. Authorization is implemented.
4. Database constraints and relationships are correct.
5. Validation and error handling are implemented.
6. Relevant automated tests pass.
7. Security implications are addressed.
8. Audit requirements are implemented.
9. Localization is addressed where user-facing.
10. Documentation is updated.
11. The feature has been verified in the appropriate environment.
12. No known critical defect remains open.
Financial, booking, inventory and ticketing features require additional integration and concurrency verification.

# 25. Final Product Acceptance Criteria

| ID | Acceptance criterion |
| --- | --- |
| AC-01 | A passenger can register and verify phone-number ownership before account activation. |
| AC-02 | An operator cannot publish a route before Maralink approval. |
| AC-03 | An operator cannot publish an unapproved fare. |
| AC-04 | Maralink cannot change an operator's price without operator approval. |
| AC-05 | A passenger can search for approved trips using origin, destination and date. |
| AC-06 | A passenger can book a seat for an approved trip. |
| AC-07 | The system prevents overlapping confirmed seat allocations for the same physical seat and trip. |
| AC-08 | Segment sales work only when enabled by the operator. |
| AC-09 | A booking can contain multiple journey legs. |
| AC-10 | Return journeys have all legs on the single Maralink company, and one leg can be rescheduled independently. |
| AC-11 | Payment callbacks are idempotent and cannot produce duplicate booking confirmation. |
| AC-12 | A late successful payment cannot displace an already-confirmed passenger. |
| AC-13 | A passenger can receive an alternative seat or trip only after accepting it. |
| AC-14 | An operator cancellation provides the passenger with a full refund or alternative transport choice. |
| AC-15 | A replacement vehicle with reduced capacity applies booking-confirmation-time priority. |
| AC-16 | Tickets are digitally verifiable and invalidated when appropriately cancelled or revoked. |
| AC-17 | Boarding staff can validate tickets using the supported online and offline workflows. |
| AC-18 | Offline boarding uses signed, versioned manifests and controlled scanner authority. |
| AC-19 | Passenger-facing applications and transactional notifications support English and Kiswahili. |
| AC-20 | Sensitive operations, financial events and administrative decisions are auditable. |

# 26. Open Configuration Decisions and Release Blockers

The product requirements and major business rules have been approved. The following details still require explicit configuration, legal validation, provider confirmation or operational readiness work.

| Area | Outstanding decision or evidence |
| --- | --- |
| Cancellation | Exact passenger cancellation cutoff values |
| Rescheduling | Exact rescheduling cutoff values |
| Fees | Operator fee ceilings and Maralink minimum protections |
| Replacement vehicle | Exact thresholds defining a material replacement change |
| Offline boarding | Maximum manifest validity period |
| Offline boarding | Supported device and browser matrix |
| Offline boarding | Scanner handover and recovery procedure |
| Support | Support hours and response SLAs |
| Commission | Fixed, percentage or hybrid rates and applicable values |
| Payment | Provider contract and production credentials |
| Settlement | Provider settlement cadence and reconciliation arrangements |
| Legal | Legal review of Maralink's payment and settlement model |
| Privacy | Controller/processor roles and applicable compliance documentation |
| Compliance | Relevant operator, vehicle and transport documentation requirements |
| Notifications | Production SMS, WhatsApp and email provider selection |
| Maps | Production map and geocoding service selection |
| Operations | Production monitoring, incident response and disaster recovery readiness |

These are not reasons to redesign the approved product model. They are outstanding values, contracts, policies or evidence required to move from implementation planning to production readiness.

No developer or agent should invent these values.

# 27. Mandatory Instructions to the Development Agent

## 27.1 General implementation rules

1. Treat this PRD as the product requirements baseline.
2. Preserve approved business rules.
3. Do not silently simplify or remove requirements.
4. Do not invent business policies, fees, cutoffs or provider behavior.
5. Do not treat frontend checks as sufficient enforcement.
6. Enforce critical invariants in the backend and database.
7. Use explicit state transitions.
8. Make financial operations auditable.
9. Use idempotency for sensitive operations.
10. Keep provider integrations behind adapters.
11. Keep environment secrets outside source code.
12. Document implementation decisions that affect the product model.
## 27.2 Database and inventory rules

- Implement the Booking and BookingLeg relationship.
- Support linked return bookings.
- Preserve independent leg rescheduling.
- Implement segment-aware seat allocation.
- Enforce no-overlap allocation at database level.
- Preserve seat-layout versions.
- Preserve fare and policy snapshots.
- Maintain an append-only financial ledger.
## 27.3 Payment rules

- Never trust frontend payment status.
- Never confirm a booking solely on an unverified callback.
- Handle duplicate callbacks idempotently.
- Query payment status when callbacks are missing.
- Never displace a confirmed passenger because of late payment.
- Never automatically assign an alternative seat or trip without passenger acceptance.
- Keep provider transaction references for reconciliation.
## 27.4 Disruption rules

- The original operator remains responsible for providing a replacement vehicle.
- Capacity reduction must use booking confirmation time for prioritization.
- Preserve original seat allocation and reassignment history.
- Do not silently impose material journey changes.
- Operator-requested cancellation requires Maralink's final decision.
- Emergency administrative cancellation must be authorized, justified and audited.
## 27.5 Offline boarding rules

- Do not claim global duplicate prevention across disconnected devices.
- Use signed and versioned manifests.
- Verify signatures before trusting offline data.
- Enforce one authoritative offline scanner per trip or a controlled handover.
- Do not treat unauthorized manual passenger additions as confirmed bookings.
- Synchronize and audit offline events when connectivity returns.
## 27.6 Delivery and verification rules

- Implement in dependency order.
- Write tests alongside implementation.
- Verify concurrency-sensitive behavior.
- Verify payment failure and retry scenarios.
- Verify disruption and refund workflows.
- Verify offline behavior on the supported device matrix.
- Maintain traceability between requirements, implementation and tests.
- Report incomplete requirements honestly.
- Do not declare production readiness while a mandatory acceptance criterion or release blocker remains unresolved.
# Appendix A — Requirements Catalogue

The requirements catalogue should be used to create implementation issues, tests and acceptance evidence. The following identifiers establish the principal requirement groups.

| Requirement group | Identifier range | Coverage |
| --- | --- | --- |
| Identity and authentication | MAR-ID | Registration, OTP, account recovery and identity |
| Operator management | MAR-OP | Onboarding, approval, staff and terminals |
| Fleet and vehicles | MAR-FLT | Vehicle records, seat layouts and versions |
| Routes and trips | MAR-TRP | Stops, routes, schedules and trip publication |
| Pricing | MAR-PRC | Fare proposals, approval, snapshots and commission |
| Search and booking | MAR-BKG | Search, holds, bookings and booking legs |
| Inventory | MAR-INV | Segment sales and allocation invariants |
| Payments | MAR-PAY | Payment initiation, callbacks and reconciliation |
| Refunds | MAR-REF | Refund eligibility and processing |
| Disruptions | MAR-DIS | Replacements, reassignment and cancellation |
| Ticketing | MAR-TKT | Ticket generation, signatures and revocation |
| Boarding | MAR-BRD | Online/offline validation and synchronization |
| Notifications | MAR-NOT | SMS, in-app, WhatsApp and email |
| Administration | MAR-ADM | Governance and platform configuration |
| Security and privacy | MAR-SEC | Access controls, privacy and audit |
| Non-functional | MAR-NFR | Performance, availability and recovery |
| Localization | MAR-L10N | English and Kiswahili support |

Every implementation issue should identify:

- Requirement identifier.
- Description.
- Business rules.
- Dependencies.
- Acceptance criteria.
- Tests.
- Evidence.
- Status.
# Appendix B — State Models and Invariants

## B.1 Booking lifecycle

DRAFT
  |
  v
PENDING_PAYMENT
  |             \
  |              \ payment fails / expires
  v               v
CONFIRMED       EXPIRED
  |
  +----> CANCELLED
  |
  +----> DISRUPTED
  |
  +----> COMPLETED

The backend must reject invalid state transitions. A cancelled or expired booking must not be restored by an unverified client request.

## B.2 Payment lifecycle

INITIATED
    |
    v
 PENDING
    |
    +------> SUCCEEDED
    |
    +------> FAILED
    |
    +------> UNKNOWN
                |
                v
        PROVIDER STATUS QUERY
                |
        +-------+-------+
        |               |
        v               v
    SUCCEEDED         FAILED

SUCCEEDED
    |
    +------> REVERSAL
    |
    +------> REFUND_PENDING
                  |
                  v
               REFUNDED

UNKNOWN must not be treated as FAILED without authoritative resolution.

## B.3 Seat allocation invariant

For a given trip and physical seat:

\[

\forall A,B,\quad A \ne B \implies \neg\operatorname{overlap}(A.range,B.range)

\]

This applies to active allocations. The exact statuses that reserve inventory must be defined consistently across holds, confirmed bookings and cancellations.

## B.4 Financial invariants

- A provider transaction must not be applied more than once.
- A confirmed booking must have authoritative payment evidence or an explicitly authorized alternative settlement path.
- Financial history must be append-only.
- Refunds must reference the original payment or financial obligation.
- Reconciliation differences must be traceable.
## B.5 Ticket invariants

- A ticket must belong to a valid booking leg.
- A ticket must be verifiable.
- A revoked or cancelled ticket must not be accepted for boarding.
- A boarding event must be associated with a trip and authorized scanner.
- Offline events must retain their manifest version and synchronization evidence.
# Appendix C — Acceptance Test Matrix

| Test area | Required scenario | Expected result |
| --- | --- | --- |
| Authentication | Invalid OTP | Account is not verified |
| Authentication | Replayed OTP | Rejected |
| Authentication | Excessive OTP attempts | Rate-limited |
| Operator governance | Unapproved operator publishes trip | Rejected |
| Route governance | Unapproved route publication | Rejected |
| Fare governance | Unapproved fare publication | Rejected |
| Pricing | No applicable fare | Checkout blocked |
| Booking | Valid seat selection | Hold created |
| Inventory | Overlapping segment allocation | Rejected |
| Inventory | Adjacent segment allocation | Allowed where segment sales enabled |
| Inventory | Segment sales disabled | Seat cannot be reused for a different segment |
| Concurrency | Two users book overlapping segments | At most one succeeds |
| Booking | Return journey with all legs on the Maralink company | Supported |
| Booking | Reschedule one return leg | Other leg remains unchanged |
| Payments | Duplicate provider callback | One payment effect only |
| Payments | Missing callback | Provider status query supported |
| Payments | Late payment after resale | Existing confirmed passenger preserved |
| Payments | Alternative seat offered | Requires passenger acceptance |
| Refunds | Operator cancels trip | Full refund or alternative transport offered |
| Disruptions | Replacement vehicle has fewer seats | Booking-confirmation-time priority applied |
| Disruptions | Passenger rejects eligible replacement | Defined resolution path available |
| Ticketing | Valid signed ticket | Accepted |
| Ticketing | Forged or altered ticket | Rejected |
| Ticketing | Cancelled ticket | Rejected |
| Boarding | Duplicate scan on authoritative device | Rejected or flagged |
| Offline | Valid signed manifest | Accepted for offline validation |
| Offline | Invalid manifest signature | Rejected |
| Offline | Two disconnected scanners | No unsupported global uniqueness guarantee |
| Offline | Manual addition without authorization | Rejected |
| Localization | English selected | English UI and messages |
| Localization | Kiswahili selected | Kiswahili UI and messages |
| Authorization | Operator accesses another operator's data | Rejected |
| Audit | Financial or administrative action | Audit record created |
| Recovery | Database backup restoration | Recovery objectives tested |

# Product baseline summary

Maralink V1 is a bus-ticketing platform governed by Maralink, operated as a single bus company (Maralink), with company-managed transport services and passenger-controlled booking decisions.

The central product rules are:

- The Maralink company (the only company) proposes routes and fares; Maralink approves them.
- The Maralink company decides whether to enable segment-based seat sales.
- Seat inventory is protected by database-level overlap prevention.
- A booking can contain multiple legs, and linked return bookings have all legs on the Maralink company.
- Authorized payment providers handle payment collection and settlement.
- Late payments never displace an already-confirmed passenger.
- The Maralink company provides replacement vehicles; passengers retain defined choices when service changes.
- Maralink makes final decisions on trip cancellation requests.
- Tickets are digitally verifiable, with controlled offline boarding.
- English, Kiswahili and KES are supported at launch.
- Financial records, operational changes and administrative decisions must be auditable.
**The PRD is the approved product baseline.** The next engineering step is to derive the detailed technical architecture, database schema and implementation issues from these requirements without changing the approved product behavior.
