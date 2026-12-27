# Maralink — Design System

**Baseline:** Maralink PRD v1.1 · 27 December 2026  
**Applies to:** Passenger application, operator portal, Maralink administration portal, and boarding PWA.

> The PRD does not prescribe brand colors, typography, spacing, or a logo. The visual tokens below follow the reference mobile mockup, using a white, blue, and orange scheme. The mockup guides visual style only; where its content or flow differs from the PRD, the PRD applies.
>
> **Agent navigation:** Start at [`../agents.md`](../agents.md) §1.1 for the document map and authority order. UI motion and polish work must follow this document's tokens and [`agent-skills.md`](./agent-skills.md) (project-installed design/animation skills); skills must extend these tokens rather than introduce parallel motion values.

## 1. Product experience principles

The interface must prioritize:

- Clear information hierarchy.
- Predictable navigation.
- Fast booking.
- Readable fare and journey information.
- Clear status communication.
- Accessible controls.
- Consistent forms and validation.
- Mobile-first passenger experience.

The system must support English and Kiswahili throughout launch experiences and transactional messages.

## 2. Experience families

### Passenger application

Mobile-first and responsive. Optimize the critical journey: search, compare, choose trip, choose boarding/alighting stops, select seat, enter traveller details, review fare and policy, pay, confirm, and access ticket.

### Operator portal

Optimize operational clarity: company setup, fleet, route/fare proposals, schedules, trip publication readiness, bookings, manifests, boarding, disruptions, staff, and reports.

### Maralink administration portal

Optimize governance and oversight: review queues, approvals, transaction/refund status, reconciliation, escalation, audit history, and platform configuration. Destructive or financially sensitive actions require clear consequences and authorization.

### Boarding PWA

Optimize speed and legibility under terminal conditions. Make trip identity, manifest version, scan result, passenger/seat details needed for the task, and offline/online state immediately clear. Support touch-friendly scanning and controlled offline operation.

## 3. Design tokens

### Color

White is the main surface, blue drives actions, and orange is the accent. Use only these colors and tints or shades of them. Green is reserved for success states. Hex values are matched by eye and sampling from the mockup.

| Token          | Value                            | Use                                                            |
| -------------- | -------------------------------- | -------------------------------------------------------------- |
| brand          | `#3674D5`                        | Primary buttons, selected date tab, active navigation, fares   |
| brand-strong   | `#2A5CAD`                        | Pressed state, links and small blue text on tinted backgrounds |
| brand-contrast | `#FFFFFF`                        | Text and icons on blue                                         |
| brand-soft     | `#DEEAFF`                        | Page background, icon circles, unselected tab track            |
| accent         | `#DB8F30`                        | Origin marker, highlights, urgency indicators                  |
| accent-strong  | `#8A5310`                        | Orange-family text on white or soft orange                     |
| accent-soft    | `#FDF1E0`                        | Warning and alert backgrounds                                  |
| background     | `#F2F5FC`                        | Screen background behind cards; may fade from `brand-soft`     |
| surface        | `#FFFFFF`                        | Cards, inputs, sheets, bottom navigation                       |
| border         | `#DCE3EF`                        | Dividers and input outlines                                    |
| text           | `#0F1F3A`                        | Headings and body text                                         |
| muted          | `#55627A`                        | Labels and secondary details                                   |
| success        | `#1E6B45`                        | Success text and icons                                         |
| success-soft   | `#E3F4EA`                        | Success backgrounds                                            |
| warning        | `accent-strong` on `accent-soft` | Pending, unknown, stale, offline                               |
| danger         | `accent-strong` on `accent-soft` | Failed, cancelled, revoked, destructive                        |
| info           | `brand-strong` on `brand-soft`   | Neutral information                                            |

Contrast rules:

- White text on `brand` is about 4.5:1 and passes AA for normal text.
- Do not put white text on `accent` (about 2.6:1). Use `text` on `accent`.
- Warning and danger share a color, so each must have its own icon and text label.
- The border color is decorative. Inputs need a visible label, and focus uses a 2px `brand` outline with 2px offset.

### Typography

Use **Sora** (visual match to the mockup; confirm before release), falling back to `system-ui, sans-serif`. Use tabular figures for fares and times where supported.

| Token   | Size / line height | Weight |
| ------- | ------------------ | ------ |
| display | 28 / 36            | 600    |
| heading | 18 / 26            | 600    |
| numeric | 20 / 28            | 500    |
| body    | 16 / 24            | 400    |
| label   | 14 / 20            | 500    |
| caption | 12 / 16            | 400    |

### Shape, spacing, and behavior

