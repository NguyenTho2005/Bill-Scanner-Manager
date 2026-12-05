# BillTracker — React Native Migration Context

- **Version:** 1.0
- **Prepared:** 2026-11-26
- **Purpose:** compact knowledge base for coding agents during Flutter → React Native migration
- **Historical source:** user-provided `PROJECT_CONTEXT.md` (static scan, 2026-11-26)
- **Primary specification:** `PRD.md`
- **Mandatory agent rules:** `AGENTS.md`
- **Execution memory:** `handover-brief-context.md`

> This is a migration overlay. Keep the original `PROJECT_CONTEXT.md` unchanged during migration. It describes the Flutter baseline, not the target implementation. This file distinguishes verified source-context facts from proposed target decisions.

---

## 1. Project identity

**BillTracker** is a Vietnamese-first, VND expense tracker built around photos rather than forms. A user photographs a product or receipt, reviews AI-extracted suggestions, and saves an expense. The product is local-first; cloud features are explicit opt-ins.

### Product invariants

1. Offline-first: local SQLite is the UI source of truth; backend is an optional cloud replica.
2. Privacy by default: no account, media upload, sync, cloud LLM or analytics without explicit consent for that capability.
3. AI suggestions never overwrite user edits.
4. Raw receipt OCR text stays on-device.
5. Only transactions marked `is_shared = true` may be visible to other household members (subject to server membership checks).
6. Synced deletes are tombstones.
7. The server derives `user_id` from verified JWT identity, never from client payloads.
8. Financial calculations preserve exact decimal semantics; do not rely on JavaScript floating-point.

---

## 2. Repository facts from source context

| Path | Meaning | Rule |
|---|---|---|
| `/backend` | Canonical FastAPI backend | Maintain as the only backend source of truth |
| `/bill_tracker` | Existing Flutter/Dart app | Legacy reference; keep until RN parity/data migration/release acceptance |
| `/bill_tracker/backend` | Duplicate backend copy | Do not independently edit; verify before cleanup |
| `/PROJECT_CONTEXT.md` | Original LLM knowledge base | Preserve as historical baseline during migration |
| `/PRD.md`, `/PRD_BACKEND.md`, `/Use.md` | Existing source documentation named in original context | Inspect actual files before editing/merging |
| `/docs/baseline-status.md` | Historical baseline report | Use as defect/regression checklist, but verify against current code |

Repository caveats recorded in source context:
- Root Git repository was reported to have no commits/all files staged as an initial add.
- `bill_tracker/` was reported to contain its own `.git` and real history.
- Agent must inspect current Git state; these facts may have changed.

---

## 3. Historical technology baseline (Flutter app)

- Flutter/Dart, package constraints in source context: Dart `>=3.6.0 <4.0.0`; lockfile was reported as Flutter `>=3.44.0` / Dart `>=3.12.0`.
- State: Riverpod 2.6.x.
- Navigation: GoRouter 14.x.
- DI: GetIt 8.x.
- Local DB: Drift 2.28.x / SQLite.
- Secure storage and biometrics: `flutter_secure_storage`, `local_auth`.
- Camera/media: `image_picker`, `image`, `path_provider`.
- On-device AI: Google ML Kit text recognition and image labeling.
- Notifications: `flutter_local_notifications`.
- Platform: Android application ID `com.billtracker.app`, minSdk 24; iOS deployment target 15.0; portrait only.
- Localization: Vietnamese only (`vi`).
- Drift schema version 6, 12 logical tables.

This is a source baseline only. Do not carry Flutter package patterns mechanically into React Native.

---

## 4. Historical backend technology baseline

- Python >=3.12, FastAPI 0.115.6, Uvicorn.
- SQLAlchemy async 2.0, asyncpg, PostgreSQL 16, Alembic.
- Pydantic v2, pydantic-settings.
- Auth: PyJWT RS256, cryptography, rotating opaque refresh tokens (hashed).
- Storage: aiobotocore/boto3 with private MinIO/S3-compatible object storage.
- Observability: structlog; rate limit via slowapi.
- Docker Compose services: API, PostgreSQL, MinIO and setup job.
- Alembic revisions 0001–0004 in source context.

Backend remains the target app's canonical server. Do not rebuild it in JavaScript.

---

## 5. Existing functionality to preserve

### Core local functionality

- Product Snap: image capture → ML Kit image label → category mapping → optional price OCR → user confirmation → expense.
- Receipt Scan: on-device text recognition → Vietnamese receipt parser → editable extraction/line items → confirmation.
- Manual expense/income entry.
- Visual feed with photo grid, day grouping, stats, search and filters.
- Budgets with progress, forecast and local 80/100/120% alerts.
- Reports: monthly aggregates, category donut, six-month trend, top expenses.
- Recurring rule CRUD (daily/weekly/monthly).
- Assistant: 13 Vietnamese NLU intents, local data answers, draft creation and optional cloud fallback.
- Local PIN/biometric lock and auto-lock.
- JSON/CSV export/import and storage management.

### Optional cloud features

- Apple/Google OIDC exchange, dev mock auth, device registration/revocation and refresh rotation.
- Cursor-based sync push/pull/bootstrap with revisions, idempotency and tombstones.
- Media upload/download intents using pre-signed URLs.
- Household membership, invites, shared budgets and shared transactions.
- Data export/account deletion request.
- Optional assistant proxy.

### Explicit stubs / incomplete items in source context

- Cloud OCR endpoints `/v1/ocr/jobs*` return 501; local ML Kit should remain V1.
- Flutter cloud sync components exist but are not wired to app DI/UI.
- Household API client is not injected; app uses local fallback.
- Recurring execution service has no app lifecycle caller.
- PDF report service is not wired to screen.
- Backend account deletion cleanup is a no-op in the scanned source.

