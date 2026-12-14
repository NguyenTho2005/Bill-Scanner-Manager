# Hướng Dẫn Chạy & Sử Dụng BillTracker

> **Kiến trúc:** `mobile/` = app **Expo Go (SDK 58, managed workflow)** — không có thư mục `android/`/`ios/`.
> `backend/` = `FastAPI` + `PostgreSQL` + `MinIO` chạy bằng Docker.
> `bill_tracker/` = bản Flutter cũ, **không dùng**, chỉ để tham chiếu — bỏ qua hoàn toàn.

---

## 1. Cần gì — không cần gì

**Cần:**

- Node.js + `npm`
- Docker (để chạy backend)
- Điện thoại cài sẵn **Expo Go** (Android) hoặc app **Camera** (iOS)

**KHÔNG cần:**

- ❌ Android Studio, Android SDK, AVD/Emulator, `gradle`, JDK
- ❌ Xcode / macOS
- ❌ Build file `.apk` hay dev build

**Vì sao:** Metro chỉ đẩy JS bundle qua Wi-Fi vào app Expo Go đã cài trên máy; toàn bộ native module
(`expo-camera`, `expo-sqlite`, `expo-secure-store`, `expo-image-picker`, `expo-notifications`,
`expo-local-authentication`…) đã có sẵn bên trong Expo Go. Không biên dịch native trên máy.

**Chỉ khi nào mới cần build APK:** dùng native module không có trong Expo Go, cần **push notification từ xa**,
hoặc phát hành lên Google Play. Lúc đó dùng `npx eas build -p android` (build trên cloud, **vẫn không cần**
Android SDK local). Thông báo của app hiện tại là **local**, chạy tốt trong Expo Go.

---

## 2. Chạy trọn gói bằng 1 lệnh

```bash
./start-expo-demo.sh
```

Script tự làm: kiểm tra Docker → (thử) mở tunnel → dựng `postgres`, `minio`, `minio-setup`, `api` →
`alembic upgrade head` → seed dữ liệu mẫu → chờ `http://localhost:8000/health/ready` → ghi `mobile/.env`
(`EXPO_PUBLIC_API_BASE_URL`) → chạy `expo start --go`.

| Lệnh | Dùng khi |
|---|---|
| `./start-expo-demo.sh --lan` | Điện thoại và laptop **chung Wi-Fi / hotspot** (khuyến nghị, nhanh và ổn định nhất) |
| `./start-expo-demo.sh` | Mặc định: thử Cloudflare Tunnel để dùng được cả 4G |
| `./start-expo-demo.sh --check` | Chỉ dựng backend, kiểm tra health, cập nhật `mobile/.env` rồi tự dọn và thoát |
| `./start-expo-demo.sh --stop` | Tắt cưỡng bức mọi thứ còn sót (giữ nguyên dữ liệu) |
| `./start-expo-demo.sh -h` | Xem trợ giúp |

> **Về chế độ tunnel:** cần có `cloudflared` **và** `@expo/ngrok`.
> Máy hiện tại **thiếu `@expo/ngrok`** nên script tự in `[WARN]` và chuyển sang `--lan`.
> Muốn demo qua 4G, cài một lần: `cd mobile && npm i -D @expo/ngrok@^4.1.0`.
> Khi dùng `--lan`, điện thoại phải chung Wi-Fi với laptop (Wi-Fi bật AP Isolation thì không vào được).

**Dấu hiệu thành công:**

- Log có `[4/4] Cập nhật mobile/.env...` và `Backend & MinIO đã sẵn sàng!`
- Terminal hiện **mã QR**: quét bằng **Expo Go** (Android) hoặc **Camera** (iOS).
- Nếu QR không hiện sau ~10s, bấm `r` để reload, hoặc `Ctrl+C` rồi chạy lại.

---

## 3. Tắt sạch (không chạy ngầm, không mất dữ liệu)

**Cách chuẩn:** bấm `Ctrl+C` **đúng 1 lần** tại terminal đang chạy script. Cleanup sẽ:

1. Dừng Expo / Metro
2. Dừng Cloudflare Tunnel & tiến trình con
3. `docker compose down --remove-orphans` — **không có `-v`**, volume `postgres_data` / `minio_data` vẫn còn
4. Khôi phục `.env` đã sao lưu & xóa file tạm

