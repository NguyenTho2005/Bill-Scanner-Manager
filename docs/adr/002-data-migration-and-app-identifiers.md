# ADR-002: App Identifiers & Flutter Data Migration Strategy

- **Date:** 2026-11-28
- **Status:** Accepted
- **Deciders:** Migration Architect

## Context

Phase 0 discovery verified the Flutter baseline identifiers and storage layout:
- Android `applicationId`: `com.billtracker.app` (`minSdk = 24`, release currently uses debug signing config).
- iOS `PRODUCT_BUNDLE_IDENTIFIER`: `com.billtracker.billTracker` (`IPHONEOS_DEPLOYMENT_TARGET = 15.0`).
- Flutter database: Drift `schemaVersion = 6`, file `bill_tracker.sqlite` under `getApplicationDocumentsDirectory()`.
- Flutter media directory: `getApplicationDocumentsDirectory()/bill_tracker_images/`.
- Distribution status: `main.dart` hardcodes `Env.dev`, release signing is debug-only, and no app-store distribution or production user base exists yet.

## Decision

1. **Preserve App Identifiers:** Configure `mobile/app.config.ts` with `android.package = "com.billtracker.app"` and `ios.bundleIdentifier = "com.billtracker.billTracker"` so future builds remain upgrade-compatible.
2. **Primary Data Portability Path (JSON/CSV Export-Import):** Support full versioned JSON backup export/import (`schemaVersion` aware, mapping all categories, transactions, budgets, recurring rules, and media metadata) plus RFC 4180 CSV export.
3. **Drift v6 SQLite Importer Readiness:** Provide a documented, tested SQLite schema mapping and import helper in `mobile/src/core/database/legacy-import.ts` capable of importing legacy Drift v6 rows (`categories`, `transactions`, `transaction_medias`, `budgets`, `receipt_extractions`, `receipt_line_items`, `recurring_rules`, `household_members`) idempotently without modifying the source DB or uploading `raw_text`.
4. **Preserve Legacy Reference:** Keep `bill_tracker/` and `bill_tracker/backend/` untouched until final migration acceptance.

## Consequences

- Both greenfield users and any local test DB/export files from Flutter can migrate cleanly without data loss.
- No destructive file operations on `bill_tracker/` occur during migration phases.