---

## 6. API contracts to preserve

| Group | Endpoint(s) |
|---|---|
| Health | `/health`, `/health/ready`, `/health/version` |
| Auth | `POST /v1/auth/exchange`, `POST /v1/auth/refresh`, dev-only `POST /v1/auth/dev-token` |
| Devices | `POST/GET /v1/devices`, `DELETE /v1/devices/{id}` |
| Sync | `POST /v1/sync/push`, `GET /v1/sync/pull`, `GET /v1/sync/bootstrap` |
| Households | `/v1/households` and nested invites/members/budgets/transactions |
| Budgets | `GET/POST /v1/budgets`, `GET/DELETE /v1/budgets/{id}` |
| Media | `/v1/media/upload-intents`, `/v1/media/{id}/complete`, `/v1/media/{id}/download-intent`, `/v1/media/{id}` |
| Privacy | `/v1/me`, `/v1/me/export`, `/v1/me/export/{job_id}`, `DELETE /v1/me` |
| Assistant | `POST /v1/assistant/chat` |
| OCR | `/v1/ocr/jobs*` (501 placeholder) |

Sync invariants:
- Push max 100 ops; pull max 200 changes; bootstrap max 100 records/page.
- Cursor is `seq_` plus 18-digit zero-padded sequence.
- Operation includes `operation_id`, `entity_type`, `entity_id`, `operation`, `base_revision`, `occurred_at`, `payload`.
- Idempotency scope `(user_id, device_id, operation_id)`.
- Conflict response is server-wins; tombstone beats older upsert.
- API payload uses snake_case; errors use `{error:{code,message,requestId,retryable,detail?}}`.

---

## 7. Defect ledger inherited from source context — verify before fixing

### Flutter client

1. Sync not wired into app DI/UI and enable toggle is in-memory only.
2. Sync API client sends no Authorization header.
3. Bootstrap stores `updated_at` instead of `bootstrap_cursor`.
4. Pull/apply path drops receipt extraction, receipt line-item and AI-inference entities.
5. Pull does not restore all sync metadata for some entity types.
6. Outbox acknowledgement removes by entity ID (can delete multiple queued operations); order is newest-first rather than FIFO.
7. Household cloud API is not injected/configured; local synthetic household IDs differ from server ULIDs.
8. Recurring executor never called; notification tap payload unused.
9. PDF report service is orphaned.
10. Custom PIN hash is weak; replace rather than port.
11. Flutter app forces development environment in `main.dart`.
12. Local delete hard-deletes before server tombstone acknowledgement.

### Backend

1. Sync idempotency TTL config says 7 days while code reportedly uses 30 days; expired-row cleanup missing.
2. Account deletion cleanup `_cleanup_user_data()` is a no-op and uses unsafe request-scoped-session background task.
3. Export is synchronous/in-memory while job status indicates processing.
4. Media completion reportedly does not re-hash the stored object.
5. Rate limiting uses per-process memory store.
6. Production CORS is empty; native app does not require permissive CORS.
7. `change_log` sequence has a manual `max+1` fallback that may race.
8. `aiosqlite` appears used by tests but missing from dev dependencies.
9. README references old dependency names (`python-jose`, `aioboto3`) while code uses PyJWT/aiobotocore.

These are findings from static inspection in the provided file, not freshly verified facts. Reinspect current code.

---

## 8. Target React Native decisions (proposed)

- Expo SDK 58 + React Native 0.88, TypeScript strict.
- Expo Development Build / prebuild so native modules and custom native code are available. Do not rely on Expo Go for ML Kit validation.
- Expo Router for routes.
- Expo SQLite + Drizzle ORM for local persistent storage and migrations.
- Zustand for transient UI/session state only; do not maintain a shadow transaction database in Zustand.
- SecureStore for refresh tokens and user API keys.
- Expo Camera/ImagePicker/ImageManipulator/FileSystem/Notifications for device features where supported.
- On-device Google ML Kit through a verified native adapter. Candidate packages require a real Android/iOS spike before adoption.
- Typed API client against generated/current FastAPI OpenAPI contract.
- Domain/application/data separation; components do not query SQLite or call HTTP directly.

### Proposed directory

```text
mobile/
  app/
  src/core/{config,database,di,errors,network,notifications,security,storage,theme,utils}/
  src/features/{assistant,auth,budget,feed,households,product-snap,receipt-scan,reports,settings,transaction,recurring}/
  src/shared/{components,hooks,types}/
  src/test/
```

Do not create this structure until Phase 0 confirms there is no established React Native app already in the repository.

---

## 9. Data migration unknowns

The old context does not identify:
- the exact SQLite filename and database file path;
- the exact persistent image directory layout;
- iOS bundle identifier;
- whether the app has real deployed users/local data;
- whether migration must preserve in-place update identity.

Phase 0 must inspect these. If real Flutter data must survive app upgrade, create a one-time idempotent importer from Drift v6 schema and verify all rows/media. Keep the original DB/files until verification and rollback are possible. If there are no deployed users, document whether JSON/CSV export/import is sufficient.

---

## 10. Agent execution rules

- Read `AGENTS.md`, `PRD.md`, this file and `handover-brief-context.md` before coding.
- Inspect installed skills/tooling and read matching skills before using them; never invent a skill.
- Work phase-by-phase; establish tests and baseline first.
- Keep Flutter untouched until migration acceptance.
- Never duplicate backend code.
- Update `handover-brief-context.md` after every bounded step and before compaction/restart.
- On a new context, resume from the handover's exact next action; do not repeat completed work blindly.
- Report exact tests/builds and blockers; never claim success without evidence.

