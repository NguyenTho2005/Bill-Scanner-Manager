# Hướng Dẫn Chạy, Demo & Kiểm Thử BillTracker

> **Lưu ý kiến trúc hiện tại:** Ứng dụng di động nằm ở `mobile/` và chạy **100% trên Expo Go (SDK 58)**; Backend nằm ở `backend/` (`FastAPI` + `PostgreSQL` + `MinIO`). Thư mục `bill_tracker/` là bản Flutter cũ chỉ giữ lại để tham chiếu, không sử dụng.

---

## 1. Yêu cầu môi trường

**Không cần** cài Android Studio, Gradle, hay máy ảo Emulator. Chỉ cần chuẩn bị:

- **Mobile (`mobile/`):**
  - Node.js và `npm`
  - Điện thoại cài sẵn ứng dụng **Expo Go** (Android hoặc iOS)
- **Backend (`backend/` — chỉ cần khi dùng Cloud Sync, Media Backup, Dev Auth, hoặc AI phía server):**
  - Docker và Docker Compose
  - `cloudflared` (chỉ cần nếu chạy `./start-expo-demo.sh` chế độ `--tunnel` mặc định khi điện thoại dùng 4G hoặc khác mạng Wi-Fi với máy tính)

---

## 2. Cách chạy nhanh trọn gói (`start-expo-demo.sh`)

Script `./start-expo-demo.sh` ở thư mục gốc khởi động đồng thời Backend (`postgres`, `minio`, `minio-setup`, `api`) và Frontend (`Expo Go`), tự đồng bộ `EXPO_PUBLIC_API_BASE_URL` cho `mobile/.env` (có sao lưu để khôi phục khi tắt), và tự dọn sạch khi thoát.

### Khởi động
- **Chế độ Tunnel (mặc định — điện thoại dùng 4G hay Wi-Fi nào cũng quét được):**
  ```bash
  ./start-expo-demo.sh
  ```
  *(Tương đương `./start-expo-demo.sh --tunnel`)*
- **Chế độ LAN (điện thoại và máy tính chung mạng Wi-Fi):**
  ```bash
  ./start-expo-demo.sh --lan
  ```
- **Chỉ kiểm tra & dựng sẵn Backend (chưa bật Metro/Expo):**
  ```bash
  ./start-expo-demo.sh --check
  ```

**Dấu hiệu chạy thành công:**
- Backend vượt qua kiểm tra `http://localhost:8000/health/ready`.
- Terminal chạy `EXPO_NO_TELEMETRY=1 npx expo start ... --go` và hiển thị mã QR Expo Go. Dùng **Expo Go** (Android) hoặc **Camera** (iOS) quét QR để mở app.

### Tắt sạch 100% (không chạy ngầm, giữ nguyên dữ liệu)
- **Cách chuẩn:** Nhấn `Ctrl+C` **đúng 1 lần** ngay tại terminal đang chạy `./start-expo-demo.sh`. Script dùng `trap cleanup EXIT INT TERM HUP` (với cờ chống chạy lặp `CLEANUP_DONE=0`) và thực hiện lần lượt:
  - `[CLEANUP 1/4] Đang dừng Expo / Metro...`
  - `[CLEANUP 2/4] Đang dừng Cloudflare Tunnel & tiến trình con...`
  - `[CLEANUP 3/4] Đang dừng Docker Backend (giữ nguyên volume dữ liệu)...` *(chạy `docker compose -f backend/docker-compose.yml down --remove-orphans`, tuyệt đối không dùng `-v` nên dữ liệu PostgreSQL & MinIO vẫn còn)*
  - `[CLEANUP 4/4] Đang khôi phục cấu hình & dọn file tạm...`
  - `[CLEANUP] Đã tắt sạch toàn bộ dịch vụ.`
- **Fallback (tắt từ terminal khác hoặc khi kẹt tiến trình cũ):**
  ```bash
  ./start-expo-demo.sh --stop
  ```

