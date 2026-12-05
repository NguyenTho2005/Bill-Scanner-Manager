# ADR-004: On-Device ML Kit Adapter & Expo Development Build Strategy

- **Date:** 2026-11-28
- **Status:** Accepted (pending real-device native build verification)
- **Deciders:** Migration Architect

## Context

Product Snap (image labeling + optional price OCR) and Receipt Scan (Vietnamese/Latin text recognition + `VietnameseReceiptParser`) must run 100% on-device by default, keeping `raw_text` strictly local. Backend `/v1/ocr/jobs*` endpoints return HTTP 501 placeholders.

Phase 0 npm registry inspection confirmed:
- `@infinitered/react-native-mlkit-text-recognition@5.0.1` (MIT, `peerDependencies: expo *, react *, react-native *`)
- `@infinitered/react-native-mlkit-image-labeling@5.0.0` (MIT, `peerDependencies: expo *, react *, react-native *`)

Because these rely on native ML Kit SDKs, they cannot run inside standard Expo Go.

## Decision

1. **Domain Port / Adapter Pattern:** Define pure domain interfaces (`ProductClassifier`, `ReceiptOcrService`, `PriceOcrService`) in `mobile/src/core/ai/ports.ts`. Keep `VietnameseReceiptParser`, `PriceTextExtractor`, and `LabelToCategoryMapper` as pure TypeScript domain logic ported with golden fixtures from Flutter tests.
2. **Native Adapter Integration:** Integrate `@infinitered/react-native-mlkit-text-recognition` and `@infinitered/react-native-mlkit-image-labeling` behind runtime capability detection in `mobile/src/core/ai/mlkit-adapters.ts`.
3. **Graceful Degradation:** If native ML Kit is unavailable (e.g., Expo Go preview, simulator without Play Services, or missing native link), adapters return a typed `NativeModuleUnavailable` failure so Product Snap / Receipt Scan seamlessly guide the user into manual edit/confirmation without blocking expense entry. Never silently fall back to cloud OCR.
4. **Validation Gate:** Real-device Android/iOS testing of ML Kit Vietnamese OCR and image labeling via an Expo Development Build is required before release sign-off.

## Consequences

- Pure AI parsers (`VietnameseReceiptParser`, `PriceTextExtractor`, `LabelToCategoryMapper`) are 100% unit-testable in Jest without native runtime.
- Native OCR/labeling remains cleanly isolated and swappable.
