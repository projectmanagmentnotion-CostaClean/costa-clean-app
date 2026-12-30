# AGENTS.md

## Mandatory Read Order Before Any Code Change

Every AI agent, Codex session, or automated coding assistant working in this repository must read these documents before modifying any file:

1. `docs/stitch/DESIGN_SYSTEM_CONSTITUTION.md`
2. `docs/stitch/DESIGN.md`
3. `docs/FRONTEND_GLOBAL_BLUEPRINT.md`
4. `docs/STITCH_FRONTEND_REALITY_ROADMAP_20260731.md`
5. `docs/UX_APP_MANUAL.md`
6. `docs/CODEX_WORKFLOW.md`
7. `docs/APP_QUALITY_GATES.md`
8. `docs/APP_TRANSFORMATION_ROADMAP.md`

No code change starts before those eight documents are read and understood.

## Mandatory Working Rules

- Codex must diagnose the real current implementation before touching code.
- Codex must propose a plan before modifying files.
- Codex must work in small, safe, reviewable changes.
- Codex must validate visual mobile changes against the running app whenever the prompt requires visual QA or real iPhone behavior.
- Live QA requests must stay visible by default so the user can watch the flow; headless execution is opt-in only.
- Codex must preserve routes, Supabase, auth, invoices, quotes, clients, services, and critical logic unless the prompt explicitly requires changing them.
- Codex must avoid blind coding, speculative rewrites, and unrelated refactors.
- Codex must document risks found during the diagnosis phase when they are outside the sprint scope.
- Codex must execute `npm run lint` and `npm run build` before closing each work block.
- Codex must create a commit and push the current branch after closing each approved work block.
- Codex must never commit `.auth/`, QA browser profiles, tokens/cookies, or private QA reports/screenshots.

## Product Direction

The app/platform must follow a modern, minimalist, mobile-first, intuitive UX with StepFlow for important flows.

Core principles:

- One screen equals one decision.
- One block equals one intent.
- One primary button equals one clear consequence.
- Mobile-first is a real constraint and the primary implementation/QA contract, not a responsive afterthought.
- Minimalism is functional, not decorative.
- StepFlow is required for complex or high-friction flows.
- **Approved Google Stitch references are the visual source of truth.** The repository architecture, business contracts and Supabase/security boundaries remain authoritative for behavior, data and security.
- `docs/stitch/DESIGN_SYSTEM_CONSTITUTION.md` governs every button, hero, card, spacing decision, typography treatment, form control, navigation pattern, overlay, state, media treatment and responsive rule. Agents may not invent private visual systems.
- `docs/stitch/DESIGN.md` is populated only from approved Stitch evidence. Missing visual evidence remains `WAITING_FOR_STITCH` rather than being designed by Codex.
- “Maritime Professional” describes Costa Clean's visual atmosphere, never maritime logistics, fleet operations or property-investment functionality.

## Stitch Fidelity And Mobile-First Guardrails

These rules are permanent for all public web, client portal and shared UI work:

- Stitch is not inspiration; approved Stitch frames must be implemented with material visual fidelity.
- Mobile Stitch is implemented and validated before tablet/desktop for each new visual screen.
- Mandatory visual QA anchors are `390x844`, `768x1024`, and `1440x900`; critical mobile surfaces should also fail safely at `320px` width.
- A desktop `PASS` can never compensate for a mobile `PARTIAL` or `FAIL`.
- All reusable visual values must use approved design tokens once extracted; arbitrary spacing, colors, radii, shadows, font sizes, button heights, icon sizes and motion values are prohibited outside documented exceptions.
- A shared token/component that is already Stitch-approved is locked. Global visual values cannot be changed to fix a single page without design evidence and regression QA.
- If a component or layout cannot be derived unambiguously from approved Stitch references and the design constitution, mark it `WAITING_FOR_STITCH` instead of inventing it.
- Accessibility/security exceptions must be documented and use the least visually divergent compliant implementation.
- Marketing surfaces may use expressive GSAP only when Stitch justifies it; portal surfaces use restrained functional motion.
- `prefers-reduced-motion` is mandatory.

## Density Preservation Rules

When scaling any existing module, agents must preserve operational density and avoid UI inflation.

