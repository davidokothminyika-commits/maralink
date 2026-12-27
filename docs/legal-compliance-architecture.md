# Maralink — Legal & Compliance Architecture

**Baseline:** Maralink PRD v1.1 · 27 December 2026  
**Jurisdiction focus:** Kenya  
**Status:** Engineering control architecture; requires qualified legal and regulatory validation before production.

> This document translates the PRD's privacy, payment, transport, consumer, electronic-record, and audit requirements into system controls. It is not a legal opinion and does not determine Maralink's final legal classification. The applicable obligations depend on the actual business model, contracts, data flows, and operational conduct.

## 1. Purpose and compliance principles

Maralink is a multi-operator bus-ticketing and transport-management platform. Operators remain responsible for providing transport services; Maralink governs platform access, route/fare publication, operational oversight, and platform policies.

The system must implement:
- Privacy by design and data minimization.
- Purpose limitation and controlled access.
- Documented controller and processor roles.
- Appropriate privacy notices and consent records where required.
- Data-subject request handling.
- Retention and deletion rules.
- Security safeguards and breach-response readiness.
- Traceable financial and operational records.
- Authorized payment-provider collection and settlement.
- Evidence of operator, vehicle, and transport-document review.
- Consumer-transparent pricing, cancellation, rescheduling, refund, and disruption handling.

## 2. Legal and regulatory validation register

The PRD identifies the following areas for pre-production review:

| Area | Required validation |
|---|---|
| Data protection | Kenya Data Protection Act and relevant regulations; ODPC requirements |
| Transport | Applicable operator, vehicle, route, terminal, and transport-sector licensing obligations |
| Payments | Payment provider authorization, contracts, settlement model, and whether Maralink's activities create payment-service obligations |
| Consumer protection | Fare disclosure, cancellation, refund, rescheduling, and disruption obligations |
| Electronic transactions and records | Requirements applicable to electronic tickets, records, signatures, and transaction evidence |
| Contractual | Operator terms, passenger terms, provider agreements, and data-processing agreements |

Maintain a register with: requirement/source, applicability assessment, accountable owner, control, evidence, review date, status, and legal reviewer. The legal owner must confirm current laws, regulations, guidance, and regulator expectations; developers must not infer applicability from this document alone.

## 3. Roles and responsibility model

### 3.1 Platform and operator responsibilities
- Operators are responsible for providing the transport service they publish.
- Operators submit onboarding information and required business/transport documents.
- Operators propose routes and fares; Maralink approves them before publication.
- Operators remain responsible for providing replacement vehicles when their vehicle breaks down.
- Maralink makes the final decision on operator-requested trip cancellation.
- Authorized Maralink administrators may force-cancel for emergency, safety, or regulatory reasons, with a documented reason and audit trail.

### 3.2 Data protection roles
The PRD requires controller and processor roles to be documented. The actual role may differ by processing activity. Complete a data-flow and role assessment for:
- passenger account and booking data;
- operator staff and company records;
- payment and reconciliation information;
- support cases and communications;
- analytics, security, and audit logs;
- third-party OTP, SMS, payment, storage, and hosting services.

Do not assume Maralink is always controller or always processor. Record the role, lawful basis, purpose, data categories, recipients, retention, and contractual terms per processing activity.

## 4. Personal data inventory and minimization

Maintain a data inventory covering at least:

| Data domain | Examples in the product | Controls |
|---|---|---|
| Identity/contact | Name, phone, email, account identifiers | Collect only necessary fields; verify contact channel; restrict access |
| Traveller/booking | Traveller details, booking contact, journey legs | Separate account holder, booking contact, and actual traveller |
| Operator/staff | Company details, authorized representative, staff membership | Operator scope, role-based access, document review |
| Transport operations | Vehicle, registration, licensing, terminals, trip assignments | Restrict operational access; monitor document expiry |
| Payment | Amount, status, provider references, refund and settlement records | Minimize payment data; provider handles collection/settlement; finance-only access |
| Ticket/boarding | Ticket identifier, trip, stops, seat, scan event, device | Signed/opaque ticket references; scoped manifest access |
| Support/communications | Support cases, notification destination and delivery records | Purpose-limited access and retention |
| Security/audit | Authentication, permission, administrative and financial actions | Tamper-resistant access controls and defined retention |

