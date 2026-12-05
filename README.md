# BillTracker — Visual Expense Tracker & Smart Receipt Scanner

Ứng dụng di động quản lý chi tiêu cá nhân bằng **hình ảnh**: chụp món đồ hoặc quét hóa đơn để ghi nhận giao dịch nhanh, tự động phân loại bằng AI và xem lại lịch sử như một nhật ký ảnh.

> **Local-first, riêng tư:** toàn bộ luồng cốt lõi hoạt động **offline trên thiết bị**, không bắt buộc liên kết tài khoản ngân hàng. Backend cloud là **opt-in (P1)** — chỉ dùng khi người dùng tự bật Cloud Sync để sao lưu / đồng bộ đa thiết bị.

---

## 1. Sản phẩm làm gì?

| Vấn đề | Cách BillTracker giải quyết |
|---|---|
| Nhập giao dịch thủ công chậm, dễ bỏ cuộc | **Product Snap:** chụp ảnh món đồ → nhập số tiền qua numpad → xác nhận trong < 5 giây |
| Danh sách số liệu khô khan, khó nhớ đã mua gì | **Visual Feed / Photo Grid:** xem chi tiêu theo ảnh, màu danh mục, merchant |
| Hóa đơn giấy bị mất, ảnh rải rác trong thư viện | **Receipt Scan:** OCR tự đọc merchant / ngày / tổng tiền / line items, kèm màn hình Review để sửa |
| Không thấy "tiêu tiền đi đâu" | **Budget & Reports:** ngân sách theo danh mục, cảnh báo 80/100/120%, donut chart, xu hướng tháng |
| Lo dùng app tài chính bị thu thập dữ liệu | **Riêng tư:** local-only mặc định, khóa sinh trắc học/PIN, cloud chỉ khi opt-in rõ ràng, export/xóa dữ liệu bất kỳ lúc nào |
| Muốn "hỏi về chi tiêu" / "ghi giao dịch bằng câu" | **Trợ lý chi tiêu (bong bóng chat nổi):** chạm bong bóng ở góc màn hình để mở popup hỏi đáp tổng chi, top khoản, danh mục, ngân sách, so sánh tháng — chạy offline trên thiết bị; tuỳ chọn LLM cloud (BYO key) |

## 2. Tính năng chính (theo PRD)

### MVP — Local / On-device (100% Expo Go)
- [x] **Product Snap & Receipt Scan** — chụp món đồ hoặc hóa đơn (`expo-image-picker`, `expo-image-manipulator`), nhập nhanh hoặc bật **Cloud Vision AI** (opt-in qua `/v1/ocr/*` hoặc BYO key) để nhận diện & điền sẵn thông tin, sửa trước khi lưu
- [x] **VietQR & Multi-Expense Offline** — quét mã VietQR bằng camera (`expo-camera` + parser EMVCo offline) và nhập đa giao dịch từ câu tự nhiên tiếng Việt (`multiExpenseParser`, 100% offline)
- [x] **Visual Transaction Timeline** — Photo Grid, Visual Feed theo ngày, List View, lọc theo danh mục/thời gian, tìm kiếm
- [x] **Budget & Visual Reports** — ngân sách tháng, biểu đồ tròn theo danh mục, top khoản chi, so sánh tháng, dự báo chi tiêu
- [x] **Storage, Privacy & Security** — SQLite (`expo-sqlite` + Drizzle ORM) local-first, khóa sinh trắc học (`expo-local-authentication`) + PIN dự phòng (`expo-secure-store`), nén ảnh/thumbnail

### Backend P1 — Cloud Backup & Sync (opt-in)
- [x] Auth (Apple / Google OIDC + dev mock), quản lý thiết bị, refresh token rotation
- [x] Đồng bộ push/pull theo cursor, idempotency, tombstone khi xóa, xung đột last-write-wins (whole-record)
- [x] Media storage qua pre-signed URL lên S3/MinIO, validate MIME/size/hash phía server
- [x] Export dữ liệu + xóa tài khoản (grace period 30 ngày)
- [ ] **P2:** Cloud OCR fallback (async job) — interface + endpoint placeholder (501)
- [ ] **P3:** Realtime sync, push notification, field-level merge, storage plan/billing

> Chi tiết yêu cầu: [`PRD.md`](PRD.md) (sản phẩm) và [`PRD_BACKEND.md`](PRD_BACKEND.md) (backend/cloud).

## 3. Kiến trúc tổng thể

