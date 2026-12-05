# Phase 0 — Discovery & Baseline Report

- **Date:** 2026-11-28
- **Status:** Complete
- **Scope:** Read-only repository, git, toolchain, identifiers, database/media layout, feature inventory, baseline test/lint/typecheck verification, and npm package compatibility check. No source code was modified or deleted.

---

## 1. Repository & Git Topology

| Item | Finding |
|---|---|
| Root repo (`/media/tho/NEW DATA1/BillTracker/.git`) | Branch `master` with **no commits yet**; most files staged (`A`), `PROJECT_CONTEXT.md` & `bill_tracker` (`AM`), plus untracked `Use.md`, `demo.sh`, `docs/billtracker-rn-migration-kit/`, `docs/rn_migration/`. |
| Nested Flutter repo (`bill_tracker/.git`) | Branch `main...origin/main` (`https://github.com/NguyenTho2005/Bill-Scanner-Manager.git`), HEAD `b0edd8a` (`feat: add one-command demo launcher (demo.sh) and document it in Use.md`), untracked `.flutter-plugins-dependencies`. |
| Canonical backend (`/backend`) | Active FastAPI service (58 Python files, 17 integration test files, Alembic `0001`–`0004`). |
| Duplicate backend (`bill_tracker/backend/`) | `diff -rq backend bill_tracker/backend` (excluding `.venv`, caches, `.env`) returned **0 differences**. Keep untouched until dedicated cleanup milestone. |
| Existing RN design docs (`docs/rn_migration/`) | Contains `01_DESIGN_SYSTEM_AND_NAV.md` (321 lines) and `02_SCREENS_AND_COMPONENTS.md` (462 lines) mapping Flutter tokens/navigation/screens/API endpoints to React Native TypeScript. |
| Target `mobile/` directory | Does **not** exist yet (`No such file or directory`). Safe to create in Phase 2 after Phase 1 ADRs. |

---

## 2. App Identifiers, Local Database & Media Layout

| Item | Verified Source Value | Source File |
|---|---|---|
| Android `applicationId` | `com.billtracker.app` (`namespace = "com.billtracker.bill_tracker"`, `minSdk = 24`) | `bill_tracker/android/app/build.gradle.kts` |
| iOS `PRODUCT_BUNDLE_IDENTIFIER` | `com.billtracker.billTracker` (`IPHONEOS_DEPLOYMENT_TARGET = 15.0`) | `bill_tracker/ios/Runner.xcodeproj/project.pbxproj` |
| Flutter Drift DB | `schemaVersion = 6`, `dbName = 'bill_tracker'`, file `getApplicationDocumentsDirectory()/bill_tracker.sqlite` | `bill_tracker/lib/core/database/database_connection.dart`, `app_database.dart`, `data_management_service.dart` |
| Flutter media layout | `getApplicationDocumentsDirectory()/bill_tracker_images/` (`{prefix}_{ulid}.jpg`, `{prefix}_{ulid}_thumb.jpg`, optional `{prefix}_{ulid}_orig.jpg`) | `bill_tracker/lib/core/storage/local_image_storage_service.dart` |
| Distribution / user data status | Release build uses `signingConfigs.getByName("debug")`; `main.dart` hardcodes `Env.dev`; no store release configuration found. | `bill_tracker/android/app/build.gradle.kts`, `bill_tracker/lib/main.dart` |
| System categories | 10 seeded IDs: `food_drinks`, `transport`, `shopping`, `entertainment`, `health`, `education`, `bills`, `work`, `travel`, `other` | `bill_tracker/lib/core/database/app_database.dart` |

---

## 3. Environment & Toolchain Baseline