### Xác nhận không còn tiến trình hay container chạy ngầm
```bash
docker compose -f backend/docker-compose.yml ps
ss -ltnp | grep -E '8000|5432|9000|9001|8081' || true
pgrep -af 'cloudflared|expo start' || true
```
**Dấu hiệu tắt sạch:** Cả 3 lệnh đều không còn container đang chạy, không có port nào trong danh sách còn lắng nghe, và không còn tiến trình `cloudflared` hay `expo start`.

---

## 3. Chạy riêng lẻ

### A. Chạy riêng Mobile (thuần Offline / Local-first)
Phù hợp để test nhanh giao diện, VietQR offline, ngân sách, chi tiêu định kỳ, khóa app mà không cần bật Docker:

```bash
cd mobile
cp .env.example .env   # Bỏ qua nếu đã có; để trống EXPO_PUBLIC_API_BASE_URL=
npm install
npm start              # Tương đương: npx expo start --go
```

Một số lệnh phụ trợ trong `mobile/package.json`:
- Xóa cache Metro khi giao diện/env không ăn thay đổi: `npx expo start --go -c`
- Mở trực tiếp trên thiết bị Android/iOS qua Expo Go: `npm run android` (`expo start --go --android`) hoặc `npm run ios` (`expo start --go --ios`)
- Chạy bản Web: `npm run web` (hoặc kèm proxy headers: `npm run web:proxy`)

**Dấu hiệu thành công:** Metro bundler mở trên port `8081`, hiển thị mã QR, app nạp bình thường trên Expo Go mà không đòi kết nối backend.

### B. Chạy riêng Backend (`backend/`)
```bash
cd backend
cp .env.example .env   # Bỏ qua nếu đã có; kiểm tra lại các biến CHANGE_ME nếu cần
make up-detached       # Hoặc `make up` nếu muốn xem log trực tiếp ở foreground
make migrate           # Chạy Alembic migration lên head
make seed              # Nạp dữ liệu dev mẫu
make health-ready      # Kiểm tra readiness
```

Dừng Backend an toàn (giữ nguyên dữ liệu PostgreSQL và MinIO):
```bash
cd backend
make down
```

> [!WARNING]
> **Không dùng `make down-clean`** trừ khi bạn chủ ý muốn xóa sạch dữ liệu, vì target này chạy `docker compose down -v` và sẽ xóa mất toàn bộ volume `postgres_data` và `minio_data`.

**Dấu hiệu thành công:** `make health` và `make health-ready` trả kết quả khỏe mạnh; `make down` đưa stack về trạng thái dừng hoàn toàn.

---

## 4. Bảng dịch vụ, Ports & URL kiểm tra sống

| Dịch vụ / Thành phần | Port | URL / Lệnh kiểm tra | Ghi chú |
|---|---:|---|---|
| **FastAPI Backend (`api`)** | `8000` | `http://localhost:8000/docs` (Swagger)<br>`http://localhost:8000/health`<br>`http://localhost:8000/health/ready`<br>`http://localhost:8000/health/version` | Hoặc `make health` / `make health-ready` trong `backend/` |
| **PostgreSQL (`postgres`)** | `5432` | `make psql` (trong `backend/`) | Volume `postgres_data` |
| **PostgreSQL Test** *(chỉ khi chạy `make test-pg`)* | `5433` | `TEST_DATABASE_URL` trong `backend/Makefile` | Dùng database `billtracker_test` |
| **MinIO S3 API (`minio`)** | `9000` | Endpoint nội bộ & public S3 | Volume `minio_data`, bucket `billtracker-media` |
| **MinIO Console (`minio`)** | `9001` | `http://localhost:9001` (hoặc `make minio-console`) | Giao diện quản trị bucket MinIO |
| **Expo / Metro Bundler** | `8081` | `http://localhost:8081` | Phục vụ bundle JS cho Expo Go |

