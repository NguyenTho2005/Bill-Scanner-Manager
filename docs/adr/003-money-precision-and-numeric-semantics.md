# ADR-003: Money Precision & PostgreSQL NUMERIC(18,4) Semantics

- **Date:** 2026-11-28
- **Status:** Accepted
- **Deciders:** Migration Architect

## Context

The canonical FastAPI backend stores financial amounts (`transactions.amount`, `budgets.amount_limit`, `receipt_extractions.*`, `receipt_line_items.*`) as PostgreSQL `NUMERIC(18,4)` and serializes them in sync payloads as canonical decimal strings (e.g., `"30000.0000"`). The legacy Flutter client used IEEE-754 `double` (`REAL` in SQLite). Using JavaScript `number` as the financial source of truth risks floating-point drift and rounding mismatches during sync or multi-item aggregation.

## Decision

1. **Canonical Storage & Domain Representation:** Store monetary values in SQLite `TEXT` columns (e.g., `"45000.0000"`) and represent money in TypeScript domain entities as canonical `DecimalString` (`NUMERIC(18,4)` compatible, scale ≤ 4) backed by `bigint` scaled integer arithmetic (`10^4` = 10,000 sub-units per currency unit).
2. **Arithmetic:** All sums, differences, budget percentages, forecasts, and totals use exact `bigint` scaled arithmetic (`scale = 4`), converting to display numbers/strings only at the UI presentation boundary (`toVnd()`).
3. **Transport Mapping:** API snake_case boundary preserves canonical decimal strings (`"30000.0000"`) without float coercion; tolerates numeric JSON inputs when parsing legacy exports by parsing string representations rather than float multiplication.

## Consequences

- Zero IEEE-754 rounding drift across offline aggregations, exports, and server sync round-trips.
- Full round-trip fidelity with PostgreSQL `NUMERIC(18,4)`.
- UI helpers (`AmountNumpad`, charts) convert explicitly at presentation boundaries.
