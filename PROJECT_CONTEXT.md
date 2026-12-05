# BillTracker — Project Context / LLM Knowledge Base

> **Purpose:** single dense system prompt / knowledge base for web LLMs (Gemini, Claude, ChatGPT).
> **Generated:** 2026-12-02 by full fresh scan + Expo Go migration of the codebase (backend + Flutter ref + RN mobile + docs + git + CI). **Verification executed this pass:** backend `pytest` 91 passed / ruff+format+mypy clean / OpenAPI export OK (32 endpoints, 42 schemas); mobile `tsc` clean / `eslint` clean / jest 14 suites 50 passed / `expo-doctor` 20/20 / `expo export --platform ios` OK (1753 modules). §4.5 is the verification path.
> **Canonical roots:** `backend/` = FastAPI cloud API (source of truth); `mobile/` = **new React Native/Expo target app (primary mobile)**: `bill_tracker/` = legacy Flutter app (kept read-only as reference); `docs/` = ADRs + migration kit.
> **Secrets:** every credential below is `<REDACTED>` or described, never copied. `.env` files are gitignored.
> **Migration state:** Flutter → React Native migration **complete/accepted** (Phases 0–11 done 2026-11-28); ADR-001..004 ratified; `mobile/` is the active target, backend unchanged.

| At a glance | Value |
|---|---|
| Product | Local-first visual expense tracker + receipt scanner (Vietnamese market, VND); photos instead of forms |
| Mobile (new) | Expo SDK 58.1 / RN 0.88.1 / React 19.3 / TS strict; expo-router; expo-sqlite + Drizzle ORM; zustand + zod; **100% Expo Go compatible** (`expo-camera` VietQR, offline Multi-Expense, opt-in Cloud Vision AI) |
| Mobile (legacy, ref) | Flutter, Riverpod + GoRouter + GetIt, Drift/SQLite, `google_mlkit_*` |
| Backend | Python 3.12, FastAPI modular monolith, PostgreSQL 16, MinIO/S3, Alembic, PyJWT RS256 |
| Default mode | Fully offline; cloud sync + cloud LLM are explicit per-capability opt-ins |
| Sync model | Push/pull by monotonic cursor (`seq_%018d`), revision + tombstone, idempotent ops, server-wins conflicts |
| Money | Canonical `DecimalString` `NUMERIC(18,4)` ↔ SQLite TEXT; `bigint` 10⁴ scaled arithmetic (ADR-003); no JS float |
| Code size | Mobile ~14.7k TS/TSX; backend 58 py files ~4.8k; Flutter 134 dart ~34.5k (incl. generated) |
| Tests | Mobile 10 Jest suites; backend 17 integration/unit files; CI runs both |

---

# 1. Project Overview

## 1.1 Product & core goal

BillTracker answers “what did I spend money on?” with **photos instead of forms**. A user photographs a product or receipt, AI proposes a category/amount, the user confirms in seconds, and the expense appears in a visual timeline, budgets and reports.

**Product principles (non-negotiable):**
1. **Offline-first** — SQLite is the source of truth for UI reads/writes; the server is only an optional replica.
2. **Privacy by default** — no account, no bank linking, no upload unless the user opts in per capability (sync / media / original photos / cloud AI).
3. **AI assists, never overwrites** — user-edited fields stay authoritative; low-confidence OCR is flagged for review.
4. **Least data** — default backup is compressed image + thumbnail; raw OCR text never leaves the device.
5. **Server never trusts client identity** — `user_id` always comes from the verified JWT, never from a request body.

**KPI (from `PRD.md`):** median time-to-log `< 5 s`; category top-1 accuracy `≥ 80 %`; receipt total after review `≥ 90 %`; merchant/date/total recognition `≥ 80 %`. Backend SLO: push p95 `< 500 ms` (≤100 ops), pull p95 `< 700 ms` (200 changes).

## 1.2 Core workflows (input → output)

### A. Product Snap
```
camera/gallery image
  → compress ≤2048 px + 200×200 thumbnail (JPEG)
  → opt-in CloudVisionAdapter (if capability.cloud_ocr_enabled = true; backend /v1/ocr/classify-product or BYO key)
  → LabelToCategoryMapper (top label → category, conf ≥0.65)
  → user picks category / edits amount / note / merchant
  → save: Transaction(source=product_snap) + TransactionMedia persist
          + ai_inferences row (local audit) + sync_outbox upsert
  → budget alert check (80/100/120 %)
```
Offline / Cloud Vision disabled → graceful fallback to manual entry (100% Expo Go, never silent cloud OCR).

### B. Receipt Scan
```
receipt image → opt-in CloudVisionAdapter (if capability.cloud_ocr_enabled = true) → VietnameseReceiptParser
  → merchant, date, total, subtotal, tax, payment_method, line items, per-field confidence
  → review screen: editable fields + editable line items
  → requiresReview = total missing OR totalConfidence < 0.70
  → save: receipt_extractions + receipt_line_items (replace) + outbox; raw_text stays local-only
```

### C. Manual entry
Numpad + category + date + note → `Transaction(source=manual)` → outbox upsert.

### D. Read / analyze
Visual Feed (photo grid + day grouping, filters, search, stats), Reports (monthly aggregates, category donut, 6-month trend, top expenses; `forecastBudget`), Budget (per-category limits, progress, forecast, local notifications at 80/100/120 % once per cycle), Recurring rules (daily/weekly/monthly; **executor wired** — runs on app start + AppState foreground).

### E. Assistant (floating bubble)
Vietnamese NLU (13 intents incl. `create_transaction`, `support`) → `AssistantEngine` answers from SQLite (exact, offline); unknown + cloud enabled → OpenAI-compatible/Gemini with user's own key (BYO, stored in SecureStore); `"cà phê 45k hôm qua"` → `TransactionDraft` → confirmed expense.

### F. Household / shared budgets
Local mode: cached `household_members`, shared budgets, `is_shared` transactions. Cloud mode via `/v1/households/*`. A transaction is visible to other members **only** when `is_shared = true`.

### G. Cloud backup & sync (opt-in, P1)
```
local mutation (same DB transaction) → sync_outbox(op_id=ULID, entity_type, entity_id, upsert|delete, base_revision, payload)
  → POST /v1/sync/push (≤100, FIFO; ack by operation_id) → acks {id,revision} | conflicts {server_payload, hint=server_wins}
  → fresh device: GET /v1/sync/bootstrap (paged ≤100, stores bootstrap_cursor)
  → then GET /v1/sync/pull?cursor=seq_… (≤200) until has_more=false
  → apply changes + revision/deleted_at/sync_state atomically; store server_cursor in same tx
```
Deletes are tombstones; a tombstone beats an older upsert.

## 1.3 Tech stack (exact versions)