| Tool | Status / Version | Notes |
|---|---|---|
| Node.js / npm | `v24.20.0` / `11.19.0` | Ready for Expo SDK 58 / React Native 0.88 |
| Python | `3.12.3` (`backend/.venv` present) | Ready for FastAPI tests & checks |
| OpenJDK | `21.0.12.1` | Available for Android Gradle builds |
| Android SDK | `/home/tho/Android/Sdk` present (`build-tools`, `cmdline-tools`, `ndk`, `platforms`, `platform-tools`, `emulator`) | `adb` daemon blocked in sandbox (`/home/tho/.android` read-only) |
| Flutter / Dart | **Not installed** (`/home/tho/development/flutter/bin` missing) | Cannot run `flutter analyze` / `flutter test` locally; historical baseline (`docs/baseline-status.md`, 2026-11-25) recorded 0 issues, 163/163 passed |
| Docker | Socket unavailable in sandbox (`/var/run/docker.sock` missing) | Cannot run `make up` / `make test-pg` inside sandbox |

---

## 4. Verified Command Outputs (Baseline 2026-11-28)

### Backend (`/backend` via `.venv`)
- `ruff check app/ tests/ scripts/` → **Exit 0** (`All checks passed!`)
- `ruff format --check app/ tests/ scripts/` → **Exit 0** (`78 files already formatted`)
- `mypy app/` → **Exit 1** (`Found 44 errors in 15 files (checked 58 source files)`)
  - Key areas: `ocr/interface.py`, `db/models/ai.py`, `sync/schemas.py`, `config.py`, `media/storage.py`, `core/errors.py`, `sync/entity_serializer.py`, `privacy/service.py`, `core/security.py`, `middleware.py`, `dependencies.py`, `auth/service.py`, routers (`privacy`, `media`, `auth`).
- `.venv/bin/python -m pytest -v --tb=short` (with coverage in `make test`) → **61 passed, 15 failed** (76 collected; total coverage `71.88% < 80%`)
  - `test_assistant.py` (7 failures): `ConnectionRefusedError` to `127.0.0.1:5432` (does not override `get_db` with test SQLite fixture).
  - `test_b5_sync_after_media_complete.py` (1) & `test_c1_persistence_repro.py` (2): `_FakeStorage.generate_upload_url() got an unexpected keyword argument 'expires'`.
  - `test_idor.py::test_transaction_idor` (1): `UNIQUE constraint failed: transactions.id` (`tx_idor_target`).
  - `test_privacy.py::test_ocr_endpoints_return_501` (1): `KeyError: 'error'`.
  - `test_sync_pull.py` (1) & `test_sync_two_devices.py` (1): `AssertionError: assert '30000.0000' == 30000` / `'55000.0000' == 55000` (backend serializes `NUMERIC(18,4)` as canonical decimal string; old test asserts int).
  - `test_sync_two_devices.py::test_conflict_payload_contains_server_state` (1): `NOT NULL constraint failed: budgets.period_start`.

### Flutter (`/bill_tracker`)
- Not executed locally because `flutter` binary is absent from this environment.

---

## 5. Package Compatibility Snapshot (npm registry, 2026-11-28)

| Package | Registry Version | Notes |
|---|---|---|
| `expo` | `58.1.0` (`latest`), `58.0.11` (`next`) | Matches proposed Expo SDK 58 baseline |
| `react-native` | `0.88.1` (`latest`) | Matches proposed RN 0.88 baseline |
| `expo-sqlite` | `58.0.18` | Matches SDK 58 |
| `drizzle-orm` | `0.45.4` | Active Drizzle ORM release |
| `@infinitered/react-native-mlkit-text-recognition` | `5.0.1` | MIT, `peerDependencies: expo *, react *, react-native *`; needs Expo dev build + Vietnamese OCR spike |
| `@infinitered/react-native-mlkit-image-labeling` | `5.0.0` | MIT, `peerDependencies: expo *, react *, react-native *`; needs Expo dev build spike |

---

## 6. Verified Inventory & Defect Checklist

