# Try Phase 3 — Maralink (local only)

This guide is for local development only. The dev-only tools (admin bootstrap, mock OTP, sample data) do not work in production.

## Prerequisites

1. Start PostgreSQL on port 55432.
2. Create `maralink_dev` and `maralink_test` databases.
3. Copy env files and set `DATABASE_URL` to `maralink_dev`.
4. Run `npm install`.
5. Run `npm run db:deploy` (or migrate deploy on test db before tests).
6. Start the app: `npm run dev` (API on 4000, client on 5173).

## Create the first Maralink admin (your own phone)

1. Open the client at http://127.0.0.1:5173/dev.
2. In "Bootstrap first admin", enter your phone number (e.g. +2547XXXXXXXX).
3. Click "Create admin". You should see "Admin created".
4. Request an OTP for that phone (Login page or API).
5. Get the mock OTP from http://127.0.0.1:4000/api/v1/dev/otp/latest?phone=+2547XXXXXXXX (or the Dev Tools page shows it on login).
6. Log in with the phone and OTP code.
7. If you were already logged in, log out and log back in so the session picks up the admin role.
8. You now have a MARALINK_ADMIN session.

## Load sample data

1. Log in as the admin.
2. Open http://127.0.0.1:5173/dev and click "Seed sample data".
3. This creates an approved operator company ("Sample Operator") with a vehicle, seat layout, route (Nairobi → Kisumu), approved fare, and a published trip.

## Test as admin

1. Open /locations: create, approve, reject locations. Operators cannot create locations directly (they request via /locations/request).
2. Open /companies: review, approve, reject operator companies.
3. Open /routes: review, approve, reject proposed routes.
4. Open /fares: review, approve, reject proposed fares.
5. Open /admin/users: create users with roles.

## Test as operator

1. Log in as an operator admin (create one via admin users or bootstrap, then create a company).
2. Open /companies: create a draft company, submit it, wait for admin approval.
3. After approval, open /vehicles: add vehicles (only approved companies) and seat layouts (capacity must match seat count).
4. Open /routes: create a route, add stops, submit for approval.
5. Open /fares: create a fare for the route, submit for approval.
6. Open /trips: create a trip (requires approved route + approved fare), publish it.

## What should be blocked

- An unapproved company cannot add vehicles (422).
- A route cannot be published before approval (422).
- A fare cannot be published before approval (422).
- A trip cannot be created without an approved route and an approved fare (422).
- An operator cannot access another company's data (403).
- Admins cannot edit an operator's price (no endpoint; only approve/reject).
- A vehicle cannot be double-booked at the same departure time (409).
- Seat layout capacity must match the number of seats (400).

## Screens still needed (not yet built)

- Passenger search and booking screens
- Operator booking/manifest screens
- Boarding PWA screens
- Offline manifest screens
- Reporting dashboards

## Browser test status

The client builds and typechecks. The API was exercised manually with curl for dev bootstrap, OTP, and sample seeding. Full browser click-through of every screen was not performed by the agent; please verify in your browser.