| Token family | Values                                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Spacing      | 4, 8, 12, 16, 20, 24, 32px; screen padding 16–20px                                                                     |
| Radius       | small 12px (date fields); medium 16px (inputs); large 24px (cards, sheets); pill 999px (buttons, tabs, navigation)     |
| Elevation    | Flat by default; cards `0 4px 16px rgba(15,31,58,.06)`; floating navigation and sheets `0 8px 24px rgba(15,31,58,.12)` |
| Control size | Buttons and inputs at least 48px high; touch targets at least 44 × 44px                                                |
| Motion       | 150ms for feedback, 250ms for sheets, `ease-out`; disable non-essential motion when reduced motion is requested        |
| Breakpoints  | mobile below 768px; tablet 768–1023px; desktop 1024px and up (validate against device testing)                         |
| Layers       | header 10, navigation 20, scanner overlay 30, modal 40, toast 50                                                       |

### Motion tokens

These extend the Motion row above and are the only motion values. See [`animate.md`](./animate.md) for usage.

| Token | Value | Use |
| --- | --- | --- |
| `--dur-press` | 120ms | Press feedback |
| `--dur-fast` | 150ms | Hover and feedback |
| `--dur-panel` | 250ms | Sheets, modals, toasts, entrances |
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Entrances and press; the `ease-out` in the Motion row |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | Movement on screen |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | Sheets |
| Hover color | `ease` | Color and hover changes |
| Stagger | 40ms, first five items | First load of results |
| Magnetic spring | mass 1, stiffness 100, damping 10; 6px maximum | Magnetic button only |
| Skeleton pulse | 1.2s `linear`; appears after 200ms | Skeleton loading |

## 3a. Iconography

Use real vector icons from **Lucide** (`lucide-react`) across all four experiences. Do not use emojis or text characters as icons.

- Outline style, 2px stroke (1.75px is acceptable at 24px and above), sizes 16, 20, or 24px.
- Icons inherit the text color. Hide decorative icons from screen readers; give icon-only buttons a translated accessible name.

| Purpose                           | Lucide icon                                             |
| --------------------------------- | ------------------------------------------------------- |
| Search / Home                     | `search`, `house`                                       |
| Tickets, My bookings, Profile     | `ticket`, `route`, `user-round`                         |
| Notifications, Location           | `bell`, `map-pin`                                       |
| Back, Forward, Expand             | `chevron-left`, `chevron-right`, `chevron-down`         |
| Swap stops, Date, Filters         | `arrow-up-down`, `calendar-days`, `sliders-horizontal`  |
| Trip, Seat                        | `bus`, `armchair`                                       |
| Success, Pending, Warning, Failed | `circle-check`, `clock-3`, `triangle-alert`, `circle-x` |
| Help, Information, Language       | `circle-help`, `info`, `languages`                      |
| Offline, Sync, QR, Scan           | `wifi-off`, `refresh-cw`, `qr-code`, `scan-line`        |

## 4. Layout and responsive behavior

- Passenger booking is mobile-first; primary actions remain reachable on small screens.
- Use responsive layouts for search results, trip details, seat maps, checkout, and ticket display.
- Operator and admin tables must remain usable at narrower widths; provide intentional horizontal scrolling or responsive record layouts rather than clipping key data.
- Boarding screens must prioritize the active trip and scanning workflow.
- Preserve visible page titles, contextual navigation, and clear back/cancel behavior.
- Avoid dense dashboard layouts that obscure high-priority operational states.

### Passenger screen patterns (from the mockup)

- **Home:** photo header with greeting, notifications, and profile; a large white search card overlapping it, with origin and destination (labelled **From** and **To**), a swap button, departure and return date fields, and a full-width blue pill button. A map card (OpenStreetMap with Leaflet) may sit below. Use licensed imagery with no third-party branding, and keep text over photos readable with a blue overlay.
- **Results:** centered route and date title, pill date tabs, a Filters button, and stacked white trip cards. Each card shows departure and arrival times with locations, duration and stops, operator, available seats, and the fare in blue.
- **Booking details:** route summary card with an orange origin marker and blue destination marker, followed by numbered sections in order (1, 2, 3).

## 5. Navigation and information architecture

Suggested top-level navigation by experience:

| Experience     | Primary areas                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Passenger      | Floating bottom bar: Search trips (Home), Tickets, My bookings, Profile. Help and Language sit under Profile                      |
| Operator       | Overview, Trips, Bookings, Fleet, Routes, Fares, Terminals, Staff, Reports                                                        |
| Maralink admin | Overview, Operators, Routes, Fares, Trips, Bookings, Payments, Refunds, Reconciliation, Disruptions, Users/Roles, Audit, Settings |
| Boarding       | Assigned trips, Active manifest, Scan ticket, Boarding activity, Sync status                                                      |

Navigation visibility is not an authorization mechanism. The backend must independently enforce permissions.

## 6. Core components

Build reusable components with consistent behavior and accessible semantics.

### Forms and inputs

