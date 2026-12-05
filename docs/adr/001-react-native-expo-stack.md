# ADR-001: React Native + Expo SDK 58 Target Stack

- **Date:** 2026-11-28
- **Status:** Accepted
- **Deciders:** Migration Architect

## Context

BillTracker is migrating its mobile client from Flutter/Dart (`bill_tracker/`) to React Native + TypeScript (`mobile/`), while retaining the canonical FastAPI backend (`/backend`). The target stack must support offline-first SQLite persistence with versioned migrations, strict TypeScript, secure credential storage, local notifications, camera/image manipulation, and on-device ML Kit OCR/labeling.

## Decision

Adopt the following stack verified against npm on 2026-11-28:

- **Runtime:** Expo SDK 58 (`expo@^58.1.0`), React Native `0.88.1`, React `19.3`, TypeScript strict mode (`strict: true`, `noUncheckedIndexedAccess: true`).
- **Build Target:** Expo Development Build / CNG prebuild (required for native ML Kit modules; Expo Go is not a validation environment for native modules).
- **Routing:** `expo-router` (file-based routes under `mobile/app/`).
- **Persistence:** `expo-sqlite` (`~58.0.18`) + `drizzle-orm` (`^0.45.4`) + `drizzle-kit` versioned SQL migrations.
- **Transient UI/Session State:** `zustand` (never mirroring SQLite tables as a mutable shadow store).
- **Security:** `expo-secure-store` for refresh tokens, BYO LLM API keys, and PIN KDF material; `expo-local-authentication` for biometrics; `expo-crypto` for digests/random salts.
- **Media & Device:** `expo-camera`, `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-notifications`, `expo-haptics`.
- **Charts & UI:** `react-native-svg` + custom lightweight SVG charts matching `docs/rn_migration/01_DESIGN_SYSTEM_AND_NAV.md` & `02_SCREENS_AND_COMPONENTS.md`, `@expo/vector-icons` (MaterialIcons), `@expo-google-fonts/inter`.
- **Testing:** Jest (`jest-expo`) + `@testing-library/react-native` + SQLite test harness for repository & migration tests.

## Consequences

- Clean dependency boundary: `domain/` stays pure TypeScript (zero React Native/Expo/Drizzle/HTTP imports), `presentation/` never runs raw SQL or HTTP, `core/` never imports `features/`.
- Native builds (Android Gradle / iOS Xcode) are required to test ML Kit and biometrics on real devices/emulators.
- All packages will be installed via `npx expo install` where Expo-managed and verified with `npx expo-doctor`.
