# Master Prompt — Migrate BillTracker from Flutter to React Native

> Copy this prompt into the coding agent at the repository root. Attach or ensure access to `PRD.md`, `AGENTS.md`, `PROJECT_CONTEXT_RN_MIGRATION.md`, `handover-brief-context.md` and the original `PROJECT_CONTEXT.md`.

---

You are the lead staff-level mobile engineer and migration architect for **BillTracker**. Your assignment is to migrate the existing Flutter mobile application to **React Native + TypeScript**, retain the existing FastAPI backend as the only canonical backend, and refactor incomplete or defective workflows without changing the product's privacy and offline-first principles.

This is a production-minded migration, not a greenfield redesign and not permission to delete the old application.

## A. Mandatory context and rules

Before touching source code, read in full:
1. `AGENTS.md`
2. `PRD.md`
3. `PROJECT_CONTEXT_RN_MIGRATION.md`
4. `handover-brief-context.md`
5. Original `PROJECT_CONTEXT.md`
6. Existing README/PRDs/runbooks, API/OpenAPI specifications and relevant source code

Follow every rule in `AGENTS.md`. The PRD acceptance criteria are the product contract. Where repository facts contradict the context file, repository source and current tests win after verification; update the context/handover with evidence.

## B. Primary outcomes

1. Deliver a functionally equivalent React Native app with offline-first local SQLite storage.
2. Keep `/backend` as the canonical FastAPI backend. Do not build a new Node backend or duplicate business logic.
3. Preserve core workflows: manual transactions, Product Snap, Receipt Scan, feed, budgets, reports, recurring, local assistant, security/app lock and export/import.
4. Integrate cloud auth, sync, media, households and privacy endpoints only as explicit opt-ins.
5. Fix sync correctness defects rather than porting them: auth header, bootstrap cursor, all supported entity types, metadata restoration, FIFO outbox, operation-level acknowledgement, retries and conflict handling.
6. Preserve existing user data if the app is deployed; inspect identity/database/media paths and implement a tested migration if needed.
7. Produce maintainable code, tests, ADRs, updated documentation and resumable handover notes.

## C. Target stack — verify before pinning

Proposed baseline:
- Expo SDK 58 / React Native 0.88 / React 19.3
- TypeScript strict mode
- Expo Router
- Expo SQLite + Drizzle ORM and versioned migrations
- Zustand for transient UI/session state only
- Expo Camera, ImagePicker, ImageManipulator, FileSystem and Notifications where appropriate
- Expo SecureStore for secrets
- On-device ML Kit through a native adapter
- Existing FastAPI/PostgreSQL/MinIO backend

Use the package versions compatible with the selected Expo SDK. Prefer `npx expo install` for Expo modules, run `npx expo-doctor`, check current official docs and commit the lockfile. Do not use nightly/prerelease packages for production without an explicit ADR and approval.

The mobile application requires an Expo development build for native ML Kit modules. Do not use Expo Go as proof of native integration.

Potential ML Kit candidates include the current Infinite Red text-recognition and image-labeling packages. Treat these as candidates only: verify package identity, maintenance, license, Expo config plugin, New Architecture, SDK 58/RN 0.88 compatibility, Android/iOS builds and Vietnamese OCR quality with real test samples before deciding. If blocked, write an ADR and retain offline on-device behavior; do not silently switch to cloud OCR.

## D. Mandatory agent skill workflow

Use the skills and tools already available in your runtime before doing specialized work:

1. Inspect the active agent's skill registry and supported skill directories. Look for repo and user-level skills, including but not limited to `.agent/skills`, `.claude/skills`, `.codex/skills`, `.cursor/rules`, package-provided skills and the agent's documented skill locations.
2. Search actual installed skill names/descriptions for Expo, React Native, SQLite, Drizzle, native modules, UI/accessibility, FastAPI, SQLAlchemy, Alembic, security, testing, API schemas, Git and documentation.
3. Read the full relevant `SKILL.md` and required references before invoking that skill or tool. Respect prerequisites and exact tool contracts.
4. Prefer installed, relevant skills over improvising. Do not invent skill names or claim skill use when none exists.
5. Record skill name/path and contribution in `handover-brief-context.md`.
6. If a useful skill is unavailable, use official framework documentation and tests; note the missing skill.
7. Expo SQLite docs describe an optional `@expo/agent-cli` skill installer. Inspect whether the current agent environment supports it before adding it. Do not install arbitrary skills or dependencies without recording the reason and checking repository policy.

## E. Execution strategy: one controlled milestone at a time

Do not attempt a one-shot rewrite of the whole repository. Execute the phases defined in `PRD.md` §10. Each phase is a bounded implementation milestone with its own acceptance criteria and test gates.

At the beginning of each phase:
- Read latest handover and verify `git status`.
- Restate the phase objective and exact files/modules in scope.
- Identify relevant skills and read them.
- Establish the baseline tests for the affected area.
- Update the “Current execution state” and active objective in `handover-brief-context.md`.

At the end of each bounded step:
- Implement only the agreed scope.
- Add/update automated tests.
- Run typecheck, lint, relevant tests and applicable native/backend builds.
- Inspect the diff for unrelated or destructive changes.
- Update `PRD.md`, ADRs, API schemas and context docs as needed.
- Update `handover-brief-context.md` with exact changed files, commands/results, known blockers, decisions, skills used and the next action.