- Explicit labels and help text.
- Required/optional indication.
- Inline validation with clear correction guidance.
- Preserve user-entered values after recoverable errors.
- Use suitable input modes for phone numbers, dates, and monetary values.
- Never expose whether an account exists before verification where that could enable enumeration.

### Buttons and actions

- Distinguish primary, secondary, tertiary, and destructive actions.
- Show loading and disabled states for in-flight operations.
- Prevent accidental duplicate submission for payment, booking, cancellation, and refund actions.
- Confirm high-impact actions and explain their consequences.

### Status indicators

Provide text labels and icons in addition to color. Standardize status presentation for:

- operator approval;
- trip publication;
- booking lifecycle;
- payment lifecycle;
- ticket lifecycle;
- refund lifecycle;
- disruption resolution;
- notification delivery;
- offline/synchronization state.

Status wording must map to backend states; do not invent client-only states.

### Data tables and lists

- Clear column labels, sorting/filtering where appropriate, pagination, and empty states.
- Keep booking references, trip times, passenger names, amounts, and statuses legible.
- Provide permission-appropriate actions only; backend authorization remains mandatory.

### Seat map

- Render seat identifiers and layout positions from the versioned seat layout.
- Distinguish available, held, booked, unavailable, and selected seats with text/accessible labels and more than color alone.
- Show boarding and alighting segment context because seat availability is segment-dependent.
- Refresh/revalidate availability before hold/confirmation.
- Do not imply a seat is guaranteed until the backend has accepted the hold.

### Fare summary

- Itemize operator fare, platform charges, discounts, taxes/approved charges, and total where applicable.
- Display KES at launch (for example, `KES 1,500`); the mockup's euro prices are placeholders.
- Explain applicable cancellation/rescheduling policy before payment.
- Show a fare snapshot for the booking; later fare changes must not silently change a confirmed booking.

### Ticket and QR

- Show booking reference, ticket identifier, traveller, operator, trip, boarding/alighting stops, departure, seat, and ticket status.
- QR is a verification mechanism, not a substitute for readable ticket details.
- Provide a clear status for valid, used, cancelled, revoked, or expired tickets.

### Notifications and alerts

- Differentiate informational, warning, and critical messages.
- Show delivery/status context where relevant.
- A failed notification must not be presented as a booking-state change.

## 7. Interaction patterns

### Booking

Use a guided, low-friction sequence:

1. Origin and destination.
2. Travel date and passenger count.
3. Available trips.
4. Trip selection.
5. Boarding and alighting stops.
6. Seat selection.
7. Passenger/traveller details.
8. Fare and policy review.
9. Payment initiation.
10. Authoritative confirmation and ticket.

Preserve progress where safe, but revalidate availability, fare, and policy at critical transitions.

### Asynchronous payment

Show clear pending/unknown states. A timeout must not be displayed as definitive failure. Explain that status is being checked where provider confirmation is delayed. Do not show a confirmed ticket until authoritative payment and inventory checks succeed.

### Cancellation and rescheduling

Show the affected booking leg, policy snapshot, fees/fare difference, and resulting options before confirmation. For multi-leg and return journeys, clearly identify which leg changes. Do not imply other legs will change automatically.

### Disruption

Clearly identify what changed, why, the replacement details, passenger choices, price differences, and refund/alternative outcomes. Do not silently impose material changes.

### Offline boarding

Show whether the manifest is downloaded, signature-verified, current/expired, and synchronized. Distinguish local duplicate detection from server-confirmed global state. Make scanner handover explicit.

## 8. Accessibility

Interfaces should support:

- Keyboard navigation.
- Visible focus states.
- Accessible form labels.
- Screen-reader-friendly semantics.
- Adequate contrast.
- Clear validation messages.
- Touch-friendly controls.
- Responsive layouts.

Use semantic headings, landmarks, buttons, tables, and form controls. Provide accessible names for icon-only controls. Do not communicate status solely through color, animation, or sound. Respect reduced-motion preferences.

## 9. Localization and Kenyan market conventions

English and Kiswahili are mandatory at launch across passenger, operator, boarding, notifications, and relevant transactional messages.

- Use translation keys rather than hard-coded user-facing strings.
- Localize dates, times, numbers, and phone-number presentation consistently for the Kenyan market.
- Display KES as the launch currency.
- Keep route, stop, operator, and legal names consistent while allowing translated labels/descriptions where appropriate.
- Ensure translated content fits layouts; do not assume English string lengths.
- Translate validation, payment, disruption, cancellation, refund, and boarding messages—not only navigation labels.

## 10. Content and microcopy