**Fallback** khi kẹt tiến trình cũ:

```bash
./start-expo-demo.sh --stop
```

**Kiểm chứng đã tắt sạch:**

```bash
docker compose -f backend/docker-compose.yml ps
ss -ltnp | grep -E '8000|5432|9000|9001|8081' || true
pgrep -af 'cloudflared|expo start' || true
```

> [!WARNING]
> **Không bao giờ** dùng `make down-clean`, `docker compose down -v` hay `docker volume prune` —
> sẽ xóa sạch dữ liệu PostgreSQL & MinIO.

---

## 4. Sử dụng app (demo checklist)

| # | Việc cần thử | Cách làm |
|---|---|---|
| 1 | **Quét VietQR offline** | Mở `demo-qr-samples.html` trên laptop → chọn QR Scan trên app → quét 4 thẻ mẫu (Highlands 65k, WinMart+ 185,5k, Petrolimex 70k, quán cơm không có số tiền → app mở numpad) |
| 2 | **Nhập nhiều khoản** | Nhập `Cà phê 45k, Grab 32k, ăn trưa 55k` → phải tách thành 3 giao dịch |
| 3 | **Chụp ảnh sản phẩm / hóa đơn** | Hai nút chụp luôn hiển thị; chạy **offline**; muốn AI đám mây thì bật `Cloud Vision AI` trong Cài đặt |
| 4 | **Khóa app** | Cài đặt → đặt mã PIN → bật sinh trắc học (nếu máy hỗ trợ) |
| 5 | **Ngân sách & cảnh báo** | Tạo ngân sách theo danh mục/tháng, chi vượt ngưỡng để xem cảnh báo |
| 6 | **Chi tiêu định kỳ** | Tạo rule lặp lại (tiền nhà, thuê bao…) và kiểm tra lịch chạy |
| 7 | **Trợ lý AI** | Hỏi nhanh về chi tiêu (offline, hoặc nhập BYO key) |
| 8 | **Cloud Sync / Media Backup** | Cài đặt → đăng nhập **Dev Auth** (`dev_user_alice`) → bật Đồng bộ & Sao lưu ảnh để đẩy dữ liệu lên MinIO |

**Dữ liệu nằm ở đâu:** SQLite ngay trên điện thoại (`billtracker_rn.sqlite`) + ảnh trong
`<Documents>/bill_tracker_images/`. **Không** có DB cloud kiểu Supabase; gỡ app = mất dữ liệu local.

---

## 5. Chạy riêng lẻ

### A. Chỉ Mobile (offline / local-first, không cần Docker)

```bash
cd mobile
npm install
npm start          # = npx expo start --go
```

- Xóa cache Metro khi code/`.env` không ăn: `npx expo start --go -c`
- Mở thẳng trên máy đã nối: `npm run android` / `npm run ios`
- Bản web: `npm run web` (kèm proxy header: `npm run web:proxy`)

### B. Chỉ Backend

```bash
cd backend
cp .env.example .env     # bỏ qua nếu đã có
make up-detached         # hoặc `make up` để xem log trực tiếp
make migrate             # alembic upgrade head
make seed                # dữ liệu dev mẫu
make health-ready
```

Dừng an toàn: `cd backend && make down` (giữ nguyên dữ liệu).

---

## 6. Ports & URL kiểm tra sống

| Thành phần | Port | URL / Lệnh |
|---|---:|---|
| **FastAPI (`api`)** | `8000` | `/docs`, `/health`, `/health/ready`, `/health/version` |
| **PostgreSQL** | `5432` | `make psql` — volume `postgres_data` |
| **PostgreSQL test** (khi `make test-pg`) | `5433` | DB `billtracker_test` |
| **MinIO S3 API** | `9000` | volume `minio_data`, bucket `billtracker-media` |
| **MinIO Console** | `9001` | `http://localhost:9001` |
| **Expo / Metro** | `8081` | `http://localhost:8081` |

---

## 7. Biến môi trường chính

Không commit `.env` thật; chỉ copy từ `.env.example`.

**`mobile/.env`**