---

## 5. Biến môi trường chính (`.env`)

Tuyệt đối không commit file `.env` thật. Chỉ sao chép từ các file mẫu `.env.example`:

### Mobile (`mobile/.env` từ `mobile/.env.example`)
- `EXPO_PUBLIC_APP_ENV=development`
- `EXPO_PUBLIC_API_BASE_URL=` — Để trống để chạy offline/local-first. Khi chạy `./start-expo-demo.sh`, script tự sao lưu file hiện tại và gán tạm URL tunnel/LAN, sau đó tự khôi phục khi thoát.
- `EXPO_PUBLIC_GOOGLE_CLIENT_ID=` — Tùy chọn cho đăng nhập Google.
- `EXPO_PUBLIC_APPLE_CLIENT_ID=` — Tùy chọn cho đăng nhập Apple.

### Backend (`backend/.env` từ `backend/.env.example`)
- **Cơ bản & DB:** `ENVIRONMENT`, `LOG_LEVEL`, `DATABASE_URL` (giá trị mẫu: `postgresql+asyncpg://billtracker:CHANGE_ME@localhost:5432/billtracker`)
- **JWT & Dev Auth:** `SECRET_KEY=CHANGE_ME_generate_with_secrets_token_urlsafe_64`, `JWT_ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`, `DEV_AUTH_ENABLED`, `DEV_AUTH_MOCK_ISSUER`
- **MinIO / S3 & Presigned URL:**
  - `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY=CHANGE_ME`, `S3_SECRET_KEY=CHANGE_ME`, `S3_UPLOAD_URL_TTL`, `S3_DOWNLOAD_URL_TTL`
  - `S3_PUBLIC_ENDPOINT` — **Quan trọng khi chạy với điện thoại thật:** phải trỏ về URL Cloudflare Tunnel (chế độ `--tunnel`) hoặc LAN IP cổng `9000` (chế độ `--lan`) để Expo Go tải/gửi ảnh qua presigned URL. (`start-expo-demo.sh` tự xử lý biến này khi chạy trọn gói.)
- **Giới hạn & Chính sách:** `MEDIA_MAX_*`, `LLM_*`, `RATE_LIMIT_*`, `SYNC_*`, `ACCOUNT_DELETION_GRACE_DAYS`, `EXPORT_DOWNLOAD_URL_TTL`

---

## 6. Checklist Demo & Test nhanh trên Expo Go

1. **Quét VietQR Offline:** Mở file `demo-qr-samples.html` ở thư mục gốc trên trình duyệt máy tính và quét 4 thẻ mẫu bằng tính năng QR Scan:
   - **1. Highlands Coffee** (`65.000đ` · Ăn uống · Techcombank)
   - **2. WinMart+** (`185.500đ` · Mua sắm · Vietcombank)
   - **3. Petrolimex** (`70.000đ` · Di chuyển · BIDV)
   - **4. VietQR Tĩnh (Quán Cơm Tấm)** (MB Bank · không có Tag 54 — app tự mở Numpad để nhập tay số tiền)