- Be concise, specific, and action-oriented.
- Use consistent terminology: booking, booking leg, traveller, boarding stop, alighting stop, seat hold, ticket, manifest, disruption, refund.
- Distinguish booking contact from traveller.
- Distinguish payment pending/unknown from failed.
- Explain what happens next after every consequential action.
- Never promise availability, payment success, refund timing, or offline guarantees that the backend/provider cannot substantiate.

## 11. UX states to design and test

Every important screen should define:

- Loading.
- Initial/empty.
- Success.
- Validation error.
- Recoverable network error.
- Permission denied.
- Stale data / availability changed.
- Pending/unknown provider response.
- Offline.
- Expired session.
- Conflict or duplicate submission.
- Not found / no longer available.

### Skeleton loading

Use skeletons while content with a known layout is loading for the first time. Match the size and position of the real content so nothing jumps.

| Screen | Skeleton |
|---|---|
| Search results | Three trip cards: times, route line, operator, fare |
| Trip details and fare summary | Summary card and fare rows |
| Seat map | Neutral blocks that do not look like available or booked seats |
| My bookings and tickets | Booking cards; ticket details and QR square |
| Operator and admin tables | Header plus five rows |
| Boarding manifest | Passenger rows |

- Blocks use `brand-soft` on `surface`, with the same radius as the content they replace.
- Keep titles, navigation, and already loaded content visible. Refreshing keeps old data on screen, marked as updating.
- Do not use skeletons for button actions, payment pending, or scan results. Use a labelled progress state.
- Replace the skeleton with an empty or error state when loading ends without data.

## 12. Design QA checklist

- [ ] Passenger booking is usable on small mobile screens.
- [ ] Seat selection communicates segment and layout version context.
- [ ] Fare breakdown and policy are visible before payment.
- [ ] Pending/unknown payment is not mislabeled as failure or success.
- [ ] Booking and ticket statuses match backend state.
- [ ] Return journeys show independently manageable legs.
- [ ] Disruption choices and price differences are explicit.
- [ ] Boarding offline/manifest/sync states are unambiguous.
- [ ] Keyboard focus and screen-reader labels are present.
- [ ] Contrast and touch targets are checked.
- [ ] English and Kiswahili are complete, including errors and notifications.
- [ ] Responsive layouts are tested on the supported device/browser matrix.

## 13. Decisions requiring product/design approval

Before implementation is treated as visually finalized, approve:

- brand identity and logo;
- the proposed color, typography, icon, spacing, radius, elevation, and breakpoint tokens above;
- supported browser/device matrix;
- final component variants and status vocabulary;
- localization review process and Kiswahili terminology;
- accessibility conformance target and audit method.

These are design-system decisions, not permission to alter approved product workflows or business rules.

## 14. Mockups and UI build workflow

The mockups set the visual pattern. Consistency comes from shared code that every page reuses.

### Folder structure

Each mockup has its own folder containing its exported code (`code.html`) and image (`screen.png`).

```text
docs/mockups/
├── 01-home-mobile/
│   ├── code.html
│   └── screen.png
├── 01-home-desktop/
│   ├── code.html
│   └── screen.png
└── ...
```

| No. | Screen | Folders |
| --- | --- | --- |
| 01 | Home search | `01-home-mobile`, `01-home-desktop` |
| 02 | Search results | `02-results-mobile`, `02-results-desktop` |
| 03 | Trip and stops | `03-trip-stops-mobile`, `03-trip-stops-desktop` |
| 04 | Seat selection | `04-seats-mobile`, `04-seats-desktop` |
| 05 | Traveller details | `05-traveller-mobile`, `05-traveller-desktop` |
| 06 | Review and pay | `06-review-pay-mobile`, `06-review-pay-desktop` |
| 07 | Payment pending | `07-payment-pending-mobile`, `07-payment-pending-desktop` |
| 08 | E-ticket | `08-eticket-mobile`, `08-eticket-desktop` |
| 09 | Boarding scanner | `09-scanner-mobile`, `09-scanner-desktop` |
| 10 | Operator dashboard | `10-operator-dashboard-desktop` |

### UI build rules

- Before building a screen, open its `screen.png` and `code.html` (mobile and desktop).
- Treat `code.html` as a layout reference. Do not paste it into the application.
- Follow this document and `animate.md`. If a mockup disagrees, they win.
- Business rules come from the PRD, never from a mockup.
- Reuse components in `src/components/` before creating new ones.
- For screens without a mockup, follow the closest mocked screen. For example, My bookings follows Search results, and operator and admin pages follow the operator dashboard.
- Build one responsive page per screen, not separate mobile and desktop apps.

### Keeping pages consistent

1. Put the colors, fonts, spacing, and motion tokens into the Tailwind theme once.
2. Build shared components first: button, input, trip card, status badge, fare summary, skeleton, top bar, and bottom bar.
3. Compare each finished page with its mockup at phone and desktop widths.
4. When a design decision changes, update this document and the shared component together.