### Mobile target — `mobile/package.json` (verified)
| Area | Package / version |
|---|---|
| Runtime | Expo `~58.1.0`, React Native `0.88.1`, React / react-dom `19.3.0`, react-native-web `^0.21.4` |
| Lang | TypeScript `~6.0.3` strict (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`) |
| Router | `expo-router ~58.0.33` (file routes `mobile/app/`, typed routes on) |
| DB | `expo-sqlite ~58.0.18`, `drizzle-orm ^0.45.4`, `drizzle-kit ^0.31.11` (SQL migration `drizzle/0000_smooth_cerebro.sql`) |
| State | `zustand ^5.1.0` (UI/session only), `zod ^4.6.7` (env validation) |
| Security | `expo-secure-store`, `expo-local-authentication`, `expo-crypto` (SHA-256 PIN KDF) |
| Media/device | `expo-camera` (QR scan), `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-notifications`, `expo-haptics` |
| Vision / QR / NLP | Offline EMVCo `vietQrParser` + `multiExpenseParser` + `categoryMatcher` (pure TS); opt-in `CloudVisionClient` (`capability.cloud_ocr_enabled`, default `false`); **no native ML Kit / CNG prebuild required (100% Expo Go)** |
| UI | `@expo/vector-icons ^15.0.2` (MaterialIcons), `@expo-google-fonts/inter ^0.4.2`, `react-native-svg 15.16.0`, `react-native-safe-area-context`, `@react-native-community/datetimepicker 9.2.1` |
| Routing/nav deps | `react-native-screens`, `react-native-gesture-handler`, `react-native-reanimated 4.7.1`, `react-native-worklets 0.13.0` |
| Utils | `ulid ^3.0.2` |
| Test/lint | `jest ^30.5.2`, `jest-expo ^58.0.16`, `@testing-library/react-native ^14.1.0`, `better-sqlite3 ^13.2.0` (repo tests), `eslint ^9.39.5` + `eslint-config-expo ^58.0.4`, TypeScript `tsc --noEmit` |
| Platform IDs | Android `com.billtracker.app` (minSdk via CNG), iOS `com.billtracker.billTracker`, deep-link scheme `billtracker`, portrait-only |
| DB filename | `billtracker_rn.sqlite` (fresh); legacy import from Flutter `bill_tracker.sqlite` via `legacy-import.ts` |

### Backend — `backend/pyproject.toml` (verified)
| Area | Package / version |
|---|---|
| Runtime | Python `>=3.12` (Docker `python:3.12-slim`, non-root uid 1001) |
| Web | `fastapi==0.115.6`, `uvicorn[standard]==0.32.1`, `python-multipart==0.0.18` |
| DB | `sqlalchemy[asyncio]==2.0.36`, `asyncpg==0.30.0`, `alembic==1.14.0` |
| Validation | `pydantic==2.10.4`, `pydantic-settings==2.7.0`, `email-validator==2.2.0` |
| Auth | `PyJWT==2.10.1`, `cryptography==44.0.0`, `passlib[bcrypt]==1.7.4`, `jwcrypto==1.5.6` (OIDC JWKS) |
| Storage | `aiobotocore==2.15.2`, `boto3==1.35.36` |
| Ops | `structlog==24.4.0`, `slowapi==0.1.9` (in-process rate limit) |
| Utils | `python-ulid==3.0.0`, `python-dotenv==1.0.1` |
| Dev | `pytest==8.3.4`, `pytest-asyncio==0.24.0`, `pytest-cov==6.0.0`, `asgi-lifespan==2.1.0`, `factory-boy==3.3.1`, `faker==33.1.0`, `mypy==1.14.1` (strict), `ruff==0.8.6`, `moto[s3]==5.0.22`. Tests also pull `aiosqlite>=0.20.0` (declared dev dep; SQLite shim harness). |
| Migrations | Alembic `0001_initial_schema → 0002_domain_tables → 0003_households_and_sharing → 0004_category_color_bigint` |

### Legacy Flutter — `bill_tracker/pubspec.yaml` (reference only)
Dart `>=3.6 <4.0` (lockfile Flutter ≥3.44/Dart ≥3.12), `flutter_riverpod ^2.6.1`, `go_router ^14.6.2`, `get_it ^8.0.3`, `drift ^2.28.2` + `drift_flutter`, `google_mlkit_text_recognition ^0.15.0`, `google_mlkit_image_labeling ^0.14.2`, `flutter_secure_storage ^9.2.4`, `local_auth ^2.3.0`, `flutter_local_notifications ^18.0.1`, `fl_chart ^0.70.2`, `pdf ^3.13.1`, `image_picker ^1.1.2`. Drift `schemaVersion = 6` (12 tables). Android minSdk 24 / iOS 15.0, locale `vi` only, portrait-only.

> **Doc drift (legacy):** README files still mention `python-jose`/`aioboto3` (code uses PyJWT/aiobotocore) and describe the Flutter app as the mobile client; treat `PROJECT_CONTEXT.md` + `docs/migration/parity-matrix.md` as authoritative.

## 1.4 External services, ports, configuration

| Port | Service | Notes |
|---|---|---|
| 8000 | FastAPI | `http://localhost:8000`, `/docs` dev-only |
| 5432 | PostgreSQL 16 | dev DB user/db `billtracker`, password `<REDACTED>` |
| 5433 | PostgreSQL test | only with `make test-pg` |
| 9000 | MinIO S3 API | private bucket `billtracker-media` |
| 9001 | MinIO console | local admin UI |

| External dependency | Used by | Required? |
|---|---|---|
| Google OIDC (`accounts.google.com`) | `POST /v1/auth/exchange` provider `google` | Prod login only |
| Apple OIDC (`appleid.apple.com`) | provider `apple` | Prod login only |
| S3-compatible storage | media upload/download, data export | Media/export only |
| OpenAI-compatible API or Gemini | mobile assistant & Cloud Vision AI (opt-in / BYO key) + server proxy `/v1/assistant/chat`, `/v1/ocr/*` | Optional |

**Backend env** (`backend/app/config.py` + `.env.example`; values `<REDACTED>`):
- App: `ENVIRONMENT` (`development|staging|production`), `LOG_LEVEL`, `APP_VERSION`.
- DB: `DATABASE_URL` (`postgresql+asyncpg://…`).
- JWT: `JWT_ALGORITHM=RS256`, `JWT_PRIVATE_KEY_PEM`/`JWT_PUBLIC_KEY_PEM` or `*_PATH`, `ACCESS_TOKEN_EXPIRE_MINUTES=15`, `REFRESH_TOKEN_EXPIRE_DAYS=90`.
- Dev auth: `DEV_AUTH_ENABLED` (ephemeral RSA at startup, prod-in-dev raises), `DEV_AUTH_MOCK_ISSUER`.
- OIDC: `APPLE_CLIENT_ID`/`TEAM_ID`/`KEY_ID`/`PRIVATE_KEY_PATH`, `GOOGLE_CLIENT_ID`.
- Storage: `S3_ENDPOINT`/`S3_PUBLIC_ENDPOINT`/`S3_BUCKET`/`S3_REGION`/`S3_ACCESS_KEY`/`S3_SECRET_KEY`, `S3_UPLOAD_URL_TTL=900`, `S3_DOWNLOAD_URL_TTL=300`.
- Media limits: original 20 MB, compressed 5 MB, thumbnail 200 KB, quota 2 GB/user.
- Sync: `SYNC_MAX_PUSH_OPS=100`, `SYNC_MAX_PULL_LIMIT=200`, `SYNC_IDEMPOTENCY_TTL_DAYS=7` (aligned; per-push expiry delete + `purge_expired_idempotency` wired).
- Lifecycle: `ACCOUNT_DELETION_GRACE_DAYS=30`, `EXPORT_DOWNLOAD_URL_TTL=86400`.
- Assistant proxy: `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL=gpt-4o-mini`, `LLM_TIMEOUT_SECONDS=30`, `LLM_TEMPERATURE=0.3`.
- Rate limits: `RATE_LIMIT_ENABLED`, `RATE_LIMIT_AUTH_PER_MIN=10`, `RATE_LIMIT_SYNC_PUSH_PER_MIN=30`, `RATE_LIMIT_SYNC_PULL_PER_MIN=60`, `RATE_LIMIT_ASSISTANT_PER_MIN=10`.
- Unused: `SECRET_KEY` present in Compose/.env.example but not read by `Settings`.

**Mobile env** (`mobile/.env.example`; no secrets): `EXPO_PUBLIC_APP_ENV` (`development|staging|production`, zod-validated), `EXPO_PUBLIC_API_BASE_URL` (nullable → pure offline; **https enforced in production**, localhost refused in prod), `EXPO_PUBLIC_GOOGLE_CLIENT_ID`, `EXPO_PUBLIC_APPLE_CLIENT_ID`.

---

# 2. Directory Structure

Trimmed tree (excludes `node_modules`, `.git`, `.venv`, `build`/`dist`; 1-line annotations):

```
BillTracker/
├── PROJECT_CONTEXT.md          # this file (LLM knowledge base)
├── README.md / PRD.md / PRD_BACKEND.md / Use.md   # product & backend PRD, runbook (legacy-oriented)
├── start-expo-demo.sh          # one-command Expo Go demo launcher (Cloudflare Quick Tunnel or --lan, dynamic S3_PUBLIC_ENDPOINT + Docker + migrate/seed + expo start --go)
├── demo-qr-samples.html        # printable/screen VietQR EMVCo samples (Highlands, WinMart+, Petrolimex, MB Bank static)
├── .github/workflows/ci.yml    # CI: mobile (tsc+eslint+jest+expo-doctor, node 24) + backend (make check + pytest)
│
├── backend/                    # CANONICAL FastAPI service (never duplicate it)
│   ├── app/
│   │   ├── main.py             # app factory: middleware, routers under /v1, error handler
│   │   ├── config.py           # pydantic-settings, JWT key resolution, prod guards
│   │   ├── dependencies.py     # auth/device deps, storage dep, recent-auth guard
│   │   ├── middleware.py       # request ID (X-Request-ID), timing, security headers, CORS
│   │   ├── core/               # errors.py (AppError+trace+TOCTOU), security.py (JWT,ref rotation,cursor,ULID),
│   │   │                       #   rate_limit.py (slowapi key ip:user), logging.py (structlog contextvars)
│   │   ├── db/                 # base.py, session.py, models/ (user, auth, device, refresh, household, media,
│   │   │                       #   receipt, sync, budget, category, transaction, account, ai)
│   │   └── modules/            # bounded contexts: auth, sync, media, households, privacy, assistant, ocr, health
│   ├── migrations/versions/    # Alembic 0001–0004
│   ├── scripts/                # seed_dev.py, export_openapi.py
│   ├── tests/                  # unit + integration (auth, IDOR, sync, media, privacy, households)
│   ├── docker-compose.yml      # api + postgres + minio + minio-setup
│   ├── Dockerfile · Makefile · alembic.ini · pyproject.toml · .env.example
│   └── .env                    # gitignored (<REDACTED>)
│
├── mobile/                     # NEW React Native / Expo target app (primary)
│   ├── app/                    # expo-router file routes
│   │   ├── _layout.tsx         # root: fonts, theme, app-lock (PIN/biometric), recurring executor on start/resume
│   │   ├── index.tsx · lock.tsx · setup-pin.tsx · households.tsx
│   │   ├── qr-scan.tsx · multi-expense.tsx              # offline VietQR camera scanner · batch NL expense entry
│   │   ├── product-snap.tsx · receipt-scan.tsx          # camera→opt-in Cloud Vision AI→review→save (offline fallback)
│   │   ├── transaction/edit.tsx · transaction/[id].tsx   # create/edit/detail
│   │   ├── budget/edit.tsx · recurring/index.tsx · recurring/edit.tsx
│   │   └── (tabs)/             # feed · budget · reports · settings (design tokens, 4-tab shell)
│   ├── src/
│   │   ├── core/
│   │   │   ├── config/env.ts   # zod EXPO_PUBLIC_* config, https enforcement
│   │   │   ├── database/       # schema.ts (13 Drizzle tables), client.ts (open+migrate+seed),
│   │   │   │                   #   seed.ts (10 system categories), legacy-import.ts (Drift v6 importer)
│   │   │   ├── di/container.ts # async DI singleton; wires all repos + syncEngine + authManager + recurringExecutor
│   │   │   ├── errors/         # AppFailure (typed FailureCode) + toAppFailure
│   │   │   ├── security/       # securityService.ts (SecureStore PIN KDF + biometrics), appLockStore.ts (zustand)
│   │   │   ├── storage/        # imageStorageService (compress/thumb), dataManagementService (JSON/CSV export/import)
│   │   │   ├── notifications/  # ExpoNotificationService (budget/recurring alerts)
│   │   │   ├── theme/          # tokens + ThemeProvider (light/dark/system, Inter)
│   │   │   ├── ai/             # ports.ts, cloudVisionAdapter.ts (opt-in backend/BYO OpenAI/Gemini),
│   │   │   │                   #   vietnameseReceiptParser.ts, priceTextExtractor.ts, labelToCategoryMapper.ts (pure TS)
│   │   │   ├── utils/          # money.ts (DecimalString/bigint), id.ts (ULID), date.ts, vietnameseText.ts
│   │   │   └── ...
│   │   ├── features/           # per feature: domain/ + data/ (presentation lives in app/ screens)
│   │   │   ├── transaction/    # domain entities/repos, vietQrParser.ts, multiExpenseParser.ts, categoryMatcher.ts,
│   │   │   │                   #   recurringSchedule.ts, duplicateDetector.ts, vietnameseQueryParser.ts; data/:
│   │   │   │                   #   transactionRepositoryImpl.ts (tombstone deletes, atomic tx+outbox, batch create),
│   │   │   │                   #   mediaBackupService.ts, syncEngine.ts (DurableSyncEngine), recurringRepositoryImpl.ts
│   │   │   ├── auth/           # data/cloudAuthManager.ts (login/refresh/single-flight, authenticatedFetch)
│   │   │   ├── budget/         # domain/budgetForecaster.ts; data/budgetRepositoryImpl.ts (alerts → notifier)
│   │   │   ├── reports/        # data/reportRepositoryImpl.ts (aggregates, trends, top expenses)
│   │   │   ├── households/     # data/householdRepositoryImpl.ts (local cache + cloud via auth)
│   │   │   ├── receipt-scan/   # domain entities + parser contract
│   │   │   ├── assistant/      # domain/assistantNlu.ts (13 intents), assistantEngine.ts, assistant overlay UI
│   │   ├── shared/components/  # reusable UI (numpad, cards, etc.)
│   │   ├── test/               # jest-expo shared test config
│   │   └── types/
│   ├── drizzle/                # 0000_smooth_cerebro.sql + migrations.js (SQLite migration bundle)
│   ├── package.json · tsconfig.json · jest.config.js · eslint.config.js · app.config.ts · .env.example
│   └── assets/
│
├── bill_tracker/               # LEGACY Flutter app (nested git repo, READ-ONLY reference; duplicate backend/ removed)
│   ├── lib/                    # core/ (ai, database/Drift, di, router, security, storage, theme, utils),
│   │                           #   features/ (assistant, auth, budget, feed, households, product_snap,
│   │                           #   receipt_scan, reports, settings, transaction), l10n/ (vi)
│   └── test/ · android/ · ios/ · assets/ · pubspec.yaml
│
└── docs/
    ├── adr/                    # 001 RN/Expo stack · 002 identifiers + Drift v6 importer ·
    │                           #   003 money precision · 004 ML Kit dev-build strategy (all accepted 2026-11-28)
    ├── migration/              # phase-0-discovery.md · parity-matrix.md · api-contract-snapshot.md
    ├── rn_migration/           # 01_DESIGN_SYSTEM_AND_NAV.md · 02_SCREENS_AND_COMPONENTS.md
    ├── billtracker-rn-migration-kit/  # START_HERE.md · AGENTS.md · PRD.md · MASTER_AGENT_PROMPT.md ·
    │                                #   PROJECT_CONTEXT_RN_MIGRATION.md · handover-brief-context.md
    └── baseline-status.md      # historical defect ledger (regression checklist)
```

**Layout warnings**
- Root `.git` on `master` has **no commits yet** (all files staged). `bill_tracker/.git` on `main` (`b0edd8a`) holds the real Flutter history. Confirm which repo you're committing to.
- Duplicate `bill_tracker/backend/` has been removed; `/backend` is the only backend source of truth.
- `mobile/ios` and `mobile/android` are **not present**; `mobile/` runs **100% on Expo Go** (`./start-expo-demo.sh` or `npx expo start --go`).
- Use `./start-expo-demo.sh` (or `npx expo start --go` in `mobile/`) to run the RN app in Expo Go — never run `expo run:android` / `expo prebuild` locally.

---

# 3. Architecture & Data Flow

## 3.1 Mobile (RN) architecture

Feature-first clean architecture; dependency direction `presentation → domain ← data`; core is shared infrastructure.

```
app/ (screens, expo-router)        → uses container services / domain through hooks
domain/ (pure TS: entities, repository interfaces, NLU, parsers, forecast)
     ▲ implements
data/ (Drizzle repositories, DurableSyncEngine, CloudAuthManager, CloudVisionAdapter)
     │
core/ (config, db, di, errors, security, storage, notifications, theme, ai ports, utils)
```

- **DI:** `getAppContainer()` builds an async `AppContainer` singleton (`src/core/di/container.ts`): DB, all repos, `CloudAuthManager`, `DurableSyncEngine`, `RecurringTransactionExecutor`, stores, `CloudVisionAdapter`. Screens do `await getAppContainer()`.
- **State:** zustand only for transient UI/session (`useAppLockStore`); SQLite is the only data source of truth — no shadow transaction store.
- **Domain purity (ADR-001):** `domain/` has zero React/RN/Expo/Drizzle/HTTP imports; presentation never runs raw SQL or HTTP; `core/` never imports `features/`; components never query SQLite or fetch directly.
- **Path alias:** `@/* → src/*` (`tsconfig.json`), strict + `noUncheckedIndexedAccess`; camelCase internally ↔ snake_case mapped at serializers (transport boundary).
- **Routing:** expo-router file routes `mobile/app/`; typed routes experiment on; root `_layout` handles fonts, theme, app-lock redirect, and recurring-runner hook on start + AppState foreground.

## 3.2 Backend architecture

Modular monolith; each module owns `router.py → schemas.py (Pydantic v2) → service.py (+ helpers)`. No repository layer — services use `AsyncSession` directly.

```
HTTP → RequestIDMiddleware → TimingMiddleware → CORSMiddleware (dev: *; else [])
  → SecurityHeadersMiddleware → router (auth dep, rate limit) → service (rules, tx)
  → SQLAlchemy async → PostgreSQL        (media/export also → StorageClient → S3 pre-signed URLs)
  → Pydantic response  |  errors → AppError → {error:{code,message,requestId,retryable,detail?}}
```
- One `AsyncSession` per request (`expire_on_commit=False`); services `commit()` explicitly; sync push uses `db.begin_nested()` per-op isolation.
- Auth: `HTTPBearer` → RS256 verify → load `User`; `get_current_device` validates ownership/revocation; `require_recent_auth` enforces `auth_time < 5 min`. Dev bypass `Bearer dev_mock_token_<uid>` only when `DEV_AUTH_ENABLED`.
- Identity: `user_id` always from token `sub`; all queries filter by owner or verified household membership (IDOR tests exist).
- Logging: structlog JSON (prod), contextvars `request_id/user_id/device_id`; tokens, pre-signed URLs, OCR text, money payloads never logged.
- Rate limit: slowapi in-process `memory://`, key `ip:user_id`; per-process (multi-worker caveat).

## 3.3 End-to-end sequences

**Create transaction (offline):** UI → `DrizzleTransactionRepository.createTransaction` → single DB tx inserts `transactions` (+ `transaction_medias`) and enqueues `sync_outbox` (`upsert`, snake_case payload) → commit → `onAfterMutation` → `budgetRepo.checkAndTriggerAlerts()` (80/100/120 %, fires once per cycle). Local delete is a **tombstone** (`deleted_at=now`, `syncState=pending`) + outbox `delete`, so offline deletes stay recoverable and propagate.

**Receipt scan:** opt-in `CloudVisionAdapter` (or manual entry) → `VietnameseReceiptParser` → review (editable) → `saveReceiptScanData` replaces extraction + line items in one tx, enqueues `receipt_extraction` + `receipt_line_item` outbox ops (**raw_text excluded**).

**Sync push (RN):** `DurableSyncEngine.flushOutboxBatch` reads FIFO outbox (orderBy createdAt ASC, id ASC, ≤100) → `POST /v1/sync/push` with `Authorization: Bearer` via `authenticatedFetch` (single-flight refresh on 401) → remove outbox rows **by operation_id** (never by entity id) → `markEntitySynced(revision)` → apply `server_wins` conflicts (copy local amount/merchant/note to `conflict:transaction:<id>` metadata before overwrite; mark `sync_state='conflict'`).

**Sync pull/bootstrap:** no cursor → paged `bootstrap` storing `bootstrap_cursor` in the same tx as row apply; else incremental `pull` loop with `next_cursor`, applying `transaction, category, budget, media, receipt_extraction, receipt_line_item, ai_inference` — unknown entity_type → set `sync.quarantine_error` + throw typed failure (never silently drop). Cursor persisted only after successful page apply. Retries bounded (4 attempts), exponential + jitter, classified by `AppFailure.retryable`.

**Login/refresh:** OIDC `id_token` → `POST /v1/auth/exchange` → RS256/JWKS verify → create User/AuthIdentity/Device + hashed refresh token → access JWT (15 min). Refresh rotates + reuse-detection revokes family; operations single-flight in `CloudAuthManager`. ⚠️ every `exchange` inserts a **new `Device` row** (no dedup); the mobile client never calls `/v1/devices` (register/list/revoke unused).

**Media upload:** `POST /v1/media/upload-intents` (quota) → client PUTs to S3 pre-signed URL (`S3_PUBLIC_ENDPOINT` set by `./start-expo-demo.sh`, e.g. Cloudflare Tunnel or LAN IP `:9000`) → `POST /v1/media/{id}/complete` (magic bytes, size, declared hash; **stored object never re-hashed**) → `state=ready`. On RN, `MediaBackupService` is wired in DI (`container.ts`), triggered opt-in after `product-snap` / `receipt-scan` save (compressed + thumbnail; original only when `originalPhotoBackupEnabled = true`), and flushed for queued offline media during `DurableSyncEngine.runSyncCycle()`.

**Recurring executor:** on app start + foreground, `RecurringTransactionExecutor.checkAndRunDueRules()` walks rules ≤ `next_run_at`, computes candidates via `computeNextRunAt` (clamps to month end, ISO weekday), dedupes with `recurring_execution_runs` PK `(rule_id, scheduled_occurrence)`, creates `source=recurring` transactions + notification.

## 3.4 API surface (implemented) & sync protocol

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/health`, `/health/ready`, `/health/version` | no | liveness / DB+S3 readiness / version |
| POST | `/v1/auth/exchange` · `/v1/auth/refresh` · `/v1/auth/dev-token` | no | OIDC swap; rotation+reuse detection; dev mock |
| POST/GET | `/v1/devices` · DELETE `/v1/devices/{id}` | yes | register / list `is_current` / revoke + tokens |
| POST | `/v1/sync/push` | yes+device | ≤100 ops, idempotent, acks+conflicts+cursor |
| GET | `/v1/sync/pull?cursor&limit` | yes+device | cursor required, ≤200, `has_more`+`next_cursor` |
| GET | `/v1/sync/bootstrap?page&page_size` | yes+device | paged snapshot ≤100/page + `bootstrap_cursor` |
| POST/GET | `/v1/households` · `/v1/households/{id}` | yes | create / list / detail |
| POST | `/v1/households/invites/accept` · `/v1/households/{id}/invites` | yes | code+deep link TTL 1–720 h |
| DELETE | `/v1/households/{id}/members/{uid}` | yes | owner removes member |
| GET/POST | `/v1/households/{id}/budgets` · `/v1/households/{id}/transactions` | yes | shared budgets; **only `is_shared=true` txs** |
| GET/POST | `/v1/budgets` · GET/DELETE `/v1/budgets/{id}` | yes | list (opt `household_id`)/create, soft delete |
| POST | `/v1/media/upload-intents` · `POST /v1/media/{id}/complete` · `GET /v1/media/{id}/download-intent` · `DELETE /v1/media/{id}` | yes±device | pre-signed PUT → complete → GET (5 min) → tombstone |
| GET | `/v1/me` · `/v1/me/export` · `GET /v1/me/export/{job_id}` · `DELETE /v1/me` | yes±recent-auth | identity; JSON export→S3 24 h; deletion grace 30 days |
| POST | `/v1/assistant/chat` | yes+ratelimit | OpenAI-compatible proxy; 503 if unconfigured |
| GET/POST/DELETE | `/v1/ocr/jobs*` | yes | **501 P2 placeholder** |

**Sync operation / invariants**
- Envelope: camelCase `requestId`; payloads snake_case. Error envelope: `{error:{code,message,requestId,retryable,detail?}}` with `X-Request-ID` echoed (ULID when absent).
- `SyncOperation {operation_id, entity_type, entity_id, operation: upsert|delete, base_revision, occurred_at, payload}`; push ≤100, pull ≤200, bootstrap page ≤100.
- Cursor `seq_` + 18-digit zero-padded `change_log.sequence`; idempotency key `(user_id, device_id, operation_id)`.
- Revision client-driven: `new_revision = base_revision + 1`.
- Conflict table: upsert/no-row accept; upsert vs tombstone (`base_revision ≤ server_revision`) → `tombstone_wins`; upsert vs newer revision → `revision_mismatch`; delete already-deleted → idempotent accept; delete with newer server revision → `revision_mismatch`. Conflicts return `hint=server_wins` + `server_payload`.
- Scoping: personal rows `user_id == token.sub`; household rows require membership (+`is_shared` for txs); `serialize_entity` strips `user_id`, `object_key`, `thumbnail_key`.

## 3.5 Data models — mobile (Drizzle SQLite, 13 tables)

Syncable tables carry `revision:int=0`, `deletedAt?`, `syncState='synced'`, `lastSyncedAt?`. Money = TEXT canonical decimal (scale 4). Drizzle migration bundle: `drizzle/0000_smooth_cerebro.sql`.

| Table | Key columns |
|---|---|
| `categories` | `id` PK, `parentId?`, `name`, `icon`, `colorValue:int`, `isSystem`, `sortOrder` (+sync). 10 system categories seeded (`seed.ts`, ids `food_drinks`, `transport`, …) |
| `transactions` | `id` PK, `type` (expense/income), `amount` TEXT, `currency='VND'`, `categoryId`, `merchant?`, `occurredAt`, `note?`, `paymentMethod?`, `source` (product_snap/receipt_scan/manual/import/recurring), `status`, `createdAt`, `updatedAt`, `isShared`, `householdId?`, `createdByUserId?`, `createdByName?`. Indexes: occurred_at; (category,occurred); (deleted,sync) |
| `transaction_medias` | `id` PK, `transactionId`, `type`, `originalPath?`, `compressedPath`, `thumbnailPath`, `hash`, `width?`, `height?`, `fileSizeBytes?`, `capturedAt?` (+sync); idx `transaction_id` |
| `budgets` | `id` PK, `categoryId`, `householdId?`, `period='monthly'`, `amountLimit` TEXT, `alertThresholds='0.8,1.0,1.2'`, `alertSentAt80/100/120` bool, `periodStart`, `periodEnd` (+sync) |
| `ai_inferences` | `id` PK, `mediaId`, `modelVersion`, `labelsJson`, `suggestedCategoryId?`, `suggestedCategoryConfidence?`, `extractedAmountsJson`, `confidence`, `latencyMs`, `source='on_device'` (+sync; local audit) |
| `receipt_extractions` | `transactionId` PK, `merchant?`, `merchantConfidence?`, `merchantUserEdited`, `transactionDate?`, `dateConfidence?`, `total?` TEXT, `totalConfidence?`, `subtotal?`, `tax?`, `paymentMethod?`, `overallConfidence`, `rawText` (**local-only**), `requiresReview` (+sync) |
| `receipt_line_items` | `id` PK, `transactionId`, `name`, `quantity?`, `unitPrice?` TEXT, `total` TEXT, `categorySuggestion?`, `confidence` (+sync) |
| `chat_messages` | `id` PK, `role`, `body`, `blocksJson`, `suggestionsJson`, `isLocal`, `isFeedback`, `createdAt` (local only, no sync cols) |
| `sync_outbox` | `id` PK (ULID op id), `entityType`, `entityId`, `operation`, `payloadJson`, `baseRevision`, `createdAt`, `retryCount`, `lastError?`; idx created_at |
| `sync_metadata` | `key` PK, `value` (JSON/string) — `server_cursor`, `capability.sync_enabled`, `.media_backup_enabled`, `.original_photo_backup_enabled`, `sync.last_success_at/.last_error`, `conflict:transaction:<id>` |
| `recurring_rules` | `id` PK, `amount` TEXT, `type`, `currency`, `categoryId`, `merchant?`, `note?`, `frequency` (daily/weekly/monthly), `dayOfMonth?`, `dayOfWeek?`, `startDate`, `endDate?`, `nextRunAt`, `isActive`, `createdAt` (no sync cols) |
| `recurring_execution_runs` | PK `(ruleId, scheduledOccurrence)`, `transactionId`, `executedAt` — idempotency log |
| `household_members` | PK `(householdId, userId)`, `householdName`, `role` (owner/member), `displayName?`, `joinedAt` |

**Core money API (`src/core/utils/money.ts`):** `DecimalString`; `parseScaledAmount(str|num|bigint) → bigint` (scale 4, factor 10⁴); `formatCanonicalDecimal`, `normalizeCanonicalDecimal`; `addMoney/subtractMoney/sumMoney/compareMoney/isPositiveMoney`; `toIntegerVnd` (round-half-up); `toVnd` → `"1.234.500đ"`; `parseVndDisplayToDecimal`.

**Key interfaces (domain):**
```ts
interface TransactionRepository { getTransactions(filter?) → Transaction[];
  getTransactionById(id); createTransaction(tx, {media?, enqueueSync?});
  updateTransaction(tx, {enqueueSync?}); deleteTransaction(id, {enqueueSync?});
  saveReceiptScanData({transactionId, extraction, lineItems, enqueueSync?});
  saveProductSnapInference(input); getReceiptExtraction(id); getReceiptLineItems(id) }
interface ProductClassifier { classifyImage(imageUri) → ProductClassificationResult }
interface ReceiptOcrService { extractReceipt(imageUri) → ReceiptExtractionResult }
interface PriceOcrService { readPrices(imageUri) → PriceOcrResult }
class DurableSyncEngine { get/setCapabilitySettings; getServerCursor; runSyncCycle() → SyncCycleReport;
  pullAll(); flushOutboxBatch() }   // wired into Settings + product-snap/receipt-scan capability checks
class CloudAuthManager { authenticatedFetch(path, init); getDeviceId(); exchangeGoogle/Apple/dev; refresh single-flight }
class RecurringTransactionExecutor { checkAndRunDueRules() → number }
class BudgetForecast(fn) { forecastBudget({spentAmount, amountLimit, periodStart, periodEnd, now, nearLimitFraction?}) }
```
`src/core/errors/AppFailure.ts`: `FailureCode = DATABASE|STORAGE|SECURITY|VALIDATION|CAMERA|AI_INFERENCE|NATIVE_MODULE_UNAVAILABLE|NETWORK|AUTH|NOT_FOUND|SYNC_CONFLICT|UNKNOWN` + `retryable`; `toAppFailure()`. `src/core/ai/ports.ts` defines the 3 AI ports; `cloudVisionAdapter.ts` implements opt-in Cloud Vision OCR/classification (no native ML Kit dependency).

## 3.6 Data models — backend (PostgreSQL, Alembic head 0004)

| Table | Key columns |
|---|---|
| `users` / `auth_identities` | `id` ULID PK; provider identity `(provider, provider_subject)` unique |
| `devices` / `refresh_tokens` | device (name, platform, push_token?, revoked_at?); token `token_hash` SHA-256, `family`, `used`, expires |
| `households` / `household_members` / `household_invites` | membership PK `(household_id, user_id)`; invite `code` unique + expiry |
| `transactions` | `user_id`, `household_id?`, `is_shared`, `amount NUMERIC(18,4)`, `currency`, `category_id`, `merchant?`, `occurred_at`, `source`, `status` + sync cols; idx `(user_id, updated_at)` |
| `categories` | `user_id?`, `parent_id?`, `name`, `icon`, `color_value BIGINT`, `is_system`, `sort_order` + sync |
| `budgets` | `user_id`, `household_id?`, `category_id`, `period`, `amount_limit NUMERIC(18,4)`, `alert_thresholds` (string), `alert_sent_at_80/100` (no 120), `period_start/end` + sync |
| `media` | `user_id`, `object_key`, `thumbnail_key?`, `content_hash`, `size_bytes`, `mime_type`, `media_type`, `state` (pending_upload/ready/deleted) + sync |
| `receipt_extractions` / `receipt_line_items` | `transaction_id` PK on extraction; **no `raw_text`**; line items `total NUMERIC(18,4)` |
| `ai_inferences` | `media_id`, `user_id`, JSONB labels/extracted amounts, confidence, latency, source + sync |
| `change_log` | `sequence BIGSERIAL` PK, `user_id`, `household_id?`, `entity_type`, `entity_id`, `operation`, `revision`, `device_id`, `changed_at`; idx `(user_id, sequence)` |
| `sync_idempotency` | `operation_id` PK + `(user_id, device_id)` unique, `response_hash`, `expires_at` |
| `export_jobs` / `account_deletion_requests` | job status key/download_key; deletion request with grace scheduling |

Entities syncable: `transaction, category, budget, media, receipt_extraction, receipt_line_item, ai_inference`. Conventions: ULID ids; `DateTime(timezone=True)`; soft delete via `deleted_at`; money `NUMERIC(18,4)` (tests shim JSONB→JSON).

---

# 4. Coding Conventions & Constraints

## 4.1 React Native / TypeScript (target app)

- **Expo-first (AGENTS.md, mobile/AGENTS.md):** treat Expo SDK as moving target — check `docs.expo.dev/versions/v<major>.0.0/` and `docs.expo.dev/llms.txt` before touching Expo/RN APIs; install deps with `npx expo install` (SDK-compatible resolver) then `npx expo-doctor`.
- **Layering (ADR-001):** `domain/` pure TS (no React/RN/Expo/Drizzle/HTTP); `presentation/` never runs SQL or raw HTTP; `core/` must not import `features/`; single snake_case↔camelCase mapping boundary (serializers).
- **DB:** versioned Drizzle SQL migrations only (`npx drizzle-kit generate`); never hand-edit generated snapshots; bump schema + migration for new tables/columns; DB filename `billtracker_rn.sqlite`.
- **Money (ADR-003):** never JS floating-point as source of truth — `DecimalString` + `bigint` scale-4 arithmetic; canonical decimal strings over the wire; convert only at UI boundary (`toVnd()`).
- **State:** zustand for transient UI/session only; SQLite is sole persistence source.
- **Secrets:** refresh tokens, BYO LLM key, PIN KDF material only in SecureStore/platform secure storage (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`); web fallback is in-memory (PIN/lock won't persist on web).
- **Env:** validate at startup with zod; **https-only** and no-localhost in production build; never silently default prod to dev backend.
- **Offline / Opt-in AI:** Core VietQR (`expo-camera`), Multi-Expense (`multiExpenseParser`), and biometrics/PIN (`expo-local-authentication` / `expo-secure-store`) run inside Expo Go; opt-in Cloud Vision AI (`cloudVisionAdapter`) degrades gracefully to manual entry when offline/disabled.
- **Quality gates (CI):** `npx tsc --noEmit`, `npx eslint .`, `npx jest --runInBand`, `npx expo-doctor`.
- **Errors:** typed `AppFailure` with `retryable`; explicit loading/empty/offline/permission-denied states; UI messages in Vietnamese.

## 4.2 Python / FastAPI

- **Module shape:** `router.py` (HTTP+deps+rate limit) → `schemas.py` (Pydantic v2) → `service.py` (logic) + helpers; register in `main.py` under `/v1`.
- **Async everywhere:** `AsyncSession`/`async def`; JWKS verify in `asyncio.to_thread`; never block the loop.
- **Identity/IDOR:** `user_id` from token dependency only; every query filters by owner or verified membership; IDOR regression tests mandatory.
- **Errors:** raise `AppError` subclasses; global handler formats the envelope; no ad-hoc error dicts.
- **DB:** SQLAlchemy 2.0 typed `Mapped[...]`; soft delete `deleted_at`; explicit commit; `db.begin_nested()` per-op isolation in sync push.
- **Auth:** PyJWT RS256; access claims `sub/device_id/auth_time/exp`; opaque refresh hashed SHA-256; reuse revokes family.
- **Config:** add settings with env var + default + docstring; never hard-code secrets; every schema change needs an Alembic revision (no `create_all` in prod).
- **Quality gates:** `make check` (ruff + format + mypy strict) + `make test` (coverage ≥80 %) + `make test-pg`.

## 4.3 Non-negotiable product/security rules (both clients + backend)

1. Offline path must work with no backend, no account, no network.
2. Cloud features are per-capability opt-ins; never silently upload images, OCR raw text, or financial data.
3. Only `is_shared = true` transactions visible to household members (pull, bootstrap, budget aggregation, UI).
4. AI never overwrites user-edited values; low-confidence (total < 0.70) requires review.
5. Original photos optional; default backup = compressed image + thumbnail.
6. Receipt `raw_text` stays local — absent from backend schema and sync payloads.
7. Never log access/refresh tokens, pre-signed URLs, API keys, or financial/OCR content.
8. S3/MinIO bucket private; only short-TTL pre-signed URLs.
9. `DEV_AUTH_ENABLED`/docs endpoints forbidden in production; https-only for mobile prod.
10. Synced deletes are tombstones; never hard-delete synced rows before tombstone lifecycle.
11. No custom cryptography — use platform-backed primitives (expo-crypto/SecureStore).
12. Don't create a second backend; `/backend` is the only API.

## 4.4 Known constraints, gotchas, traps (verified current)

**Backend**
- Idempotency **aligned** to `SYNC_IDEMPOTENCY_TTL_DAYS` (7); per-push expiry delete + `purge_expired_idempotency()` wired (parity ✅, Phase 10 hardening test).
- Account deletion: `_cleanup_user_data()` **fully implemented** — dedicated `async_sessionmaker` session via `BackgroundTasks` (never shares request session); deletes S3 media + export objects, all child/owner rows, marks the deletion-request complete. User row is soft-flagged (`deleted_at`) for the 30-day grace, but cleanup itself runs immediately on request.
- `auth/exchange` **always creates a new `Device` row** (no dedup by name/platform) — repeated logins accumulate non-revoked orphan devices + refresh-token families; mobile never calls `/v1/devices` (register/list/revoke are dead API surface from the client).
- Revision is client-driven (`base_revision+1`); no stronger server-side monotonic guard.
- `sync_idempotency` replay returns stored response (device/user not re-validated beyond lookup key).
- `change_log.sequence` is PG `BIGSERIAL`; code has manual `max+1` fallback (SQLite tests) — race-prone if hit under concurrency.
- Export is **job-tracked** (`ExportJob` queued→processing→ready, uploads JSON to S3, status polled, 24 h URL) but still loads **all rows into memory synchronously** in the request handler ("P1 synchronous export" comment) — acceptable at current scale; worker + stream/paginate is P2.
- Media `complete_upload` validates magic bytes/size/declared hash but does not re-hash stored object.
- Rate limiter per-process (`memory://`); Redis only planned for P2.
- CORS `["*"]` only in dev; `[]` outside (native app needs none).
- `SECRET_KEY` unused by code. SQLite test shim (`JSONB→JSON`) differs from PG; `make test-pg` covers PG-sensitive subset.
- Budget sync drops the local `alertSentAt120` flag (no server column); `alert_thresholds` local `"0.8,1.0,1.2"` vs server `"[0.8,1.0,1.2]"`.

**Mobile (RN)**
- **Media backup wired (opt-in):** `MediaBackupService` is registered in `container.ts`, runs post-save in `product-snap`/`receipt-scan` (non-blocking, gated by `capability.media_backup_enabled` + cloud auth), and flushes offline pending `transaction_medias` rows during `DurableSyncEngine.runSyncCycle()`.
- **Backup/restore carries no image bytes:** `exportAsJson`/`importFromJson` persist only `transaction_medias` metadata (id, hash, device-local `compressedPath`/`thumbnailPath`); the actual JPEG files are not embedded, so restore on another device yields dead image links.
- `expo-local-authentication` / `expo-camera` / `expo-notifications` run inside **Expo Go** (device QA on Expo Go still recommended; JS-only unit tests don't cover hardware camera/biometrics).
- Web preview: `expo-secure-store` unavailable → in-memory store; PIN/lock state doesn't persist on web.
- Media applied from pull writes `compressedPath`/`thumbnailPath` as `''` (metadata only; no binary transfer in sync payloads).
- Pulled `budget` on conflict/insert resets `alertSentAt120` to false and `alertThresholds` to default `'0.8,1.0,1.2'`.
- Legacy `bill_tracker/` holds the old Flutter app (read-only reference); `mobile/` runs **100% on Expo Go** via `./start-expo-demo.sh` (`--tunnel` / `--lan`) or `npx expo start --go` (no `ios/`/`android/` dirs, no local Gradle).
- Root git repo unborn (`No commits yet on master`) — commit discipline unresolved.

**Flutter (legacy — historical defects, fixed in RN, listed for regression awareness):** cloud sync was unwired + no auth header + wrong bootstrap cursor + dropped entities + wrong outbox ack; household API not injected (synthetic `hh_*` ids); recurring executor never called; weak custom PIN hash; `main.dart` forced `Env.dev`; hard delete before tombstone; duplicate backend copy can drift.

## 4.5 Commands (verification path)

**Mobile target** (from `mobile/`)
```bash
npx expo install <pkg>   # install (SDK-compatible) · npx expo-doctor
npx tsc --noEmit         # typecheck · npx eslint . # lint
npx jest --runInBand     # tests (better-sqlite3 harness)
npx expo start --go      # dev server (100% Expo Go, no local Gradle)
# Or from repo root: ./start-expo-demo.sh [--tunnel | --lan]
```
**Backend** (from `backend/`)
```bash
cp .env.example .env && make up && make migrate && make seed
make check   # ruff + format + mypy strict
make test    # pytest + coverage ≥80%   ·   make test-pg
uvicorn app.main:app --reload --port 8000
```
**Legacy Flutter** (from `bill_tracker/`, reference only): `flutter pub get`, `dart run build_runner build --delete-conflicting-outputs`, `flutter analyze`, `flutter test`, `flutter run`.

## 4.6 Extension checklist

- [ ] Works fully offline? If not, gate behind explicit opt-in.
- [ ] Financial data? Keep local unless opted in; use `DecimalString` arithmetic.
- [ ] New syncable entity? Add Drizzle table + sync cols + outbox enqueue + serializer + `SUPPORTED_ENTITY_TYPES`/`applyChange`/`markEntitySynced` + backend model + Alembic revision + `ENTITY_TYPE_MAP` + privacy scoping.
- [ ] New endpoint? Schema + service + router + `/v1` registration + error mapping + rate limit + IDOR test.
- [ ] New secret? Env var + `Settings`/zod env + `.env.example` placeholder + log redaction.
- [ ] Schema change? Bump Drizzle migration (regenerate) + Alembic revision; test fresh + upgrade paths.
- [ ] Native API? Requires dev build; type pure TS domain + adapter behind port.
- [ ] Update this file, `handover-brief-context.md`, ADRs, and PRD acceptance criteria.

---

# 5. Current Status & Next Steps

> Evidence basis: fresh full scan 2026-12-02 (All-in Expo Go + VietQR + Multi-Expense + Opt-in Cloud Vision). **Checks executed this pass:** backend `pytest -q` → 91 passed (0 asyncio-mark warnings), `ruff check`/`ruff format --check`/`mypy` clean, `make openapi` OK (32 endpoints/42 schemas); mobile `tsc --noEmit` clean, `eslint` clean, `jest --runInBand` 14 suites/50 passed, `expo-doctor` 20/20, `npx expo export --platform ios` OK (1753 modules). **100% Expo Go ready** via `./start-expo-demo.sh` (`--tunnel` / `--lan`).

## 5.1 Verified implemented surface (primary = RN; reference = Flutter)

| Area | RN `mobile/` | Flutter `bill_tracker/` (reference) |
|---|---|---|
| App shell, routes, theme (light/dark), app-lock PIN/biometric | ✅ expo-router, tokens, `securityService` (v2 salted SHA-256 KDF) | ✅ |
| Product Snap + Receipt Scan (Cloud Vision AI opt-in) | ✅ `cloudVisionAdapter` (backend `/v1/ocr/*` or BYO key) + offline fallback | ✅ `google_mlkit_*` |
| VietQR (EMVCo offline) + Smart Multi-Expense | ✅ `qr-scan.tsx` (`expo-camera`) + `multi-expense.tsx` (100% offline) | — |
| Visual feed / filters / photo grid / stats | ✅ `feed.tsx` | ✅ |
| Budgets + alerts (80/100/120) + forecast | ✅ `budgetForecaster` + `ExpoNotificationService` | ✅ |
| Reports / charts (SVG) | ✅ `reportRepositoryImpl` + SVG charts | ✅ (fl_chart) |
| Recurring rules + **auto-create executor** | ✅ `RecurringTransactionExecutor` wired on start/foreground + dedupe table | ⚠️ executor unwired |
| Households (local cache + cloud via auth) | ✅ `HouseholdRepositoryImpl` | ⚠️ API not injected |
| Assistant NLU + offline answers + BYO cloud key | ✅ `assistantNlu`/`assistantEngine` + overlay | ✅ |
| **Cloud sync wired** (toggle, manual sync, auth header, bootstrap cursor, 7 entity types, FIFO ack by op id, quarantine, server-wins + conflict copy) | ✅ Settings tab + `DurableSyncEngine` + `CloudAuthManager` (`authenticatedFetch`) | ❌ the known defects (see §4.4) |
| Data export/import JSON/CSV + legacy Drift v6 import | ✅ `dataManagementService` + `legacy-import.ts` | ✅ |
| Backend auth/OIDC/devices/refresh rotation | ✅ `modules/auth/` | — |
| Backend sync push/pull/bootstrap/conflict/idempotency | ✅ `modules/sync/` | — |
| Backend media + S3 + validation · households/budgets · privacy export | ✅ `modules/{media,households,privacy}/` | — |
| Backend assistant proxy · cloud OCR | ✅ `/v1/assistant/chat` · `/v1/ocr/analyze-receipt` & `/classify-product` (`/jobs*` 501) | — |
| CI | `.github/workflows/ci.yml`: mobile + backend jobs | — |

## 5.2 Completed milestones

- **RN target built:** Expo SDK 58 / RN 0.88.1 / TS strict; expo-router; expo-sqlite + Drizzle (13 tables, versioned migration); zustand/zod; DI container; ML Kit InfiniteRed adapters with graceful degradation; money core (ADR-003) with test suite; full feature parity vs Flutter baseline.
- **Migration executed:** Phase 0 discovery → ADRs 001–004 → parity matrix → CI; `mobile/` green under tsc/eslint/jest/expo-doctor; CNG prebuild verified for Android; backend untouched and green.
- **Legacy preserved:** `bill_tracker/` + its `.git` intact (read-only reference); Drift v6 importer + JSON/CSV export as data-portability paths (ADR-002).
- **Backend P1:** OIDC, devices, rotating refresh w/ reuse detection, cursor sync, tombstones, LWW conflicts, pre-signed media, households/shared budgets, export, account-deletion request, health/readiness, structlog, rate limits; Alembic 0001–0004.

## 5.3 Remaining defects / gaps (ranked, verified 2026-12-02)

Evidence: every row re-verified against source; backend `pytest` 84 passed + ruff/mypy-able, mobile tsc/eslint/jest(33)/expo-doctor pass, OpenAPI export works. The four migration-era blockers (OpenAPI forward-ref, account-deletion no-op, idempotency TTL mismatch, `aiosqlite` undeclared) are **closed** — listed under "Closed" below. Remaining items:

| # | Sev | Item | Location | Fix direction |
|---|---|---|---|---|
| 1 | Closed | ~~Media backup un-wired~~ | `mediaBackupService.ts`, `container.ts`, `syncEngine.ts` | **Wired** in DI + post-save opt-in + `runSyncCycle()` + `S3_PUBLIC_ENDPOINT` |
| 2 | Medium | **Backup/restore omits image bytes** — export/import persist only media metadata (id, hash, device-local paths) | `mobile/src/core/storage/dataManagementService.ts`, `legacy-import.ts` | Bundle image files (base64/zip) or rely on cloud media path |
| 3 | Partial | Cloud OCR `/v1/ocr/jobs*` async endpoints return 501 (`analyze-receipt` & `classify-product` implemented & live) | `backend/app/modules/ocr/` | Async job queue (P2, if needed) |
| 4 | Closed | ~~ML Kit dev-build requirement~~ | `mobile/src/core/ai` | Replaced by 100% Expo Go `expo-camera` VietQR + `multiExpenseParser` + opt-in `cloudVisionAdapter`; native Android/Gradle caches removed |
| 5 | Medium | Export is job-tracked + S3-backed but still loads **all rows in memory** synchronously | `backend/app/modules/privacy/service.py` | Worker + stream/paginate (P2) |
| 6 | Low | Media `complete_upload` doesn't re-hash stored S3 object (magic bytes/size/declared hash only) | `backend/app/modules/media/` | Server-side object re-hash on complete |
| 7 | Low | Every `auth/exchange` creates a new `Device`; `/v1/devices` register/list/revoke unused by mobile → orphan-device growth | `backend/app/modules/auth/service.py`, `CloudAuthManager` | Dedup device (name/platform) or wire device UI + prune orphans |
| 8 | Closed | ~~`demo.sh`, `Use.md`, `README.md` still Flutter-first~~ | repo root | `Use.md` & `README.md` updated to 100% Expo Go (`./start-expo-demo.sh` / `npx expo start --go`) |
| 9 | Closed | ~~Backend tests: 2 `@pytest.mark.asyncio` on sync funcs~~ | `backend/tests/integration/test_assistant.py:191,197` | **Fixed** (removed module-level `pytestmark`; `asyncio_mode=auto`) |
| 10 | Low | Root git unborn (`No commits yet on master`, all files staged) | repo root | Decide single-source commit / nested-repo strategy |

**Closed during this audit (were listed as open in previous revisions of this section):**
- **Media backup un-wired (#1)** → **wired** in DI (`container.ts`), post-save opt-in in `product-snap`/`receipt-scan`, queued offline flush in `DurableSyncEngine.runSyncCycle()`, plus `S3_PUBLIC_ENDPOINT` support in `StorageClient` & `docker-compose.yml` for `adb reverse` + `demo-rn.sh` added + duplicate `bill_tracker/backend/` removed.
- **2 `@pytest.mark.asyncio` warnings on sync tests (#9)** → **closed** (`test_assistant.py` clean).
- OpenAPI export blocked by `PydanticUserError` on `ForwardRef('AssistantChatRequest')` → **works** (`make openapi` → 30 endpoints / 37 schemas).
- Account-deletion `_cleanup_user_data()` `pass` no-op → **implemented** (dedicated session, purges S3 media/export objects + all owner rows, completes the request).
- Sync idempotency TTL mismatch (hardcoded 30 d, no purge) → **aligned** to `SYNC_IDEMPOTENCY_TTL_DAYS` + `purge_expired_idempotency` (parity-matrix ✅).
- `aiosqlite` undeclared dev dep → **declared** in `pyproject.toml` dev extras.

## 5.4 TODO/FIXME scan

- **No `TODO/FIXME/HACK/XXX` in `mobile/src`/`mobile/app` or `backend/app`/`scripts`.** (Only benign matches: invite-code placeholders `BT-XXXXXX` in UI.)
- Intentional stubs documented as comments/behavior: `CloudOCRProvider` protocol + 501 handlers (§5.3 #3); `NATIVE_MODULE_UNAVAILABLE` degradation path. (`_cleanup_user_data` is no longer a stub — fully implemented.)
- `docs/baseline-status.md` holds the historical defect ledger from the pre-migration Flutter baseline — a regression checklist, not current mobile state (the listed sync/auth/household/recurring defects are **fixed in RN**).
- `docs/migration/api-contract-snapshot.md` recorded the OpenAPI export blocker — **resolved**; regenerate it via `make openapi`.

## 5.5 Suggested next steps (priority order)

1. **Wire media backup (#1):** register `MediaBackupService` in DI, upload on image save + queued/retry job gated by `media_backup_enabled`, verify round-trip to live MinIO; then resolve the backup/restore image-bytes strategy (#2).
2. Device QA: Expo Go on real hardware (`./start-expo-demo.sh` or `npx expo start --go`) → verify VietQR camera scan, `expo-local-authentication` biometric lock, and opt-in Cloud Vision AI.
3. Backend follow-ups: server-side media re-hash (#6), export worker/stream (#5), device dedup or wire `/v1/devices` UI (#7), drop the 2 stray asyncio marks (#9), add `make test-pg` job to CI.
4. First commit to root repo (track `mobile/`, `backend/`, `docs/`; decide handling of nested `bill_tracker` git) and enable CI on push (#10).
5. E2E integration pass: two-device shared-household sync, **media backup round-trip (after #1)**, export/import + legacy Drift import verification.
6. Keep `README.md` / `Use.md` synced with the RN Expo Go workflow; regenerate `docs/openapi.json` if API changes.

## 5.6 Quick reference for an LLM

- **What it is:** offline-first Vietnamese VND expense tracker; photos → transactions; opt-in cloud backup and BYO-key LLM assistant. **Mobile = RN/Expo (`mobile/`), reference = Flutter (`bill_tracker/`), backend = FastAPI (`backend/`).**
- **Mobile stack:** Expo SDK 58.1, RN 0.88.1, React 19.3, TS strict, expo-router, expo-sqlite + Drizzle, zustand, zod, SecureStore, `expo-camera` (VietQR), offline `multiExpenseParser`, opt-in `cloudVisionAdapter`.
- **Backend stack:** FastAPI 0.115.6 + SQLAlchemy async 2.0 + PostgreSQL 16 + Alembic + S3/MinIO + PyJWT RS256.
- **Never do:** upload without opt-in, expose `raw_text`, trust client `user_id`, log tokens/URLs, hard-delete synced rows, let AI overwrite user edits, trust JS float for money.
- **Sync invariants:** ≤100 ops/push, ≤200/pull, cursor `seq_%018d`, revision+1, tombstone wins over older upsert, idempotent `(user,device,operation_id)`, FIFO outbox acked by operation id, server-wins with local conflict copy.
- **Privacy invariant:** household sees only `is_shared = true`; personal budgets exclude shared ones.
- **Money:** `DecimalString` scale-4 (`bigint` 10⁴), SQLite TEXT ↔ PG `NUMERIC(18,4)`; `toVnd()` at display only.
- **Error envelope:** `{error:{code,message,requestId,retryable,detail?}}`; mobile `AppFailure` with `retryable`.
- **Canonical paths:** `/backend/app`, `/mobile/src`, `/PROJECT_CONTEXT.md`, `/docs/adr`.
- **If asked to add a feature:** follow §4.6 checklist, both-side migrations + tests, keep offline path intact, update handover + ADRs.
