# Maralink — Deployment

> Follow [`../AGENTS.md`](../AGENTS.md) §1.1 for document authority. Requirements come from [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md); test gates are in [`testing.md`](./testing.md). Hosting and providers are **not yet chosen**.

## 1. What gets deployed

| Component | Technology |
|---|---|
| Passenger, operator, admin, and boarding interfaces | React, Vite, TypeScript, Tailwind (static assets; passenger and boarding installable as PWAs) |
| API | Node.js, Express, TypeScript under `/api/v1` |
| Database | PostgreSQL with Prisma |
| Background worker | Holds and OTP expiry, payment and refund reconciliation, notifications, reminders, document expiry, reports |

## 2. Environments

| Environment | Purpose | Payments |
|---|---|---|
| Development | Local work | Daraja sandbox or fake adapter |
| Testing | CI | Fake adapter |
| Staging | Release rehearsal, no real passenger data | Sandbox |
| Production | Live service | Production credentials |

## 3. Configuration

Keep configuration outside source code and validate it at startup. Suggested names:

```
DATABASE_URL
AUTH_SECRET
OTP_PROVIDER_KEY
MPESA_CONSUMER_KEY
MPESA_CONSUMER_SECRET
MPESA_PASSKEY
WEBHOOK_VERIFICATION_SECRET
SMS_PROVIDER_KEY
MANIFEST_SIGNING_KEY
TICKET_SIGNING_KEY
STORAGE_CREDENTIALS
```

Never commit secrets or put them in frontend bundles. Anything prefixed `VITE_` is public.

## 4. Release pipeline

1. Install from the lockfile, lint, and type-check.
2. Run unit, integration, and concurrency tests.
3. Build the frontends and API once; promote the same API build between environments. Frontends must read environment settings at runtime for this to apply to them too.
4. Deploy to staging, apply migrations, run end-to-end tests.
5. Get manual approval.
6. Back up the production database.
7. Run `prisma migrate deploy`, then deploy API, worker, and frontends.
8. Run smoke checks: health, search, seat hold, payment callback reachability, ticket verification.

## 5. Database migrations

- The `btree_gist` extension and the seat-overlap exclusion constraint need a raw SQL migration. Check that the database host allows the extension, and that the constraint exists after deployment.
- Use expand-then-contract changes so the previous API version still works.
- Never edit or delete financial ledger history. Correct it with compensating entries.

## 6. Rollback

Redeploy the previous API and frontend builds. Prefer a forward fix for the database; restoring a backup can lose payments and bookings, so reconcile with the provider afterwards.

## 7. PWA updates

Do not force a service worker update during an active boarding session. Keep unsynchronized boarding events through upgrades, and support manifest versions still in use.

## 8. Operations

- HTTPS everywhere, including payment callbacks.
- Targets (provisional): 99.5% monthly availability, RPO 15 minutes, RTO 4 hours.
- Structured logs, error and performance monitoring, job monitoring, payment alerts, and audit trails.
- Failed jobs are visible and safe to retry.

## 9. Production blockers

- [ ] Hosting, database, and backup design chosen
- [ ] Payment provider contract, production credentials, settlement and reconciliation arrangements
- [ ] SMS provider and map service chosen
- [ ] Legal, data protection, and transport compliance review
- [ ] Cancellation, rescheduling, fee, and commission values approved
- [ ] Manifest validity, scanner handover, and device matrix decided
- [ ] Support SLAs, incident response, and disaster recovery ready
- [ ] All release gates in [`testing.md`](./testing.md) passed

## 10. Related documents

Start at [`../AGENTS.md`](../AGENTS.md) §1.1 for the authority order and document map.

- [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md) — approved requirements baseline.
- [`../roadmap.md`](../roadmap.md) — delivery phases and gates.
- [`../progress.md`](../progress.md) — verified project status and open decisions.
- [`architecture.md`](./architecture.md) — system boundaries and background processing.
- [`database.md`](./database.md) — migrations, constraints, and integrity rules.
- [`security.md`](./security.md) — secrets handling and prohibited agent actions.
- [`testing.md`](./testing.md) — test coverage and release gates.
- [`legal-compliance-architecture.md`](./legal-compliance-architecture.md) — privacy, regulatory, and compliance controls.
- [`agent-skills.md`](./agent-skills.md) — installed design/animation skills and usage constraints.