### Flutter screens/features verified in `bill_tracker/lib/`
- **Core:** `ai/` (ML Kit OCR, price OCR, product classifier, `VietnameseReceiptParser`, `LabelToCategoryMapper`), `database/` (12 Drift tables, v1–v6 migrations), `security/` (`LocalSecurityService` with weak 32-bit salted hash), `storage/` (`LocalImageStorageService`, `DataManagementService` JSON/CSV), `utils/` (`VietnameseTextUtils`), `router/`, `theme/`, `notifications/`.
- **Features:** `auth` (`LockScreen`), `feed` (`VisualFeedScreen`, `FeedStatsHeader`, `FeedFilterBar`, `PhotoGridView`), `transaction` (`CreateEditTransactionScreen`, `TransactionDetailScreen`, `AmountNumpad`, `CategoryPicker`, `DuplicateDetector`, `VietnameseTransactionQueryParser`, `RecurringTransactionScreen`, `RecurringRuleEditScreen`, unwired `SyncWorker`/`SyncRepositoryImpl`), `product_snap`, `receipt_scan`, `budget`, `households` (local fallback, API client unwired), `reports` (orphaned `ReportPdfService`), `settings`, `assistant` (13 local intents, draft parser, OpenAI/Gemini BYO key).

### Confirmed defects to address during migration (not port)
- **Sync:** `SyncWorker` stores `updated_at` instead of `bootstrap_cursor`; `SyncRepositoryImpl._applyChange` ignores `receipt_extraction`/`receipt_line_item`/`ai_inference` and drops sync cols on category/budget/media; `flushOutbox` orders `createdAt DESC` and deletes by `entityId` instead of `operation_id`; `SyncApiClient` omits `Authorization` header; `deleteTransaction` hard-deletes locally instead of tombstone.
- **Mobile wiring/security:** Weak 32-bit PIN hash; `RecurringTransactionService.checkAndRunDueRules()` never called; `ReportPdfService` orphaned; `Routes.recurringRules` prefix mismatch; `SettingsScreen` PIN reset redirects back to `/feed`; `main.dart` hardcodes `Env.dev`.
- **Backend verified defects:** `PrivacyService._cleanup_user_data` is `pass` and scheduled via `asyncio.create_task(self._cleanup_user_data(db, user_id))` sharing request `AsyncSession`; `PrivacyService.request_export` loads all rows into memory synchronously; `SyncService.push` hardcodes `expires_at = now + 30 days` ignoring `SYNC_IDEMPOTENCY_TTL_DAYS=7`; `ChangeLog.sequence` falls back to `max+1` when `None`; 44 `mypy` errors and 15 failing baseline tests.

---

## 7. Skills Checked

- `.agents/skills/mobile-developer/SKILL.md` — read and used for RN/Expo New Architecture, clean layering, offline sync, and security patterns.
- `.agents/skills/mobile-security-coder/SKILL.md` — read and used for SecureStore/keychain, PIN/biometrics, HTTPS, and log redaction rules.
- No `expo-sqlite` skill is currently installed in `.agents/skills/` or user home skill directories; will follow official Expo SDK 58 + Drizzle documentation and verify with automated tests.

---

## 8. Recommended ADRs for Phase 1

1. **ADR-001:** Expo SDK 58 + React Native 0.88 + Expo Router + `expo-sqlite` / Drizzle ORM + Zustand (transient UI only).
2. **ADR-002:** Data Migration & Identifiers (`com.billtracker.app` Android, `com.billtracker.billTracker` iOS; JSON/CSV export-import + documented Drift v6 migration mapping given no store release).
3. **ADR-003:** Money Representation (`NUMERIC(18,4)` canonical decimal strings in DB/domain/API + exact integer/BigInt decimal arithmetic helper, formatted with `toVnd()`).
4. **ADR-004:** On-Device ML Kit Adapter Strategy (`@infinitered/react-native-mlkit-*` behind domain interfaces with graceful manual fallback and Expo Development Build requirement).
