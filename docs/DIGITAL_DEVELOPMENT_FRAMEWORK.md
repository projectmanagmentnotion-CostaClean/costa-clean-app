# Digital Development Framework — Costa Clean App adoption

- **Stable pinned source:** `projectmanagmentnotion-CostaClean/digital-development-framework`, tag `v1.0.0`, commit `df9c6e538421b394cfe3b33206957ae1614935fa`.
- **Version policy:** `framework/VERSION` = `1.0.0`. Upstream `main` contains 1.1.0 changes but no verified stable 1.1.0 tag. Upgrade only via an explicitly reviewed adoption.
- **Method:** appended rules in AGENTS.md; all original instructions, mandatory docs, Stitch Constitution and specialist router are preserved. No production software, contract, schema, API or configuration changes.
- **Profiles:** App plus Ecosistema. The relevant standards are `framework/standards/`; generic rules cannot override this project's actual design and security gates.

## Specialists by project slice
- Migration ledger or RLS: `supabase-guardian`, `security-privacy-auditor`, independent `pr-quality-gate`.
- Quotes, PDFs, fiscal boundaries and intake: `business-rules-test-engineer`, `senior-fullstack-builder`, `qa-e2e-specialist`.
- User-facing flow: `design-quality-orchestrator`, `ux-flow-architect`, `design-system-guardian`, `frontend-ux-accessibility`; Stitch source and defined device gates prevail.
- Documentation/decision logs: `documentation-roadmap`; external release: `release-deployment-guardian`.

## Current checkpoint (2026-12-05)
- Supabase QA: `kpvvydthlxupjjqqdpxy`, 114 recorded migration entries, 69 public tables; historical source/version mapping incomplete, and `docs/DB_PUSH_LOCK.md` remains binding despite its stale counts.
- Known gap: investigate source SQL for `role_scoped_expense_receipt_access`, complete evidence of 99 earlier ledger entries and missing aliases, and design only a read-only zero-unexpected-SQL proof; no metadata/functional migration writes until reviewed and separately approved.
- Quote email candidate: `codex/quote-email-delivery-20261205`, local PostgreSQL/QA tests reported, remote Supabase QA not certified. Real transactional mail remains disabled.
- Web customer type, signed intake, lead creation, idempotency proven in QA; release of public form still requires privacy and release gates.
- Pending later: QA email backend certification, provider/retention approval, secure customer portal acceptance/rejection and final production release.

## Evidence and continuous improvement
After **every** development block (PASS, PARTIAL, BLOCKED or no-op), generate `docs/lessons/YYYY-MM-DD-<slug>.md` with `python scripts/lesson.py <slug> --phase "<phase>"`. Fill context, cause, solution, redacted proof, transferability, risks and reviewer decision. If no transferable improvement, record it explicitly. Before requesting a master PR, remove identifying information, secrets, private code, personal data and internal URLs; compare existing lessons; propose a concrete change in standard/template/test; independent review and SemVer approval are required. No background sync.

## Nonfunctional adoption verification
Review the proposed branch diff for only AGENTS.md, this document, framework/ copies, and scripts/lesson.py. Verify the original AGENTS.md is an exact prefix. Run `python -m py_compile scripts/lesson.py` and a temporary lesson smoke test in an authorized working copy; do not generate or commit a client-specific retrospective into a public repository without review. Tests not actually executed are NOT_VERIFIED.
