# API Contract Snapshot — Canonical FastAPI Backend

- **Source:** `/backend/app/main.py`, `/backend/app/modules/*/router.py`, `/backend/app/modules/sync/schemas.py`
- **Captured:** 2026-11-28
- **OpenAPI export blocker discovered:** Running `python scripts/export_openapi.py` fails with `PydanticUserError` on `ForwardRef('AssistantChatRequest')` in `app/modules/assistant/router.py` (to be resolved in Phase 10 backend hardening).

## Global Conventions

- **Base path:** `/v1` (except `/health`, `/health/ready`, `/health/version`)
- **Payload casing:** `snake_case` across all request/response models (error envelope uses `requestId` camelCase).
- **Headers:** `Authorization: Bearer <access_jwt>`, `X-Request-ID` echoed/generated (ULID), `X-Device-ID` where device-scoped.
- **Error envelope:**
  ```json
  {
    "error": {
      "code": "string",
      "message": "string",
      "requestId": "string",
      "retryable": false,
      "detail": {}
    }
  }
  ```

## Endpoint Surface

| Group | Endpoints | Auth / Guards |
|---|---|---|
| Health | `GET /health`, `GET /health/ready`, `GET /health/version` | Public |
| Auth | `POST /v1/auth/exchange`, `POST /v1/auth/refresh`, `POST /v1/auth/dev-token` (dev only) | Public (`dev-token` blocked in prod) |
| Devices | `POST /v1/devices`, `GET /v1/devices`, `DELETE /v1/devices/{device_id}` | JWT (`get_current_user`) |
| Sync | `POST /v1/sync/push` (≤100 ops), `GET /v1/sync/pull` (cursor=`seq_%018d`, limit≤200), `GET /v1/sync/bootstrap` (page, page_size≤100) | JWT + active `Device` (`push`) / JWT (`pull`, `bootstrap`) |
| Budgets | `GET /v1/budgets`, `POST /v1/budgets`, `GET /v1/budgets/{id}`, `DELETE /v1/budgets/{id}` | JWT |
| Households | `POST /v1/households`, `GET /v1/households`, `GET /v1/households/{id}`, `POST /v1/households/invites/accept`, `POST /v1/households/{id}/invites`, `DELETE /v1/households/{id}/members/{uid}`, `GET/POST /v1/households/{id}/budgets`, `GET /v1/households/{id}/transactions` | JWT + membership / owner role |
| Media | `POST /v1/media/upload-intents`, `POST /v1/media/{id}/complete`, `GET /v1/media/{id}/download-intent`, `DELETE /v1/media/{id}` | JWT (+ active device for complete/delete) |
| Privacy | `GET /v1/me`, `GET /v1/me/export`, `GET /v1/me/export/{job_id}`, `DELETE /v1/me` | JWT (`DELETE /v1/me` requires `auth_time < 5m`) |
| Assistant | `POST /v1/assistant/chat` | JWT + rate limit (503 if unconfigured) |
| OCR (P2 stub) | `POST /v1/ocr/jobs`, `GET /v1/ocr/jobs/{id}`, `DELETE /v1/ocr/jobs/{id}` | JWT (returns 501) |

## Sync Entity Contract

Supported `entity_type` literals (`backend/app/modules/sync/schemas.py`):
`transaction`, `category`, `budget`, `media`, `receipt_extraction`, `receipt_line_item`, `ai_inference`.

Server-stripped fields (`serialize_entity`): `user_id`, `object_key`, `thumbnail_key`. Shared transactions inject `created_by_user_id` and `created_by_name`.
`receipt_extractions` intentionally omits `raw_text` on the server.
