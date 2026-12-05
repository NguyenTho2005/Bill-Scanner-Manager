# BillTracker Migration Parity Matrix (Flutter → React Native Expo + Backend Hardening)

- **Date:** 2026-11-28
- **Scope:** Full replacement of Flutter mobile client (`/bill_tracker/lib`) with React Native / Expo (`/mobile`) + canonical FastAPI backend (`/backend`).
- **Legacy Reference:** `/bill_tracker` preserved untouched as read-only reference.

## 1. Identifiers, Config & Architecture Parity

| Area | Legacy Flutter | React Native (`/mobile`) | Status |
|---|---|---|---|
| Android `applicationId` | `com.billtracker.app` | `com.billtracker.app` (`mobile/app.config.ts`, verified in generated `AndroidManifest`/`build.gradle`) | ✅ Parity |
| iOS `bundleIdentifier` | `com.billtracker.billTracker` | `com.billtracker.billTracker` (`mobile/app.config.ts`) | ✅ Parity |
| Deep link scheme | `billtracker://` | `billtracker` (`mobile/app.config.ts`) | ✅ Parity |
| Money representation | IEEE-754 `double` / SQLite `REAL` | Canonical `DecimalString` (`NUMERIC(18,4)`) + `bigint` 10⁴ scaled arithmetic (`src/core/utils/money.ts`) | ✅ Upgraded (ADR-003) |
| Local DB | Drift v6 (`bill_tracker.sqlite`) | `expo-sqlite` + Drizzle ORM (`src/core/database/schema.ts`, `drizzle/0000_smooth_cerebro.sql`) | ✅ Parity + Upgraded |
| Legacy migration | N/A | `src/core/database/legacy-import.ts` (imports Drift SQLite rows + `bill_tracker_images/`) | ✅ Implemented |
| DI container | `get_it` (`injection_container.dart`) | Async singleton container (`src/core/di/container.ts`) | ✅ Parity |

## 2. Screen & Navigation Parity

| Flutter Screen / Flow | Expo Router Screen (`mobile/app/`) | Notes | Status |
|---|---|---|---|
| Splash / Lock gate | `app/index.tsx`, `app/lock.tsx` | Cold launch & background-resume biometric/PIN gate (`appLockStore.ts`) | ✅ Implemented |
| Setup PIN | `app/setup-pin.tsx` | 4-digit setup + confirm + PBKDF2-HMAC-SHA256 salt/hash in `SecureStore` | ✅ Implemented |
| Bottom Tabs (4 + center `+`) | `app/(tabs)/_layout.tsx` | Feed, Budget, Center Action Sheet (`+`), Reports, Settings + Assistant FAB | ✅ Implemented |
| Home Feed | `app/(tabs)/feed.tsx` | Grid/List toggle, Vietnamese search + natural-language filter (`vietnameseQueryParser.ts`), time/type/category filters, month summary card | ✅ Implemented |
| Manual Transaction Add/Edit | `app/transaction/edit.tsx` | `AmountNumpad`, `CategoryPicker`, date picker, shared household toggle, photo attach | ✅ Implemented |
| Transaction Detail | `app/transaction/[id].tsx` | Full details, photo preview, receipt extraction & line items, duplicate check, delete tombstone | ✅ Implemented |
| Product Snap (Camera AI) | `app/product-snap.tsx` | Camera / gallery + `MlkitImageLabelingAdapter` + `labelToCategoryMapper` + price OCR + duplicate alert | ✅ Implemented |
| Receipt Scan (OCR) | `app/receipt-scan.tsx` | Camera / gallery + `MlkitTextRecognitionAdapter` + `parseVietnameseReceipt` + reviewable line items | ✅ Implemented |
| Budgets + Forecast | `app/(tabs)/budget.tsx`, `app/budget/edit.tsx` | 80/100/120% alerts, personal + shared household visibility, `forecastBudget` projected end-of-period spend | ✅ Implemented |
| Reports & Analytics | `app/(tabs)/reports.tsx` | Monthly/weekly cashflow, income/expense/net KPIs, SVG category breakdown | ✅ Implemented |
| Recurring Transactions | `app/recurring/index.tsx`, `app/recurring/edit.tsx` | Weekly/monthly/custom-day schedules + idempotent `RecurringTransactionExecutor` (`recurring_execution_runs`) | ✅ Implemented |
| Assistant (On-device + Cloud) | `src/features/assistant/presentation/AssistantOverlay.tsx` | 13 Vietnamese NLU intents + conversational expense draft + optional BYO OpenAI/Gemini proxy | ✅ Implemented |
| Households | `app/households.tsx` | Create household, generate/accept `BT-` invite links, shared budget & member management | ✅ Implemented |
| Settings, Security, Cloud Sync & Backup | `app/(tabs)/settings.tsx` | Theme (`system`/`light`/`dark`), PIN/biometric lock, Cloud OIDC/dev auth, sync trigger, media Wi-Fi backup toggle, JSON/CSV export & import | ✅ Implemented |

