# Rate limit

SlowAPI limiter được cấu hình ở `core/rate_limit.py` và gắn vào app. Mức giới hạn khai báo theo endpoint, không nhất thiết toàn cục. Bộ đếm in-process không tự chia sẻ giữa nhiều worker; handler 429 có retryable envelope.

## Nguồn

- `backend/app/core/rate_limit.py`
- `backend/app/main.py`
- `backend/tests/integration/test_oidc_devices_ratelimit.py`