Avoid collecting or storing full payment credentials unless separately assessed and explicitly required by an approved provider integration. The PRD does not authorize Maralink to hold customer funds.

## 5. Privacy notice, lawful basis and consent architecture

Before collecting personal data:
- Present an approved privacy notice appropriate to the processing context.
- Explain purposes, data categories, recipients/processors, retention approach, and available rights.
- Record consent where consent is the applicable basis; do not treat consent as the default lawful basis for every processing activity.
- Store notice/consent version, timestamp, subject, purpose, and withdrawal/status evidence where required.
- Keep marketing preferences separate from service-critical booking notifications.
- Use WhatsApp/email or other additional channels only where available and appropriately consented to, as required by the PRD.

A consent record must not be used to silently authorize unrelated processing.

## 6. Data-subject request workflow

Provide an authenticated workflow for receiving, verifying, tracking, and responding to requests, including access, correction, deletion/erasure where applicable, objection, and other rights confirmed by legal review.

Suggested lifecycle:
1. Receive request and create a case/reference.
2. Verify the requester's identity using an appropriate channel without disclosing data prematurely.
3. Identify relevant systems and processors.
4. Assess legal exceptions, retention obligations, and third-party rights.
5. Execute approved access/correction/deletion/restriction action.
6. Record actions, approvals, dates, and response.
7. Close the case and retain only the evidence required by policy.

Deletion must account for backups, logs, documents, and processors. Where records must be retained for legal, financial, dispute, or audit reasons, restrict access and document the basis rather than destructively deleting required evidence. Exact timelines must be confirmed by counsel and policy owners.

## 7. Retention and deletion architecture

The PRD does not prescribe numeric retention periods. Do not invent them.

Create a retention schedule for each category:
- account and profile data;
- OTP and authentication records;
- booking, ticket, and boarding records;
- payment, refund, commission, ledger, and settlement records;
- operator and vehicle compliance documents;
- support cases and notifications;
- security and audit logs;
- backups and exported reports.

Each schedule entry must define purpose, applicable legal/contractual basis, retention trigger, retention duration, deletion/anonymization method, legal-hold behavior, owner, and evidence of execution.

Implement lifecycle jobs and administrative controls only after the schedule is approved. Ensure financial ledger immutability and statutory record retention are reconciled with data-subject rights through documented legal review.

## 8. Security controls supporting compliance

Minimum controls required by the PRD:
- Least-privilege access and server-side authorization.
- Secure authentication and modern password hashing.
- OTP hashing where appropriate, expiry, replay prevention, and rate limiting.
- Secure session management and account recovery.
- Input validation and protection against common web vulnerabilities.
- Secure secret management; HTTPS in production.
- Audit logging of sensitive actions.
- Backup and recovery procedures.
- Restricted handling of passenger and financial information.
- Signed tickets or secure opaque ticket references.
- Signed and versioned offline manifests; verify signatures before trusting content.

Additional implementation safeguards:
- Encrypt data in transit and assess encryption at rest for databases, backups, and object storage.
- Separate production secrets and signing keys from application source and frontend bundles.
- Restrict production data access and log privileged access.
- Use secure development, dependency review, vulnerability testing, and incident response.
- Define key rotation, revocation, and recovery procedures for ticket/manifest signing keys.

These safeguards must be configured and tested in the selected infrastructure.

## 9. Payment and financial compliance boundary