## 3. Core Services, Security & Sync Parity (Defects Fixed vs Flutter)

| Defect / Feature | Flutter Baseline | React Native / Backend Implementation | Status |
|---|---|---|---|
| Money precision | `double` rounding drift | `src/core/utils/money.ts` (`parseMoney`, `addMoney`, `subMoney`, `percentOfMoney`, `toVnd`) | ✅ Tested (`money.test.ts`) |
| Duplicate refresh race | Unsynchronized `refresh_token` rotation | Single-flight `refreshPromise` mutex in `src/features/auth/data/cloudAuthManager.ts` | ✅ Tested (`securityAndAuth.test.ts`) |
| Plaintext PIN / SharedPrefs | Legacy plaintext fallback / weak storage | `expo-secure-store` + PBKDF2-HMAC-SHA256 (`@noble`/WebCrypto/`expo-crypto` fallback) + wipe on sign-out | ✅ Tested (`securityAndAuth.test.ts`) |
| `SyncOutbox` privacy (`raw_text`) | Synced receipt `raw_text` | `raw_text` stripped from `sync_outbox` payloads in `transactionRepositoryImpl.ts` & `syncEngine.ts` | ✅ Tested (`repositories.test.ts`, `syncAndPrivacy.test.ts`) |
| Sync retry / terminal conflicts | Infinite retry / dropped acks | Atomic SQLite outbox batch, conflict storage in `sync_conflicts`, retry count + backoff, cursor advance only after apply | ✅ Tested (`syncAndPrivacy.test.ts`) |
| Recurring double-execution | Re-ran rules on concurrent/repeat foreground | Unique `recurring_execution_runs` ledger + atomic transaction creation | ✅ Tested (`repositories.test.ts`) |
| Local-first backup/export | JSON/CSV export & ZIP/file backup | `src/core/storage/dataManagementService.ts` (JSON/CSV export, legacy & RN import, wipe all local data) | ✅ Implemented |

## 4. Phase 10 Backend Hardening Parity (`/backend`)

| Backend Item | Baseline Status | Hardened State | Verification |
|---|---|---|---|
| `scripts/export_openapi.py` | Crashed with `PydanticUserError` (`ForwardRef('AssistantChatRequest')`) | Fixed `app/modules/assistant/router.py`, exported 30 endpoints & 37 schemas to `backend/docs/openapi.json` | ✅ Verified |
| `PrivacyService._cleanup_user_data` | Stub (`pass`) sharing request `db` session | Real async deletion of S3 media/exports, DB child cleanup, `AccountDeletionRequest.completed=True` using independent `AsyncSession` via `BackgroundTasks` | ✅ Verified (`test_phase10_hardening.py`) |
| `SyncIdempotency` TTL | Hardcoded `30` days instead of `SYNC_IDEMPOTENCY_TTL_DAYS` (7) | Aligned to `get_settings().SYNC_IDEMPOTENCY_TTL_DAYS` + expires check + `purge_expired_idempotency` | ✅ Verified (`test_phase10_hardening.py`) |
| Cross-tenant PK collision IDOR | Unhandled SQL `IntegrityError` (500) on colliding `entity_id` | Sanitized `SyncConflict` returned without leaking cross-tenant payload or revision | ✅ Verified (`test_phase10_hardening.py`) |
| `/v1/ocr/*` 501 format | FastAPI `detail` wrapper broke `json()["error"]["code"]` | Unified via `AppError(ErrorCode.NOT_IMPLEMENTED, status_code=501)` | ✅ Verified (`test_privacy.py`) |
| `MediaService.complete_upload` size key | Checked only `ContentLength` while `StorageClient` returned `size_bytes` | Accepts both `size_bytes` and `ContentLength` | ✅ Verified (`storage` + `media` tests) |
| Static checks & test suite | `mypy`: 44 errors; `pytest`: 61/76 passed, 71.88% cov | `ruff format`: 0 issues; `ruff check`: 0 issues; `mypy app/`: 0 issues (58 files); `pytest`: **84/84 passed**, **91.54%** coverage | ✅ Verified |

## 5. Verification Gates Summary & Environment Notes

- **Mobile:** `tsc --noEmit` (0 errors), `eslint .` (0 errors/warnings), `jest --runInBand` (10 suites / 33 tests passed), `npx expo-doctor` (20/20 passed), `npx expo prebuild --platform android --no-install --clean` (succeeded; verified `com.billtracker.app`).
- **Backend:** `ruff format --check` (79 files), `ruff check`, `mypy app/` (58 files), `export_openapi.py` (30 endpoints), `pytest --cov=app` (84 passed, 91.54% coverage).
- **Platform notes (not defects):** Full Gradle APK compilation / on-device ML Kit runtime E2E and iOS Xcode archive require Android/macOS device build runners (tracked in `.github/workflows/ci.yml`); Docker daemon / live Postgres container was not running locally so SQLite + async greenlet test harness executed all 84 backend tests.