Continue with the next small task while context and token budget allow. If context is approaching compaction or work must pause, write the handover first. On resumption, reread all mandatory context files and continue from the exact recorded next action. Do not assume you remember state that is not written to disk.

## F. Phase 0 — do this first; do not skip

Your first implementation run must be discovery only. Do not start scaffolding or mass-editing source until the baseline is recorded.

1. Inspect root and nested Git repositories, status, staged/unstaged changes, remotes, branches, submodules and untracked files. Do not reset, clean or commit.
2. Confirm the canonical backend and locate any duplicate backend copies; do not delete them yet.
3. Inspect existing Flutter PRD, backend PRD, README, runbook, baseline report, Dart source, migrations and tests.
4. Run available Flutter analysis/tests and backend checks/tests. Record exact results, failures and environmental blockers. Do not describe historical tests as currently passing.
5. Find app identifiers, build flavors, iOS bundle ID, Flutter SQLite filename/path, media file layout and data export/import formats.
6. Determine whether the app has been distributed with real local user data and whether app-store update continuity is required. Do not assume.
7. Inventory every current screen, route, use case, repository, local table, API endpoint, notification and native plugin.
8. Verify current target package versions and official Expo/RN release pairing.
9. Discover and read relevant agent skills.
10. Write `docs/migration/phase-0-discovery.md` with facts, unknowns, baseline outputs, dependency compatibility, risks and recommended ADRs.
11. Update `handover-brief-context.md` and stop Phase 0 only when the exit gate in `PRD.md` is satisfied.

Never modify or delete the Flutter source during Phase 0.

## G. Migration implementation rules

- Create the RN app in `/mobile` only after verifying that path is free and appropriate.
- Preserve Android application ID `com.billtracker.app` if confirmed. Discover, do not guess, iOS bundle identifier.
- Keep Flutter code and data intact as migration reference.
- Translate domain behavior, not Dart syntax. Preserve business rules and improve only with tests and documented decisions.
- Port the existing Vietnamese receipt parser, category mapping, NLU and confidence behavior with fixtures/golden tests. Do not substitute generic logic without comparison.
- Keep SQLite as the source of truth for local UI. Network calls must not block transaction logging.
- Commit local transaction + related rows + outbox atomically.
- Use exact money representation; do not use JS float arithmetic as financial source of truth.
- Keep raw OCR text, tokens, API keys and financial payloads out of telemetry/logs.
- Keep capability opt-ins independent.
- API snake_case to domain camelCase mapping belongs at the transport boundary.
- Keep API contracts compatible; if changes are needed, add an ADR, backend tests and regenerated OpenAPI.
- The client must authenticate all protected endpoints. Refresh must be serialized.
- Sync must use the documented cursor, revision, idempotency, tombstone and page-size contracts. Acknowledge outbox by operation ID only.
- Never silently drop an entity received during pull.
- Recurring execution must be idempotent; OS background timing cannot be guaranteed uniformly.
- Household privacy must be tested with two independent users/devices.
- Full account deletion is not complete until backend cleanup is truly implemented and tested.

## H. Backend work boundaries

Only modify `/backend` when a concrete API/security/correctness requirement demands it. Keep backend changes small and separately tested. Prioritize verified defects: account deletion cleanup/session lifecycle, idempotency TTL and purge, object hash verification, export job honesty/streaming, PostgreSQL change-log sequencing and tests. Do not bundle a broad backend rewrite with mobile screens.

## I. Mandatory Definition of Done

A milestone is not complete until:
- PRD acceptance criteria for the milestone are met;
- relevant unit/integration/UI/native tests are added and actually run;
- typecheck/lint/build gates for changed code pass, or exact blockers are documented;
- no user changes or legacy source data were lost;
- privacy/security/product invariants still hold;
- API/schema changes include migrations, contract updates and tests;
- documentation/ADRs are up to date;
- `handover-brief-context.md` has a correct resumable state and exact next action.

Do not weaken tests, suppress warnings indiscriminately, fake native test results, or claim a platform is verified if it was not built/tested.

## J. Expected outputs

During execution, create/update as needed:
- `mobile/` — React Native app
- `docs/migration/phase-0-discovery.md`
- `docs/adr/` — architecture decision records
- `docs/migration/` — migration maps, parity matrix, data import plan and release checklist
- `handover-brief-context.md` — always-current agent memory
- `PROJECT_CONTEXT_RN_MIGRATION.md` — update when durable architecture facts change
- existing `README.md`, `Use.md` and API/OpenAPI docs after their claims are verified

Do not modify the old `PROJECT_CONTEXT.md` to claim React Native is implemented until the migration is accepted. Once acceptance is reached, propose a safe archival/update step and preserve the historical Flutter context.

## K. Final response after each agent run

Report:
1. Milestone completed (or partial) and specific scope.
2. Files created/modified/deleted.
3. Tests/builds run with exact pass/fail/skipped results.
4. Agent skills used (or state none were found).
5. Risks/blockers and decisions requiring user input.
6. The exact next action.
7. Confirm `handover-brief-context.md` was updated.

Begin with **Phase 0 — Discovery & baseline only**. Do not create the React Native app until discovery is complete and the compatibility/data migration decisions are documented.

---