2. **Nhập nhanh nhiều khoản tiếng Việt:** Thử nhập một câu chứa nhiều khoản chi tiêu tiếng Việt tự nhiên để kiểm tra bộ tách nhiều khoản cùng lúc.
3. **Product Snap & Receipt Scan:** Kiểm tra luồng chụp sản phẩm / hóa đơn hoạt động **offline mặc định**; nếu muốn dùng AI nhận diện đám mây, bật tùy chọn **Cloud Vision AI** trong màn hình Cài đặt (`Settings`).
4. **App Lock (Bảo mật ứng dụng):** Vào `Settings`, thiết lập mã PIN và bật xác thực sinh trắc học (nếu thiết bị hỗ trợ).
5. **Ngân sách & Cảnh báo (`Budgets & alerts`):** Tạo ngân sách theo danh mục/tháng và thử vượt các ngưỡng cảnh báo.
6. **Giao dịch định kỳ (`Recurring rules`):** Tạo một quy tắc chi tiêu lặp lại (ví dụ tiền nhà/thuê bao) và kiểm tra lịch chạy.
7. **AI Assistant:** Mở trợ lý để nhập liệu hoặc hỏi đáp nhanh về chi tiêu (hỗ trợ BYO key tùy chọn).
8. **Cloud Sync & Media Backup (cần chạy Backend qua `./start-expo-demo.sh`):** Vào `Settings`, chọn đăng nhập **Dev Auth** (tài khoản `dev_user_alice` qua `/v1/auth/dev-token`), sau đó bật **Cloud Sync** và **Media Backup** để kiểm tra đồng bộ dữ liệu và ảnh hóa đơn lên MinIO.

---

## 7. Lệnh Kiểm thử cho Dev & Xử lý lỗi thường gặp

### Lệnh kiểm thử Backend (`cd backend`)
- Kiểm tra tĩnh toàn bộ (`lint`, `format-check`, `typecheck`):
  ```bash
  make check
  ```
- Chạy bộ test mặc định (unit + integration):
  ```bash
  make test
  ```
- Các nhóm test chuyên biệt trong `backend/Makefile`:
  - `make test-unit`
  - `make test-integration`
  - `make test-security`
  - `make test-sync`
  - `make test-pg` *(chạy với `TEST_DATABASE_URL` trên `localhost:5433/billtracker_test` — cần có PostgreSQL test đang lắng nghe trên port `5433`)*
- Đồng bộ lại tài liệu OpenAPI (`backend/docs/openapi.json`):
  ```bash
  make openapi
  ```

### Lệnh kiểm thử Mobile (`cd mobile`)
```bash
npx tsc --noEmit          # Hoặc: npm run typecheck
npx eslint .              # Hoặc: npm run lint
npx jest --runInBand      # Hoặc: npm test
EXPO_NO_TELEMETRY=1 npx --yes expo-doctor
```
**Dấu hiệu đạt chuẩn:** Cả 4 lệnh đều kết thúc với exit code `0`, `expo-doctor` đạt `20/20`.

### Xử lý lỗi thường gặp

| Triệu chứng / Lỗi | Nguyên nhân phổ biến | Cách khắc phục |
|---|---|---|
| Báo trùng port (`8000`, `5432`, `9000`, `9001`, `8081`) | Phiên demo trước hoặc Docker chưa tắt | Chạy `./start-expo-demo.sh --stop` hoặc kiểm tra bằng `ss -ltnp \| grep -E '8000\|5432\|9000\|9001\|8081' \|\| true` rồi dừng đúng tiến trình |
| Expo Go không kết nối được API khi dùng `--lan` | Mạng Wi-Fi bật AP Isolation hoặc khác subnet | Chuyển sang chế độ mặc định `./start-expo-demo.sh` (`--tunnel`) |
| Sửa code hoặc `.env` nhưng Expo Go vẫn giữ cấu hình cũ | Cache Metro Bundler | Tắt và chạy lại với cờ xóa cache: `cd mobile && npx expo start --go -c` |
| Lỗi quyền ghi thư mục `~/.expo` khi chạy CLI Expo | Môi trường hạn chế quyền ghi `$HOME/.expo` | Chạy kèm biến `EXPO_NO_TELEMETRY=1` (ví dụ `EXPO_NO_TELEMETRY=1 npx expo start --go`; `start-expo-demo.sh` đã tự đặt sẵn) |
| Quên tắt container Docker làm tốn RAM | Bật `make up-detached` hoặc tắt nóng terminal | Chạy `./start-expo-demo.sh --stop` hoặc `cd backend && make down` (không dùng `-v`), sau đó xác nhận bằng `docker compose -f backend/docker-compose.yml ps` |
