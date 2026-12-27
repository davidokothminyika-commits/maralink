# Maralink — Animation and Interaction Spec

Companion to [`design-system.md`](./design-system.md). Method adapted from Emil Kowalski’s [Animate skill](https://agenticskills.io/skills/animate). Stack: React, TypeScript, CSS, and Motion (`motion/react`).

## 1. Decide before animating

1. **Frequency.** Keyboard actions and anything used 100+ times a day do not animate. Frequent actions get subtle motion only. Delight is for rare moments.
2. **Purpose.** Name one: feedback, spatial consistency, state indication, preventing a jarring change, explanation, or delight. If none fits, do not animate.
3. **Tool.** CSS transition first; `@starting-style` for entrances; Motion only for springs, pointer tracking, or gestures.
4. **Properties.** Animate `transform` and `opacity`. Short color transitions are allowed for hover and state. Never use `transition: all` or `scale(0)`.

| Experience | Motion level |
|---|---|
| Passenger | Subtle; delight on onboarding and booking success |
| Operator and admin | Hover, press, and dialogs only |
| Boarding PWA | Press feedback only; scan results appear instantly |

## 2. Tokens

```css
:root {
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
  --dur-press: 120ms;
  --dur-fast: 150ms;   /* hover, feedback */
  --dur-panel: 250ms;  /* sheets, modals */

  --brand: #3674D5;
  --brand-strong: #2A5CAD;
  --brand-soft: #DEEAFF;
}
```

## 3. Hover and press

Hover effects apply only to mouse-like pointers. Every hover cue also needs a visible non-hover state for touch.

```css
.btn {
  background: var(--brand);
  color: #fff;
  border-radius: 999px;
  min-height: 48px;
  transition: transform var(--dur-press) var(--ease-out),
              background-color var(--dur-fast) ease;
}
.btn:active:not(:disabled) { transform: scale(0.97); }
.btn:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }

/* Trip cards: the shadow fades in on a pseudo-element */
.trip-card {
  position: relative;
  transition: transform var(--dur-fast) ease;
}
.trip-card::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: 0 8px 24px rgba(15, 31, 58, 0.12);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-fast) ease;
}

.icon-btn { transition: background-color var(--dur-fast) ease, transform var(--dur-press) var(--ease-out); }
.icon-btn:active { transform: scale(0.95); }

.link-arrow svg { transition: transform var(--dur-fast) ease; }

.seat { transition: transform var(--dur-press) var(--ease-out); }
.seat[data-state="available"]:active { transform: scale(0.95); }

@media (hover: hover) and (pointer: fine) {
  .btn:hover:not(:disabled) { background: var(--brand-strong); }
  .trip-card:hover { transform: translateY(-2px); }
  .trip-card:hover::after { opacity: 1; }
  .icon-btn:hover { background: var(--brand-soft); }
  .link-arrow:hover svg { transform: translateX(3px); }
  .seat[data-state="available"]:hover { transform: scale(1.05); }
}
```

Booked, held, and unavailable seats get no hover or press motion.

## 4. Magnetic button

**Purpose:** delight. **Use on:** landing-page hero call to action, onboarding “Get started”, and “View ticket” after booking success. **Never on:** Pay, Cancel, Refund, form submits, operator, admin, or boarding screens. Use at most one per screen.

The wrapper stays still so the hit area is stable; only the button inside moves, by up to 6px.

```tsx
import { useEffect, useState, type ButtonHTMLAttributes, type PointerEvent } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";

const spring = { mass: 1, stiffness: 100, damping: 10 };
const MAX = 6;

type Props = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"
>;

export function MagneticButton({ children, className = "", ...props }: Props) {
  const reduce = useReducedMotion();
  const [fine, setFine] = useState(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, spring);
  const sy = useSpring(y, spring);
  const active = fine && !reduce && !props.disabled;

  useEffect(() => {
    const q = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setFine(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);

  const reset = () => { x.set(0); y.set(0); };

  function move(e: PointerEvent<HTMLSpanElement>) {
    if (!active || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set(((e.clientX - r.left) / r.width - 0.5) * 2 * MAX);
    y.set(((e.clientY - r.top) / r.height - 0.5) * 2 * MAX);
  }

  return (
    <span onPointerMove={move} onPointerLeave={reset} style={{ display: "inline-block", padding: 8 }}>
      <motion.span style={{ display: "inline-block", x: active ? sx : 0, y: active ? sy : 0 }}>
        <button className={`btn ${className}`} {...props}>{children}</button>
      </motion.span>
    </span>
  );
}
```

## 5. Component motion

### Bottom sheet and modal

Used for filters, seat details, and confirmations, with a native `<dialog>` opened by `showModal()`.

```css
.sheet {
  opacity: 0;
  transform: translateY(100%);
  transition: transform var(--dur-panel) var(--ease-drawer),
              opacity var(--dur-panel) var(--ease-drawer),
              display var(--dur-panel) allow-discrete,
              overlay var(--dur-panel) allow-discrete;
}
.sheet[open] { opacity: 1; transform: none; }
@starting-style { .sheet[open] { opacity: 0; transform: translateY(100%); } }

@media (min-width: 768px) {
  .sheet { transform: scale(0.95); }
  @starting-style { .sheet[open] { transform: scale(0.95); } }
}
```

### Search results

Stagger the first load only, 40ms apart, for the first five cards. Do not replay on filter, sort, or refresh.

```css
.result-enter {
  transition: opacity var(--dur-panel) var(--ease-out),
              transform var(--dur-panel) var(--ease-out);
  transition-delay: calc(var(--i, 0) * 40ms);
}
@starting-style { .result-enter { opacity: 0; transform: translateY(8px); } }
```

Put `.result-enter` on a wrapper around `.trip-card`, so the two transitions do not override each other.

### Other interactions

| Element | Motion |
|---|---|
| Date tabs | Blue pill slides with `translateX`, 250ms `--ease-in-out`; instant for keyboard |
| Swap stops | Icon rotates 180°, 150ms; instant for keyboard |
| Toast | Enters and exits from the same edge, 250ms, CSS transition |
| Payment pending | Slow linear spinner with a text status; no success motion until the backend confirms |
| Booking confirmed | Check icon goes from `scale(0.9)` and transparent to full, 250ms `--ease-out`, once |
| Errors | Appear instantly or fade in 150ms; no shaking |
| Fares, times, countdowns | No decorative motion |

## 6. Reduced motion

Remove movement and keep short fades and color changes.

```css
@media (prefers-reduced-motion: reduce) {
  .btn, .icon-btn, .seat, .trip-card, .link-arrow svg,
  .btn:hover, .icon-btn:active, .seat:hover, .trip-card:hover, .link-arrow:hover svg,
  .btn:active:not(:disabled), .seat[data-state="available"]:hover,
  .seat[data-state="available"]:active,
  .sheet, .sheet[open], .result-enter {
    transform: none !important;
  }
  .result-enter { transition-delay: 0ms; }
}
```

The spinner may be replaced by a static `clock-3` icon with its status text.

## 7. QA checklist

- [ ] No hover motion fires on touch devices.
- [ ] Reduced motion removes movement, including the magnetic pull.
- [ ] Keyboard use is instant where noted, and focus is always visible.
- [ ] Sheets open and close correctly on supported browsers.
- [ ] Magnetic spring feels calm, not bouncy, with a real mouse.
- [ ] Animations checked at slow speed in the DevTools animation inspector.
- [ ] No animation delays booking, payment, or scanning.

## 8. Related documents

Start at [`../AGENTS.md`](../AGENTS.md) §1.1 for the authority order and document map.

- [`design-system.md`](./design-system.md) — visual, motion, accessibility, and localization tokens.
- [`agent-skills.md`](./agent-skills.md) — installed design/animation skills and usage constraints.
- [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md) — approved requirements baseline.
- [`design.md`](./design.md) — system and product design baseline.
- [`testing.md`](./testing.md) — UI checks and release gates.
- [`../roadmap.md`](../roadmap.md) — delivery phases and gates.
- [`../progress.md`](../progress.md) — verified project status and open decisions.
