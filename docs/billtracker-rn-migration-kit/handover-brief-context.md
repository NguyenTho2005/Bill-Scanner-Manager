# BillTracker — Handover Brief / Context Recovery

> **Mandatory agent memory file.** Update after every bounded step/phase and immediately before context compaction, token-limit handoff or restart. Keep it concise, factual and resumable. Never include credentials, tokens, pre-signed URLs, raw OCR text or private transaction data.

## 0. Current execution state

- **Last updated:** 2026-11-28
- **Current phase:** Phase 11 — Migration verification & handover (COMPLETE)
- **Current step:** All Phases 0–11 executed and verified
- **Status:** Migration complete (JS/TS, Jest, ESLint, Expo Doctor, Expo Android CNG Prebuild, Backend Ruff/Mypy/Pytest/OpenAPI all passing)
- **Active branch / commit:** Root `.git` on `master` (unborn); nested `bill_tracker/.git` on `main` (`b0edd8a`, untouched)
- **Canonical backend:** `/backend`
- **Legacy Flutter reference:** `/bill_tracker` (preserved untouched)
- **React Native target:** `/mobile`
- **Next action:** Device/emulator QA via EAS Dev Build (`expo run:android` / `expo run:ios`), PostgreSQL/MinIO integration test pass in CI (`make test-pg`), and app-store signing configuration.

## 1. Source of truth

1. `docs/billtracker-rn-migration-kit/AGENTS.md`
2. `docs/billtracker-rn-migration-kit/PRD.md`
3. `docs/billtracker-rn-migration-kit/PROJECT_CONTEXT_RN_MIGRATION.md`
4. `docs/migration/phase-0-discovery.md` & `docs/migration/api-contract-snapshot.md`
5. `docs/migration/parity-matrix.md`
6. `docs/adr/001..004`
7. `docs/rn_migration/01_DESIGN_SYSTEM_AND_NAV.md` & `02_SCREENS_AND_COMPONENTS.md`

## 2. Milestone log

### Phase 0 — Discovery & baseline (2026-11-28)
- Audited workspace git topology, app identifiers (`com.billtracker.app`, `com.billtracker.billTracker`), Drift v6 DB (`bill_tracker.sqlite`, media `bill_tracker_images/`), and backend baseline (`ruff` pass, `mypy` 44 errors, `pytest` 61/76 pass at 71.88% coverage).
- Recorded in `docs/migration/phase-0-discovery.md`.

### Phase 1 — Architecture & spikes (2026-11-28)
- Authored `docs/adr/001-react-native-expo-stack.md`, `002-data-migration-and-app-identifiers.md`, `003-money-precision-and-numeric-semantics.md`, `004-on-device-mlkit-and-dev-build-strategy.md`, and `docs/migration/api-contract-snapshot.md`.
- Identified OpenAPI export failure (`ForwardRef('AssistantChatRequest')`) for Phase 10 resolution.

### Phase 2 — Mobile foundation (2026-11-28)
- Scaffolded `/mobile` (`expo@~58.1.0`, `react@19.3.0`, `react-native@0.88.1`, `typescript@~6.0.3`, `expo-router`, `expo-sqlite`, `drizzle-orm`, `zustand`, `zod`, `@infinitered/react-native-mlkit-*`).
- Configured `mobile/app.config.ts`, `tsconfig.json` (strict), `eslint.config.js` (ESLint 9.39.5), `jest.config.js`, `drizzle.config.ts`, `.env.example`, `.github/workflows/ci.yml`, theme tokens, `AppFailure`, `money.ts` (`bigint` `NUMERIC(18,4)`), `date.ts`, `vietnameseText.ts`.

### Phase 3 — Domain & local database (2026-11-28)
- Built Drizzle schema (`src/core/database/schema.ts`), initial SQL migration (`mobile/drizzle/0000_smooth_cerebro.sql`), seed categories, legacy Drift importer (`legacy-import.ts`), and `DrizzleCategoryRepository`, `DrizzleTransactionRepository`, `DrizzleBudgetRepository`, `DrizzleReportRepository`, `DrizzleRecurringRepository`, `RecurringTransactionExecutor` (idempotent `recurring_execution_runs`), `DuplicateDetector`, `VietnameseTransactionQueryParser`, and `forecastBudget`.

### Phases 4–9 — Mobile UI, AI, Assistant, Security, Sync & Households (2026-11-28)
- Implemented core shared components (`CategoryIcon`, `AmountNumpad`, `CategoryPicker`, `ActionBottomSheet`), all 4 tabs (`feed`, `budget`, `reports`, `settings`), transaction add/edit/detail, Product Snap & Receipt Scan (`MlkitImageLabelingAdapter`, `MlkitTextRecognitionAdapter`, `labelToCategoryMapper`, `priceTextExtractor`, `vietnameseReceiptParser`), Recurring screens, Households screen, Lock & Setup PIN screens, `AssistantOverlay` (13 Vietnamese NLU intents + BYO cloud LLM), `LocalSecurityService` (PBKDF2 + SecureStore + biometric lock), `CloudAuthManager` (single-flight refresh), `SyncEngine` (no `raw_text` in outbox), `MediaBackupService`, `DataManagementService` (JSON/CSV), and `NotificationService`.

### Phase 10 — Backend hardening & privacy (`/backend`, 2026-11-28)
- Fixed OpenAPI export (`app/modules/assistant/router.py`), generated `backend/docs/openapi.json` (30 endpoints, 37 schemas).
- Implemented real async deletion cleanup (`PrivacyService._cleanup_user_data` via FastAPI `BackgroundTasks` + independent `AsyncSession`, S3 media/export cleanup, `AccountDeletionRequest` tracking).
- Aligned `SyncIdempotency` TTL to `SYNC_IDEMPOTENCY_TTL_DAYS` (7), added expired idempotency cleanup, fixed cross-tenant PK collision IDOR handling (`sync/conflict.py`), aligned budget period defaults in `entity_serializer.py`, aligned `/v1/ocr/*` 501 `AppError` envelope, fixed `MediaService.complete_upload` metadata size key (`size_bytes` + `ContentLength`), added `aiosqlite` to `pyproject.toml` `[project.optional-dependencies].dev`, updated stale Flutter references in `backend/README.md`, and eliminated all 44 `mypy` errors and all 15 baseline `pytest` failures.

### Phase 11 — Verification & Parity Docs (2026-11-28)
- Verified `npx expo-doctor` (20/20), `npx expo prebuild --platform android --no-install --clean` (`applicationId 'com.billtracker.app'`), `tsc --noEmit`, `eslint .`, `jest --runInBand` (10 suites / 33 tests), and backend `ruff format --check`, `ruff check`, `mypy app/` (58 files), and `pytest --cov=app` (84 passed, 91.54% coverage).
- Authored `docs/migration/parity-matrix.md`.

## 3. Skills used
- `mobile-developer`, `mobile-security-coder`, `database-architect`, `backend-security-coder`, `backend-architect`.
- **Security hygiene:** No secrets, tokens, pre-signed URLs, raw OCR text, or private transaction payloads were committed or logged in docs.