```text
┌────────────────────────  Mobile (React Native / Expo Go)  ────────────────────────┐
│  UI (Expo Router + React Native)                                                   │
│    ├─ Product Snap  ├─ Receipt Scan  ├─ VietQR / Multi-Expense  ├─ Budget/Reports  │
│    └─ Visual Feed   └─ Transaction   └─ Lock Screen (PIN/Bio)   └─ Settings        │
│                                      │                                             │
│  Core: expo-camera · expo-sqlite (Drizzle) · SecureStore · LocalAuthentication     │
│        Notifications · ImageManipulator · Opt-in CloudVisionAdapter                │
└──────────────────────────────────────┬─────────────────────────────────────────────┘
                                       │  HTTPS + JWT  (chỉ khi đã bật Cloud Sync)
                                       │  pre-signed URL (upload ảnh trực tiếp lên S3)
                                       ▼
┌────────────────────────────  Backend (FastAPI)  ───────────────────────────────────┐
│  Modular monolith: auth · sync (push/pull/bootstrap) · media · privacy ·           │
│                    health · ocr (cloud vision) · assistant                         │
│  PostgreSQL 16 (metadata + change_log)   +   MinIO/S3 (ảnh private)                │
└────────────────────────────────────────────────────────────────────────────────────┘
```

### Nguyên tắc không đổi
1. **Offline-first** — local DB là nguồn đọc/ghi cho UI; server chỉ là bản sao đồng bộ.
2. **Không tin client** — `user_id` luôn lấy từ access token, không nhận từ body; mọi query filter theo user (chống IDOR).
3. **Idempotent** — gửi lại cùng `operationId` không tạo bản ghi trùng.
4. **Least data** — mặc định chỉ backup ảnh nén/thumbnail; ảnh gốc chỉ lên khi người dùng opt-in riêng.
5. **Không ghi đè dữ liệu người dùng đã sửa** bằng kết quả AI.

## 4. Cấu trúc thư mục

```text
BillTracker/
├── mobile/                  # App di động chính (React Native / Expo Go)
│   ├── app/                 # Expo Router screens (tabs, scan, lock, transaction, budget…)
│   ├── src/
│   │   ├── core/            # AI (CloudVisionAdapter), DB (expo-sqlite/Drizzle), DI, security, storage, theme…
│   │   └── features/        # assistant · auth · budget · households · reports · transaction
│   ├── assets/
│   ├── app.config.ts
│   └── package.json
├── backend/                 # API FastAPI + PostgreSQL + MinIO
│   ├── app/modules/         # auth · health · media · ocr · privacy · sync · households · assistant
│   ├── app/db/models/       # user, transaction, category, budget, media, receipt, ai, sync…
│   ├── migrations/          # Alembic
│   ├── tests/               # unit + integration (gồm IDOR/security)
│   └── docs/                # architecture.md, implementation-plan.md
├── bill_tracker/            # App Flutter cũ (chỉ giữ để tham khảo, read-only)
├── start-expo-demo.sh       # Script chạy demo 1 lệnh (Backend + Cloudflare Tunnel/LAN + Expo Go)
├── PRD.md                   # PRD sản phẩm
├── PRD_BACKEND.md           # PRD bổ sung backend/cloud
└── README.md                # ← file này
```

## 5. Công nghệ

| Lớp | Công nghệ chính |
|---|---|
| Mobile | React Native (0.88.1), Expo SDK 58 (100% Expo Go), Expo Router, TypeScript strict |
| Local DB | `expo-sqlite` + Drizzle ORM, `expo-secure-store`, `expo-local-authentication` |
| Vision / QR / NLP | `expo-camera` (VietQR EMVCo offline), `multiExpenseParser` (pure TS), opt-in `cloudVisionAdapter` |
| Camera/ảnh | `expo-image-picker`, `expo-image-manipulator`, `expo-file-system` |
| Backend | Python 3.12+, FastAPI, SQLAlchemy async + Alembic, Pydantic, PyJWT (JWT RS256), `boto3` |
| Hạ tầng (local) | Docker Compose: API + PostgreSQL 16 + MinIO |

## 6. Cách chạy nhanh

Bạn có thể chạy **chỉ mobile trên Expo Go**, **chỉ backend**, hoặc **cả hai** bằng 1 lệnh. Mobile chạy được ngay không cần backend (local-only) và không cần build Gradle/Xcode cục bộ.

### 6.1. Chạy nhanh toàn bộ bằng `./start-expo-demo.sh` (khuyến nghị)

```bash
# Mặc định dùng Cloudflare Quick Tunnel (quét QR bằng Expo Go trên điện thoại)
./start-expo-demo.sh

# Hoặc dùng mạng LAN / Hotspot cùng Wi-Fi
./start-expo-demo.sh --lan
```

### 6.2. Chạy Mobile thủ công (`mobile/` — 100% Expo Go)

```bash
cd mobile
npm install
npx expo start --go       # mở Metro cho Expo Go (quét QR bằng app Expo Go)
npx tsc --noEmit
npx eslint .
npx jest --runInBand
EXPO_NO_TELEMETRY=1 npx expo-doctor
```