Maralink uses an authorized payment provider for collection and settlement. The internal architecture must:
- Keep the provider behind a payment adapter.
- Store booking payment records, status, provider references, commissions, settlement obligations, reconciliation, and refund tracking.
- Verify provider callbacks using the provider's supported mechanism.
- Process callbacks idempotently.
- Query provider status when callbacks are absent or delayed.
- Maintain an append-only financial ledger with compensating entries.
- Reconcile internal records against provider records.
- Avoid representing a timeout or unknown state as a final failure.
- Never confirm a booking solely on frontend payment status.
- Never displace a confirmed passenger because a late payment succeeds.
- Offer alternative seat/trip only with passenger acceptance; otherwise follow the approved refund path.

**Critical legal gate:** Before production, obtain legal and operational review of the actual collection, settlement, commission, refund, and funds-flow model. Recording a commission or settlement obligation does not itself authorize Maralink to hold or distribute customer funds. Confirm provider authorization, contractual responsibilities, settlement timing, charge/refund responsibilities, dispute handling, and any regulatory licensing or approval required.

## 10. Transport operator and vehicle compliance

The platform must record and review relevant business and transport documentation, including:
- operator legal/registered business identity and authorized representative;
- required business and transport documents;
- operational locations and terminals;
- relevant vehicle and licensing details;
- vehicle inspection/licensing information and expiry.

Required controls:
- Operator cannot publish trips before approval.
- Route and fare proposals require Maralink approval.
- Expired or suspended documentation triggers configurable operational restrictions.
- Approval/rejection/suspension decisions record reviewer, reason, and timestamp.
- Emergency administrative trip cancellation requires authorized role, documented reason, and audit trail.

The exact documents, issuing authorities, validity rules, and restrictions must be confirmed by transport-sector legal/operational review.

## 11. Consumer transparency and passenger rights

The UI and backend must support transparent disclosure of:
- operator identity and journey details;
- boarding and alighting stops;
- fare components and total amount;
- applicable cancellation and rescheduling policies;
- fees and fare differences before confirmation;
- material disruption and replacement details;
- passenger choices, refund or alternative transport outcomes.

For operator cancellation, passengers must be offered a full refund or alternative transport, with any price difference disclosed and handled transparently. Material changes must not be imposed silently. Passenger acceptance/rejection and final resolution must be recorded.

Operators may configure cancellation and rescheduling rules only within Maralink-approved protections and limits. Exact cutoffs and fee ceilings remain unresolved configuration decisions and must not be invented by developers.

## 12. Electronic ticket, records and evidence

- Issue a digital ticket after confirmed booking.
- Use a signed payload or secure opaque reference; do not trust editable data embedded in a QR code.
- Verify authenticity, ticket status, trip association, required passenger/booking association, revocation/cancellation status, validity, and version.
- Retain ticket issuance and revocation evidence.
- Record boarding scan timestamp, staff identity, device identity where available, result, boarding status, and rejection reason.
- Offline events retain manifest version and synchronization evidence.
- Verify signed manifest before offline use.
- Use one authoritative offline scanner per trip or controlled handover.
- Do not claim global duplicate prevention across disconnected devices.
- Manual post-manifest additions require signed authorization or another verifiable approval mechanism.

Legal review must confirm applicable electronic transaction, record, signature, and evidentiary requirements.

## 13. Audit and accountability

Audit logs must record significant actions, including:
- authentication and access-sensitive events;
- operator, route, and fare approvals;
- pricing changes;
- booking and payment state changes;
- refunds and financial adjustments;
- seat reassignment and disruption resolution;
- trip cancellation;
- role and permission changes;
- offline manifest issuance and synchronization.

Audit records must be protected from unauthorized modification. Include actor, action, affected entity, timestamp, reason/context, and correlation/reference identifiers where appropriate. Avoid copying unnecessary sensitive payloads into logs. Financial corrections must use compensating entries.

## 14. Third-party processors and providers

Maintain a provider register for hosting, database, storage, OTP, SMS, payment, analytics, and other services. For each provider document:
- service and processing purpose;
- data categories and access;
- hosting/processing locations and cross-border transfers;
- security controls and certifications/evidence;
- contractual data-processing terms;
- subprocessors;
- incident notification terms;
- retention/deletion and return of data;
- service availability and exit/portability arrangements.

