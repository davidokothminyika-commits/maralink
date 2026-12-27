# Maralink — Installed Agent Skills and Usage

**Baseline:** Maralink PRD v1.1 · 27 December 2026  
**Installed:** 27 December 2026  
**Source:** `emilkowalski/skills` (MIT), commit `3ee2f065beba5b627beba0217d79d17b9c2a8423`  
**Scope:** Project-level skills for OpenCode and other compatible agents; no application development started

> These skills are engineering and design aids. They do not amend the approved PRD, `AGENTS.md`, the design system, or any owner approval gate. See [`../AGENTS.md`](../AGENTS.md) for project authority and stop gates.

## 1. Installation record

The owner requested `npx skills add emilkowalski/skills@animate`. That command failed with `SKILLS_NO_MATCHING_SKILLS` because the upstream `animate` skill was merged into `emil-design-eng` (see the upstream repository README). The owner approved installing the full current collection of 17 skills instead.

Command actually run from the project root:

```text
npx --yes skills@latest add emilkowalski/skills -p -a opencode -s '*' -y --no-telemetry
```

Result:

- Skills copied to `.agents/skills/<skill-name>/SKILL.md` (and supporting files).
- Versions pinned in [`../skills-lock.json`](../skills-lock.json).
- Verified with `npx skills@latest list` (17 project skills reported) and automatic discovery by OpenCode.

Note: `skills@1.12.2` warns that it prefers Node `>=22.20.0`; the local Node `22.17.1` ran the CLI successfully. Re-check with a newer Node if a future CLI version fails.

## 2. How agents should use these skills

1. OpenCode discovers skills in `.agents/skills/` automatically. Use `/<skill-name>` where the harness supports explicit invocation, or ask for the relevant skill by name in the task prompt.
2. Start with [`ask-emil`](../.agents/skills/ask-emil/SKILL.md) only when you need help choosing a skill; it is a router and is marked `disable-model-invocation: true`, so invoke it explicitly.
3. Read the specific `SKILL.md` (and any referenced sub-file) before applying it. Do not rely on the short catalog description alone.
4. When a skill's instructions conflict with [`../AGENTS.md`](../AGENTS.md), the approved PRD, [`design-system.md`](./design-system.md), or a documented architecture decision, **stop and follow the project authority order in `AGENTS.md` §1**. Do not silently adopt the skill's defaults.

## 3. Installed skills and Maralink relevance

| Skill | Purpose | Maralink relevance |
|---|---|---|
| `emil-design-eng` | Successor to the former `animate` skill: decides whether UI should animate, then chooses properties, easing, duration, and exit. | **Primary animation skill** for React web/PWA passenger, operator, admin, and boarding screens. |
| `improve-animations` | Review, audit, find, remove, interrupt, and performance-check existing motion. | Use `review` on UI diffs; other modes only on an authorized UI task. |
| `choreograph` | Coordinate multiple elements moving together (staggers, view swaps, multi-step flows). | Booking step transitions, results lists, seat-map feedback, where motion is appropriate. |
| `gestures` | Drag, swipe, sheet, and interruptible finger-driven interactions. | Mobile-first passenger flows and bottom sheets, subject to touch-target and accessibility rules. |
| `animation-vocabulary` | Glossary mapping vague motion descriptions to exact terms. | Reference when describing or requesting motion precisely. |
| `apple-design` | Apple-style motion and interface principles adapted to the web. | Reference only; must not override the Maralink design system. |
| `break-ui` | Stress-test a UI with worst-case data (long names, empty lists, huge counts). | Relevant to bilingual EN/SW layout checks and operator/admin tables. |
| `fix-layout-shift` | Diagnose and fix unexpected content movement on load or interaction. | Relevant to fare summaries, seat maps, boarding status, and payment pending states. |
| `mobile-native` | Web/PWA polish for phone feel (tap states, `100vh`, safe areas, input zoom). | Relevant to passenger PWA and conductor boarding PWA. |
| `pick-ui-library` | Curated guidance for selecting UI primitives and libraries. | Advisory only; **dependency selection still requires approval** under `AGENTS.md` §15. |
| `prototype` | Build multiple UI variants behind a switcher. | Only under an explicitly authorized design/prototyping task. |
| `ui-research` | Research reference products and produce one recommendation with exact values. | Advisory input to design decisions; not an approval. |
| `learn-taste` | Convert design corrections into rules in `DESIGN.md` or a project skill. | Record corrections through approved project docs; do not create unsanctioned rule files. |
| `ask-sonner` | Setup and troubleshooting for the Sonner toast library. | Reference only; Sonner is **not an approved dependency** for Maralink. |
| `ask-emil` | Router that recommends one skill or a short sequence. | Explicit invocation only. |
| `animate-expo` | Animation and gestures for React Native / Expo. | **Not applicable to approved V1** (React web/PWA; native apps excluded). |
| `write-swift` | Modern Swift and native iOS development. | **Not applicable to approved V1**; do not use unless the owner approves a native iOS direction. |