### 6.3. Backend (Docker) — xem [`backend/README.md`](backend/README.md)

```bash
cd backend
cp .env.example .env
make up            # API + PostgreSQL + MinIO
make migrate
make seed          # 2 user dev + danh mục + dữ liệu mẫu
# API:    http://localhost:8000   ·  Docs: http://localhost:8000/docs
# MinIO:  http://localhost:9001   (minioadmin / minioadmin)

# Lấy dev token để gọi API:
curl -X POST http://localhost:8000/v1/auth/dev-token \
  -H 'Content-Type: application/json' \
  -d '{"sub":"dev_user_alice","device_name":"Test","device_platform":"ios"}'
```

### 6.4. API chính (P1)

| Nhóm | Endpoint |
|---|---|
| Auth & device | `POST /v1/auth/exchange`, `POST /v1/auth/refresh`, `POST /v1/devices`, `DELETE /v1/devices/{id}` |
| Sync | `POST /v1/sync/push`, `GET /v1/sync/pull?cursor=…`, `GET /v1/sync/bootstrap` |
| Media | `POST /v1/media/upload-intents`, `POST /v1/media/{id}/complete`, `GET /v1/media/{id}/download-intent`, `DELETE /v1/media/{id}` |
| Tài khoản | `GET /v1/me`, `GET /v1/me/export`, `DELETE /v1/me` |
| Khỏe | `GET /health`, `/health/ready`, `/health/version` |

## 7. Luồng đồng bộ (tóm tắt)

1. Mọi thay đổi local được ghi vào bảng `sync_outbox` cùng transaction với entity.
2. Khi online: client **push** batch outbox (tối đa 100 operation) → server validate token/quyền/idempotency → ghi entity + `change_log`.
3. Client **pull** từ `cursor` gần nhất cho đến khi trống (thiết bị mới dùng `bootstrap` phân trang).
4. Xóa = **tombstone** (giữ ≥ 30 ngày, thắng update cũ hơn, tránh "hồi sinh" dữ liệu đã xóa).
5. Conflict (`baseRevision` cũ) → server trả `409 sync_conflict` kèm bản server để client tự xử lý/review.

## 8. Bảo mật & riêng tư — cần nhớ

- Chế độ local-only: **không** gửi request auth/sync/upload/OCR nào.
- Consent tách rời: Cloud Sync · backup media · backup ảnh gốc · cloud OCR/AI · analytics.
- Không log access token, refresh token, pre-signed URL hay nội dung tài chính/OCR thô.
- `DEV_AUTH_ENABLED=true` **chỉ** cho local dev — tắt ở staging/production. Không commit `.env` có secret thật.
- Bucket S3/MinIO phải **private**, chỉ truy cập qua pre-signed URL ngắn hạn.

## 9. Trạng thái & roadmap

| Giai đoạn | Tình trạng |
|---|---|
| MVP mobile (camera → expense, VietQR, Multi-Expense, Visual Feed, Budget, lock) | Đã triển khai trong `mobile/` (100% Expo Go) |
| Backend P1 (auth, sync, media, privacy) | Đã triển khai trong `backend/` |
| P2: Cloud OCR async, job queue, field-level merge | Chưa — placeholder |
| P3: Realtime sync, push notification, billing | Tương lai |

Mục tiêu sản phẩm: ghi nhận giao dịch phổ biến trong **< 5 giây**, AI gợi ý danh mục top-1 **≥ 80%**, OCR tổng tiền sau xác thực **≥ 90%** (chi tiết KPI trong `PRD.md`).

## 10. Tài liệu liên quan

- [`PRD.md`](PRD.md) — yêu cầu sản phẩm, user stories, acceptance criteria, KPI.
- [`PRD_BACKEND.md`](PRD_BACKEND.md) — backend/cloud: data model, API contract, SLO, kế hoạch sprint.
- [`backend/docs/architecture.md`](backend/docs/architecture.md) — kiến trúc backend.
- [`backend/docs/implementation-plan.md`](backend/docs/implementation-plan.md) — task backlog backend.
- [`Use.md`](Use.md) — hướng dẫn chi tiết các lệnh chạy Expo Go & Backend.
- [`backend/README.md`](backend/README.md) — hướng dẫn chạy/seed/test backend.

## 11. Đóng góp

1. Đọc PRD liên quan trước khi làm tính năng mới; cập nhật acceptance criteria nếu hành vi thay đổi.
2. Mobile: `npx tsc --noEmit`, `npx eslint .`, `npx jest --runInBand` và `npx expo-doctor` trước khi commit.
3. Backend: `make check` (ruff + format + mypy) và `make test` (gồm security/IDOR) trước khi mở PR.
4. Không commit `.env`, secret, hoặc file build/cache (`build/`, `__pycache__/` đã có trong `.gitignore`).