Do not enable an integration in production until provider due diligence and contract approval are complete.

## 15. DPIA and risk assessment

The PRD requires DPIAs where legally required. Conduct a documented screening and complete a DPIA when legal assessment determines it is required or when the nature, scope, context, or purposes of processing indicate elevated risk.

Assess, at minimum:
- large-scale or systematic passenger journey processing;
- identity verification and account recovery;
- location/route and travel history;
- financial and payment records;
- offline device storage and manifest exposure;
- staff/admin access and cross-operator separation;
- third-party processors and cross-border transfers;
- breach impact and mitigation.

Record risks, affected people, necessity/proportionality, safeguards, residual risk, approvals, and review triggers.

## 16. Incident and breach readiness

Establish an incident response procedure before production:
1. Detect and report suspected security/privacy incident.
2. Triage scope, data, systems, affected parties, and provider involvement.
3. Contain access or exfiltration and preserve evidence.
4. Assess legal notification obligations and applicable deadlines with counsel.
5. Notify regulators and affected individuals where legally required.
6. Remediate, recover, and validate controls.
7. Document decisions, evidence, lessons, and follow-up actions.

Do not hard-code legal notification deadlines in this document without current legal validation. Build the operational capability to meet the deadlines confirmed by counsel.

## 17. Production compliance gates

Production release must be blocked until the accountable owners have evidence for the following:

- [ ] Kenyan data protection applicability and controller/processor roles reviewed.
- [ ] Privacy notices and lawful-basis/consent model approved.
- [ ] Data inventory and retention schedule approved.
- [ ] Data-subject request workflow tested.
- [ ] DPIA screening completed; DPIA completed if required.
- [ ] Processor/provider due diligence and contracts completed.
- [ ] Cross-border data flows assessed and approved where applicable.
- [ ] Operator and vehicle licensing/document requirements validated.
- [ ] Payment-provider authorization and funds-flow model legally reviewed.
- [ ] Consumer terms, fare disclosure, cancellation, refund, and disruption policies approved.
- [ ] Electronic ticket and record requirements reviewed.
- [ ] Security controls, backups, incident response, and audit protection tested.
- [ ] Staff access, operator tenancy, and financial permissions tested.
- [ ] Production evidence and accountable owners recorded.

## 18. Open legal and compliance decisions

The PRD intentionally leaves these unresolved:
- final controller/processor role by processing activity;
- applicable retention periods and deletion exceptions;
- specific licensing and transport documentation requirements;
- payment-service regulatory classification and funds-flow permissions;
- provider authorization, settlement, refund, and dispute contracts;
- consumer policy limits, cancellation cutoffs, and fee ceilings;
- manifest validity duration;
- legal requirements for electronic records and signatures;
- DPIA necessity and cross-border transfer requirements.

Each decision must have an owner, legal/operational evidence, approval date, and implementation consequence. No developer or agent should invent the answer.

## 19. Related documents

Start at [`../AGENTS.md`](../AGENTS.md) for the authority order and document map.

- [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md) — approved requirements baseline.
- [`../roadmap.md`](../roadmap.md) — delivery phases and gates.
- [`../progress.md`](../progress.md) — verified project status and open decisions.
- [`architecture.md`](./architecture.md) — system boundaries and workflows.
- [`database.md`](./database.md) — data entities, financial history, and integrity constraints.
- [`design-system.md`](./design-system.md) — user-facing disclosure, status, and accessibility patterns.
- [`security.md`](./security.md) — agent-facing security rules, secrets, and prohibited actions.
- [`testing.md`](./testing.md) — test coverage and release gates.
- [`deployment.md`](./deployment.md) — environment configuration and production blockers.
- [`agent-skills.md`](./agent-skills.md) — installed design/animation skills and usage constraints.