## 4. Project-specific constraints when applying skills

- **Authority:** [`../AGENTS.md`](../AGENTS.md) §1 defines the source-of-truth order; [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md) is the approved requirements baseline; [`architecture.md`](./architecture.md) and [`design-system.md`](./design-system.md) define the technical and visual direction.
- **Tokens:** Extend existing tokens in `design-system.md` §3 (motion: `150ms` feedback, `250ms` sheets, `ease-out`; reduced-motion disables non-essential motion). Do not invent parallel easing or duration systems.
- **Accessibility and localization:** Respect reduced-motion preferences, keyboard navigation, visible focus, adequate contrast, touch targets (at least 44 × 44px), and English/Kiswahili coverage. Never communicate status by color or animation alone.
- **Truthful state:** Motion must never imply a booking, payment, seat hold, ticket, or offline synchronization is confirmed before the backend confirms it. See `AGENTS.md` §6 and §10, and [`design-system.md`](./design-system.md) §§6–7.
- **No unauthorized dependencies:** Do not install Motion, Sonner, Reanimated, or another library suggested by a skill without owner approval (`AGENTS.md` §15).
- **No development started:** This installation and documentation do not authorize repository scaffolding, package installation, or feature implementation. Follow [`../roadmap.md`](../roadmap.md) Phase 1 and its gate.
- **Security review note:** The CLI security audit reported Gen Agent Trust Hub "Safe" and Socket "0 alerts" for all 17 skills, with Snyk "Medium" (1 issue each) on `emil-design-eng`, `fix-layout-shift`, `learn-taste`, and `ui-research`. Review the linked audit pages before relying on those four skills in an implementation task.

## 5. Maintenance commands

Run from the project root:

```text
npx skills@latest list                         # list installed project skills
npx skills@latest check                        # check for upstream updates and local changes
npx skills@latest update -p -y                 # update project skills from tracked sources
npx skills@latest install                      # restore skills from skills-lock.json
npx skills@latest remove <skill-name> -p -y    # remove one project skill
```

`skills-lock.json` pins the installed commit and content hash for each skill. Do not edit it by hand; let the CLI manage lockfile changes and review the diff afterward.

## 6. Related documents

- [`../AGENTS.md`](../AGENTS.md) — agent authority, operating rules, approval gates.
- [`../progress.md`](../progress.md) — verified project status and open decisions.
- [`../roadmap.md`](../roadmap.md) — ordered delivery phases and gates.
- [`Maralink_PRD_v1.1.md`](./Maralink_PRD_v1.1.md) — approved product requirements.
- [`architecture.md`](./architecture.md) — approved technical direction and workflows.
- [`design-system.md`](./design-system.md) — visual, motion, and interaction tokens.
- [`animate.md`](./animate.md) — animation and interaction specification extending the design-system tokens.
- [`design.md`](./design.md) — system and product design baseline.
- [`database.md`](./database.md) — data model and integrity rules.
- [`legal-compliance-architecture.md`](./legal-compliance-architecture.md) — legal and compliance controls.
- [`security.md`](./security.md) — agent-facing security rules and prohibited actions.
- [`testing.md`](./testing.md) — UI checks and release gates.
- [`deployment.md`](./deployment.md) — environments and deployment controls.