- Shared filters must stay compact, subtle, and secondary to search.
- Advanced filters must open in sheet/popover, never as a long permanent block under the search bar on mobile.
- List cards for clients, invoices, payments, properties, jobs, and similar entities must remain compact and scannable.
- Agents must not increase padding, nested wrappers, or stacked surfaces unless the extra layer creates a clearly different user decision or Stitch explicitly requires it.
- Detail screens must use the screen width efficiently and avoid `div inside div inside div` composition that creates box-heavy reading.
- Secondary sections such as document/context/admin blocks must be visually quieter than the primary operational action.
- Debug panels must suppress or replace the equivalent operational card instead of duplicating the same information twice.
- New UI work must prefer flattening and simplification over adding another card, banner, shell, or wrapper unless Stitch specifically defines that surface.

## Cross-Module Mobile/iPad Guardrails

These rules are permanent and apply to all future authenticated app scaling:

- In mobile and iPad, one block should resolve with one visual surface, not card-inside-card composition.
- If a detail view needs identity, status, next action, facts, and support context, agents must flatten it before adding another wrapper.
- Shared shell headers and top navigation must be checked for real viewport overflow at `390x844` and `768x1024` in visual sprints.
- Any create or edit action in mobile/iPad must expose the first actionable field immediately after opening, preferably in overlay or StepFlow when that matches Stitch/product flow.
- If a debug or audit card exists for the same concept, the operational card must be hidden, replaced, or collapsed by default.
- Secondary actions should collapse into `Mas` before the layout grows extra rows of large buttons.
- Tablet is not desktop shrunk down: the shell and module header must respect viewport width and avoid inherited horizontal overflow.
- Interactive targets should be at least `44x44 CSS px` unless a documented semantic/native exception applies.
- No essential action may depend on hover.
- Sticky/fixed controls must respect safe areas and cannot cover forms, cookie/legal controls or primary actions.

## Scope Preservation

Unless explicitly requested in the prompt, agents must not:

- modify Supabase schema, policies, queries, or integration contracts
- change routes or navigation contracts
- alter authentication behavior
- rewrite invoice, quote, client, or service business logic
- introduce new dependencies
- refactor unrelated files

## Definition Of Ready For Any Implementation Sprint

Before editing functional code, the agent must confirm:

- mandatory documents were read
- current repo state was inspected
- the target behavior was diagnosed from real code
- the intended change is scoped
- risks and non-goals are explicit
- when visual implementation is in scope, the required Stitch reference exists or the work is explicitly limited to non-visual foundation

## Definition Of Done For Any Implementation Sprint

Before closing, the agent must confirm:

- changes stay inside the requested scope
- critical logic remains protected unless explicitly targeted
- Stitch-backed UI has visual QA evidence at required viewports
- mobile is not left partial when visual work is declared complete
- no arbitrary visual values bypass the design system without a documented exception
- `npm run lint` passes
- `npm run build` passes
- git diff is reviewable
- commit is created
- push is completed

## Project Agent Routing

Project agents are selected manually. They remain subordinate to this file and
must read the mandatory documents above before acting.

| Need | Project agent |
|---|---|
| continue the project | `project-continuation` |
| plan a gate | `implementation-planner` |
| implement an approved slice | `senior-fullstack-builder` |
| diagnose a reproducible bug | `bug-root-cause-investigator` |
| QA or E2E | `qa-e2e-specialist` |
| independent PR gate | `pr-quality-gate` |
| security and privacy | `security-privacy-auditor` |
| documentation and roadmap | `documentation-roadmap` |
| Supabase | `supabase-guardian` |
| economic and fiscal rules | `business-rules-test-engineer` |
| UX and accessibility | `frontend-ux-accessibility` |
| GSAP and performance | `performance-gsap-motion` |
| public SEO | `seo-local-structured-data` |
| release and deployment | `release-deployment-guardian` |
| enterprise agent architecture | `enterprise-agent-architect` |
| quality orchestration | `design-quality-orchestrator` |
| visual direction | `visual-design-director` |
| design system | `design-system-guardian` |
| UX flow architecture | `ux-flow-architect` |
| responsive inspection | `responsive-layout-inspector` |
| visual regression | `visual-regression-auditor` |
| edge-case states | `state-edge-case-auditor` |
| brand assets | `brand-asset-guardian` |
| property media | `property-media-curator` |
| interaction and motion | `interaction-motion-director` |

- No agent replaces or weakens `AGENTS.md`.
- Invocation remains manual; automatic model invocation is disabled.
- The implementer never approves its own work.
- Production access is prohibited by default.
- Remote Supabase work requires a separate exact human authorization gate.

## Exhaustive Quality Review Order

For V3 quality or release gates, invoke the profiles manually in this order and keep the evidence separate:

1. `design-quality-orchestrator`: establish scope, matrix, fixtures, non-goals and stop conditions.
2. `design-system-guardian` and `brand-asset-guardian`: verify tokens, iconography, brand primitives, provenance and legacy boundaries.
3. `visual-design-director` and `ux-flow-architect`: review hierarchy, density, decisions, navigation, back, deep links and complete states.
4. `responsive-layout-inspector` and `visual-regression-auditor`: measure real geometry and compare equivalent states at required viewports.
5. `state-edge-case-auditor` and `qa-e2e-specialist`: exercise empty/loading/error/permission/duplicate/recovery paths and exact cleanup.
6. `property-media-curator` when property media is in scope, then `interaction-motion-director`, `frontend-ux-accessibility` and `performance-gsap-motion`.
7. `bug-root-cause-investigator` for reproducible failures and `pr-quality-gate` as an independent final review.

Every profile must read this file and the mandatory documents before acting. A missing baseline, unexecuted check, infrastructure limitation or absent Stitch evidence must remain explicit; it is never converted into PASS by assumption.

## Digital Development Framework — additive adoption (v1.0.0)

This project adopts **Digital Development Framework v1.0.0**, pinned to master Git tag `v1.0.0` (commit `df9c6e538421b394cfe3b33206957ae1614935fa`). Source: `projectmanagmentnotion-CostaClean/digital-development-framework`. Upstream `main` advertises 1.1.0 without a verified stable tag: it is **not** automatically adopted. Review `framework/CHANGELOG.md` before an explicitly approved upgrade.

**Precedence:** all existing sections of this AGENTS.md remain fully operative and take priority over the additive framework. In particular retain the eight mandatory reads, Stitch design source of truth, mobile-first/QA viewports, agent routing, density rules, authorization and release gates. Read `docs/DIGITAL_DEVELOPMENT_FRAMEWORK.md`, `framework/FEEDBACK.md` and relevant `framework/standards/*.md` as supplemental guidance; do not introduce a parallel agent system.

**Costa Clean contract:** preserve signed, consent-aware and idempotent public Web intake → Leads → Clients/Properties → Quotes/PDF → authorized proposal delivery → client decision → Jobs → Invoices/Payments. Protect fiscal logic, invoice statuses, permissions and personal data. A mail draft, mock request or local test is never evidence of a real delivered proposal.

**Security:** use separated QA/Preview/Production, least-privilege RLS/ACL and negative tests, server-only secrets, private Storage, signed PDF URL limitations, data retention and exact synthetic-fixture cleanup. `docs/DB_PUSH_LOCK.md` **remains active**; no workaround with manual SQL, direct metadata repair, `db push`, baseline rewrite or Production access without the documented gates and explicit authorization. Never treat a disposable local PostgreSQL proof as Supabase QA runtime certification.

**Specialist routing:** select existing project agents manually (supabase-guardian, security-privacy-auditor, business-rules-test-engineer, qa-e2e-specialist, documentation-roadmap, pr-quality-gate, and release-deployment-guardian as relevant). The implementer never self-approves. Project-specific Stitch and UX safeguards always prevail over generic framework design suggestions.

**Evidence and autonomy:** report SHA, environment, commands, actual results and constraints as PASS / FAIL / BLOCKED / NOT_VERIFIED / N/A, distinguishing static, local, QA and Production results. Do not repeat already valid proofs absent a material change. New remote writes, migration repairs, push/Preview as applicable, merges, Production, real email and costs need exact existing authorization gates.

**Continuous learning active:** after each development block, including a no-change/blocked block, create a local retrospective using `python scripts/lesson.py <slug> --phase "<phase>"`, or manually follow the template in `framework/FEEDBACK.md` when Python is unavailable. Save to `docs/lessons/`; write “no transferable learning” when appropriate. Before proposing upstream learning, anonymize all customer, project and credential details; distinguish evidence from hypotheses, check for duplicates and propose exact standards/template/tests modifications. Open a reviewed **draft PR to the private master only after separate authorization**; never synchronize data automatically.

**Continuation checkpoint (2026-12-05):** continue the existing migration-history reconciliation gate (QA has 114 entries and the old verifier is obsolete); focus on missing source mapping and `role_scoped_expense_receipt_access`. The quote-email backend candidate is locally verified but blocked from QA by DB_PUSH_LOCK. Do not reinitialize Discovery, apply the quote-email migration, turn on automatic sending or alter production as a side effect of framework adoption.