- `EXPO_PUBLIC_APP_ENV=development`
- `EXPO_PUBLIC_API_BASE_URL=` — để trống = offline thuần. `start-expo-demo.sh` tự gán URL LAN/tunnel
  và **tự khôi phục** khi thoát.
- `EXPO_PUBLIC_GOOGLE_CLIENT_ID`, `EXPO_PUBLIC_APPLE_CLIENT_ID` — tùy chọn cho đăng nhập mạng xã hội.

**`backend/.env`**

- DB & log: `ENVIRONMENT`, `LOG_LEVEL`, `DATABASE_URL`
- Auth: `SECRET_KEY`, `JWT_ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`,
  `DEV_AUTH_ENABLED`, `DEV_AUTH_MOCK_ISSUER`
- MinIO/S3: `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`,
  `S3_UPLOAD_URL_TTL`, `S3_DOWNLOAD_URL_TTL`, `S3_PUBLIC_ENDPOINT`
  (script tự set theo LAN/tunnel để điện thoại tải được ảnh qua presigned URL)
- Giới hạn: `MEDIA_MAX_*`, `LLM_*`, `RATE_LIMIT_*`, `SYNC_*`, `ACCOUNT_DELETION_GRACE_DAYS`

> [!NOTE]
> **Cloud AI phía server:** điền `LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY` trong `backend/.env`
> (`docker-compose.yml` đọc qua `env_file: .env`), rồi `cd backend && docker compose up -d --build api`.
> Với Gemini: `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`,
> `LLM_MODEL=gemini-2.5-flash`. Trong app phải **đăng nhập** và bật "Nhận diện ảnh bằng Cloud AI";
> nếu không đăng nhập, app dùng BYO key nhập trong Cài đặt.

---

## 8. Kiểm thử

**Backend** (`cd backend`):

```bash
make check          # lint + format-check + typecheck
make test           # unit + integration
make test-unit | make test-integration | make test-security | make test-sync
make openapi        # đồng bộ backend/docs/openapi.json
```

**Mobile** (`cd mobile`):

```bash
npm run typecheck
npm run lint
npm test
EXPO_NO_TELEMETRY=1 npx --yes expo-doctor
```

Tất cả phải exit code `0`; `expo-doctor` đạt `20/20`.

---

## 9. Xử lý lỗi thường gặp

| Triệu chứng | Nguyên nhân | Cách khắc phục |
|---|---|---|
| Báo trùng port `8000/5432/9000/9001/8081` | Container/Metro cũ còn sống | Nếu là container BillTracker, script **tự tái sử dụng**. Còn lại: `./start-expo-demo.sh --stop`, rồi `ss -ltnp \| grep -E '8000\|5432\|9000\|9001\|8081'` để tìm tiến trình lạ |
| App báo `Failed to find a reliable PRNG (PRNG_DETECT)` | Thư viện ID cần `crypto.getRandomValues` (Hermes không có) | Đã sửa bằng `expo-crypto` trong `mobile/src/core/utils/id.ts`. Nếu tái xuất hiện sau khi đổi code: `npx expo start --go -c` để xóa cache Metro |
| `--lan` nhưng Expo Go không kết nối được Metro/API | Wi-Fi bật AP Isolation hoặc khác subnet | Bật hotspot từ laptop và nối điện thoại vào, hoặc cài `@expo/ngrok` rồi chạy chế độ tunnel |
| Sửa code/`.env` mobile mà app không đổi | Cache Metro | `cd mobile && npx expo start --go -c` |
| Sửa code backend mà API vẫn trả schema/logic cũ | Image `api` chưa build lại | `cd backend && docker compose up -d --build api` |
| Cloud AI trả `400/401` | Thiếu key, sai `LLM_BASE_URL`, hoặc chưa đăng nhập | Kiểm tra 3 biến `LLM_*` trong `backend/.env`, rebuild `api`, đăng nhập trong app rồi bật Cloud AI |
| Lỗi quyền ghi `~/.expo` khi chạy Expo CLI | `$HOME` bị hạn chế quyền | Thêm `EXPO_NO_TELEMETRY=1` (script đã đặt sẵn) |
| Docker chiếm RAM sau khi demo | Quên tắt | `./start-expo-demo.sh --stop` hoặc `cd backend && make down` |
