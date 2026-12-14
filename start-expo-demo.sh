#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
MOBILE_DIR="$ROOT_DIR/mobile"
COMPOSE_FILE="$BACKEND_DIR/docker-compose.yml"

MODE="tunnel"
CHECK_ONLY=0
STOP_ONLY=0

for arg in "$@"; do
  case "$arg" in
    --lan)
      MODE="lan"
      ;;
    --tunnel)
      MODE="tunnel"
      ;;
    --check)
      CHECK_ONLY=1
      ;;
    --stop)
      STOP_ONLY=1
      ;;
    -h|--help)
      cat <<'EOF'
Sử dụng: ./start-expo-demo.sh [--tunnel | --lan] [--check] [--stop]

  (mặc định) --tunnel : Mở Cloudflare Quick Tunnel cho API (:8000) và MinIO (:9000),
                        cập nhật S3_PUBLIC_ENDPOINT + mobile/.env, chạy Expo Go (--tunnel).
             --lan    : Dùng IP LAN / Personal Hotspot (không cần internet/tunnel),
                        phù hợp khi điện thoại và Laptop cùng Wi-Fi hoặc Hotspot.
             --check  : Dựng Backend + kiểm tra health + cập nhật mobile/.env rồi dọn sạch và thoát.
             --stop   : Dừng cưỡng bức sạch toàn bộ container Docker, tunnel và Expo/Metro
                        còn sót (giữ nguyên volume dữ liệu PostgreSQL và MinIO).
EOF
      exit 0
      ;;
    *)
      echo "[WARN] Tham số không nhận diện: $arg (bỏ qua)"
      ;;
  esac
done

CLEANUP_DONE=0
STARTED_DOCKER=0

CF_API_PID=""
CF_MINIO_PID=""
EXPO_PID=""
CHILD_PIDS=()

PID_FILE="/tmp/billtracker-demo.pids"
CF_API_LOG="/tmp/billtracker-cf-api-$$.log"
CF_MINIO_LOG="/tmp/billtracker-cf-minio-$$.log"

MOBILE_ENV_FILE="$MOBILE_DIR/.env"
MOBILE_ENV_BACKUP=""
MOBILE_ENV_CREATED=0

BACKEND_ENV_FILE="$BACKEND_DIR/.env"
BACKEND_ENV_BACKUP=""
BACKEND_ENV_CREATED=0

record_pid() {
  local pid="$1"
  [[ -z "$pid" ]] && return 0
  CHILD_PIDS+=("$pid")
  printf '%s\n' "$pid" >>"$PID_FILE" 2>/dev/null || true
}

kill_pid_gracefully() {
  local pid="$1"
  [[ -z "$pid" ]] && return 0
  [[ "$pid" == "$$" ]] && return 0
  if ! kill -0 "$pid" 2>/dev/null; then
    return 0
  fi

  kill -TERM "$pid" 2>/dev/null || true
  local i
  for i in $(seq 1 10); do
    if ! kill -0 "$pid" 2>/dev/null; then
      wait "$pid" 2>/dev/null || true
      return 0
    fi
    sleep 0.2
  done

  if kill -0 "$pid" 2>/dev/null; then
    kill -KILL "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
}

kill_matching_patterns() {
  local pattern="$1"
  if ! command -v pgrep >/dev/null 2>&1; then
    return 0
  fi
  local pids=""
  pids="$(pgrep -f "$pattern" 2>/dev/null || true)"
  local p
  for p in $pids; do
    [[ "$p" == "$$" ]] && continue
    kill_pid_gracefully "$p"
  done
}

stop_tunnel_processes() {
  local pid
  for pid in "$CF_API_PID" "$CF_MINIO_PID"; do
    kill_pid_gracefully "$pid"
  done
  CF_API_PID=""
  CF_MINIO_PID=""
  rm -f "$CF_API_LOG" "$CF_MINIO_LOG"
}

restore_env_backups() {
  if [[ "$MOBILE_ENV_CREATED" -eq 1 ]]; then
    rm -f "$MOBILE_ENV_FILE"
  elif [[ -n "$MOBILE_ENV_BACKUP" && -f "$MOBILE_ENV_BACKUP" ]]; then
    cp "$MOBILE_ENV_BACKUP" "$MOBILE_ENV_FILE"
    rm -f "$MOBILE_ENV_BACKUP"
  fi
  MOBILE_ENV_BACKUP=""
  MOBILE_ENV_CREATED=0

  if [[ "$BACKEND_ENV_CREATED" -eq 1 ]]; then
    rm -f "$BACKEND_ENV_FILE"
  elif [[ -n "$BACKEND_ENV_BACKUP" && -f "$BACKEND_ENV_BACKUP" ]]; then
    cp "$BACKEND_ENV_BACKUP" "$BACKEND_ENV_FILE"
    rm -f "$BACKEND_ENV_BACKUP"
  fi
  BACKEND_ENV_BACKUP=""
  BACKEND_ENV_CREATED=0
}

stop_docker_stack() {
  if ! command -v docker >/dev/null 2>&1; then
    return 0
  fi
  if ! docker info >/dev/null 2>&1; then
    echo "[INFO] Docker daemon chưa chạy, bỏ qua bước dừng container."
    return 0
  fi
  if [[ -f "$COMPOSE_FILE" ]]; then
    # Tuyệt đối KHÔNG dùng -v để bảo toàn volume dữ liệu PostgreSQL và MinIO.
    docker compose -f "$COMPOSE_FILE" down --remove-orphans >/dev/null 2>&1 || \
      docker compose -f "$COMPOSE_FILE" down --remove-orphans || true
  fi
}

cleanup() {
  if [[ "$CLEANUP_DONE" -eq 1 ]]; then
    return 0
  fi
  CLEANUP_DONE=1
  set +e
  trap - EXIT INT TERM HUP

  echo ""
  echo "[CLEANUP] Bắt đầu tắt toàn bộ dịch vụ BillTracker..."

  echo "[CLEANUP 1/4] Đang dừng Expo / Metro..."
  if [[ -n "$EXPO_PID" ]]; then
    kill_pid_gracefully "$EXPO_PID"
    EXPO_PID=""
  fi
  kill_matching_patterns "$MOBILE_DIR.*expo start"

  echo "[CLEANUP 2/4] Đang dừng Cloudflare Tunnel & tiến trình con..."
  local pid
  for pid in "${CHILD_PIDS[@]:-}"; do
    kill_pid_gracefully "$pid"
  done
  if [[ -f "$PID_FILE" ]]; then
    while IFS= read -r pid; do
      [[ -n "$pid" ]] && kill_pid_gracefully "$pid"
    done <"$PID_FILE"
  fi
  kill_matching_patterns "cloudflared tunnel --no-autoupdate --url http://localhost:(8000|9000)"

  if [[ "$STARTED_DOCKER" -eq 1 ]]; then
    echo "[CLEANUP 3/4] Đang dừng Docker Backend (giữ nguyên volume dữ liệu)..."
    stop_docker_stack
  else
    echo "[CLEANUP 3/4] Bỏ qua Docker (chưa khởi tạo ở phiên này)."
  fi

  echo "[CLEANUP 4/4] Đang khôi phục cấu hình & dọn file tạm..."
  restore_env_backups
  rm -f "$CF_API_LOG" "$CF_MINIO_LOG" "$PID_FILE"

  echo "[CLEANUP] Đã tắt sạch toàn bộ dịch vụ."
}

trap cleanup EXIT INT TERM HUP

run_stop_mode() {
  CLEANUP_DONE=1
  set +e
  trap - EXIT INT TERM HUP

  echo "============================================================"
  echo "  BillTracker — Dọn sạch toàn bộ dịch vụ (--stop)"
  echo "============================================================"

  echo "[1/3] Đang dừng tiến trình Expo / Metro & Cloudflare Tunnel còn sót..."
  if [[ -f "$PID_FILE" ]]; then
    local pid
    while IFS= read -r pid; do
      [[ -n "$pid" ]] && kill_pid_gracefully "$pid"
    done <"$PID_FILE"
  fi
  kill_matching_patterns "cloudflared tunnel --no-autoupdate --url http://localhost:(8000|9000)"
  kill_matching_patterns "$MOBILE_DIR.*expo start"

  echo "[2/3] Đang dừng Docker Backend (giữ nguyên volume dữ liệu)..."
  stop_docker_stack

  echo "[3/3] Đang dọn file tạm & khôi phục .env backup nếu có..."
  local bak
  for bak in /tmp/billtracker-mobile-env-*.bak; do
    [[ -f "$bak" ]] || continue
    cp "$bak" "$MOBILE_ENV_FILE"
    rm -f "$bak"
  done
  for bak in /tmp/billtracker-backend-env-*.bak; do
    [[ -f "$bak" ]] || continue
    cp "$bak" "$BACKEND_ENV_FILE"
    rm -f "$bak"
  done
  rm -f /tmp/billtracker-cf-api-*.log /tmp/billtracker-cf-minio-*.log "$PID_FILE"

  echo "[DONE] Đã tắt sạch toàn bộ dịch vụ."
  exit 0
}

if [[ "$STOP_ONLY" -eq 1 ]]; then
  run_stop_mode
fi

is_port_in_use() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -ltn 2>/dev/null | awk 'NR>1 {print $4}' | grep -qE "(^|:)${port}$"
    return $?
  fi
  if command -v lsof >/dev/null 2>&1; then
    lsof -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1
    return $?
  fi
  return 1
}

billtracker_owned_ports() {
  # Cổng host đang được publish bởi container của chính BillTracker
  # (vd: 0.0.0.0:5432->5432/tcp, [::]:9000-9001->9000-9001/tcp)
  docker ps --filter "name=^billtracker-" --format '{{.Ports}}' 2>/dev/null |
    tr ',' '\n' |
    sed -nE 's/.*:([0-9]+)(-([0-9]+))?->.*/\1 \3/p' |
    awk 'NF { lo=$1; hi=($2==""?$1:$2); for (i=lo; i<=hi; i++) print i }' |
    sort -u
}

check_ports_available() {
  if [[ -f "$PID_FILE" ]]; then
    local pid
    while IFS= read -r pid; do
      if [[ -n "$pid" && "$pid" != "$$" ]] && kill -0 "$pid" 2>/dev/null; then
        echo "[ERROR] Đã có một phiên demo BillTracker khác đang chạy (PID: $pid)."
        echo "        Hãy bấm Ctrl+C ở terminal đó hoặc chạy: ./start-expo-demo.sh --stop"
        exit 1
      fi
    done <"$PID_FILE"
    rm -f "$PID_FILE"
  fi

  local ports=(8000 5432 9000 9001)
  if [[ "$CHECK_ONLY" -eq 0 ]]; then
    ports+=(8081)
  fi

  local owned_ports
  owned_ports="$(billtracker_owned_ports || true)"

  local occupied=()
  local reused=()
  local p
  for p in "${ports[@]}"; do
    if is_port_in_use "$p"; then
      if [[ -n "$owned_ports" ]] && grep -qx "$p" <<<"$owned_ports"; then
        reused+=("$p")
      else
        occupied+=("$p")
      fi
    fi
  done

  if [[ ${#reused[@]} -gt 0 ]]; then
    echo "[INFO] Cổng ${reused[*]} đang do container BillTracker từ phiên trước giữ — tái sử dụng, không cần --stop."
  fi

  if [[ ${#occupied[@]} -gt 0 ]]; then
    echo "[ERROR] Các cổng sau đang bị chiếm: ${occupied[*]}"
    echo "        Nếu đây là container/Metro cũ của BillTracker còn sót, chạy:"
    echo "          ./start-expo-demo.sh --stop"
    echo "        Hoặc kiểm tra tiến trình đang giữ cổng bằng:"
    echo "          ss -ltnp | grep -E '8000|5432|9000|9001|8081'"
    exit 1
  fi
}

detect_lan_ip() {
  local ip=""
  if command -v ip >/dev/null 2>&1; then
    ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i=1; i<=NF; i++) if ($i=="src") {print $(i+1); exit}}' || true)"
  fi
  if [[ -z "$ip" ]] && command -v hostname >/dev/null 2>&1; then
    ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  fi
  echo "${ip:-localhost}"
}

extract_cf_url() {
  local log_file="$1"
  grep -oE 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' "$log_file" 2>/dev/null | head -n 1 || true
}

start_tunnels() {
  rm -f "$CF_API_LOG" "$CF_MINIO_LOG"
  cloudflared tunnel --no-autoupdate --url http://localhost:8000 >"$CF_API_LOG" 2>&1 &
  CF_API_PID=$!
  record_pid "$CF_API_PID"

  cloudflared tunnel --no-autoupdate --url http://localhost:9000 >"$CF_MINIO_LOG" 2>&1 &
  CF_MINIO_PID=$!
  record_pid "$CF_MINIO_PID"

  local api_url=""
  local minio_url=""
  local i
  for i in $(seq 1 25); do
    api_url="$(extract_cf_url "$CF_API_LOG")"
    minio_url="$(extract_cf_url "$CF_MINIO_LOG")"
    if [[ -n "$api_url" && -n "$minio_url" ]]; then
      API_PUBLIC_URL="$api_url"
      MINIO_PUBLIC_URL="$minio_url"
      return 0
    fi
    sleep 1
  done
  return 1
}

ensure_backend_env() {
  if [[ ! -f "$BACKEND_ENV_FILE" && -f "$BACKEND_DIR/.env.example" ]]; then
    cp "$BACKEND_DIR/.env.example" "$BACKEND_ENV_FILE"
    BACKEND_ENV_CREATED=1
    echo "[INFO] Đã tạo backend/.env tạm từ backend/.env.example"
  elif [[ -f "$BACKEND_ENV_FILE" ]]; then
    BACKEND_ENV_BACKUP="/tmp/billtracker-backend-env-$$.bak"
    cp "$BACKEND_ENV_FILE" "$BACKEND_ENV_BACKUP"
  fi

  if [[ -f "$BACKEND_ENV_FILE" ]]; then
    if grep -q '^DEV_AUTH_ENABLED=' "$BACKEND_ENV_FILE"; then
      sed -i 's/^DEV_AUTH_ENABLED=.*/DEV_AUTH_ENABLED=true/' "$BACKEND_ENV_FILE"
    else
      printf '\nDEV_AUTH_ENABLED=true\n' >> "$BACKEND_ENV_FILE"
    fi
  fi
}

update_mobile_env() {
  local api_url="$1"
  if [[ ! -f "$MOBILE_ENV_FILE" && -f "$MOBILE_DIR/.env.example" ]]; then
    cp "$MOBILE_DIR/.env.example" "$MOBILE_ENV_FILE"
    MOBILE_ENV_CREATED=1
  elif [[ -f "$MOBILE_ENV_FILE" ]]; then
    MOBILE_ENV_BACKUP="/tmp/billtracker-mobile-env-$$.bak"
    cp "$MOBILE_ENV_FILE" "$MOBILE_ENV_BACKUP"
  else
    touch "$MOBILE_ENV_FILE"
    MOBILE_ENV_CREATED=1
  fi

  local tmp_file
  tmp_file="$(mktemp)"
  grep -vE '^(EXPO_PUBLIC_APP_ENV|EXPO_PUBLIC_API_BASE_URL)=' "$MOBILE_ENV_FILE" >"$tmp_file" || true
  {
    echo "EXPO_PUBLIC_APP_ENV=development"
    echo "EXPO_PUBLIC_API_BASE_URL=$api_url"
    cat "$tmp_file"
  } >"$MOBILE_ENV_FILE"
  rm -f "$tmp_file"
}

echo "============================================================"
echo "  BillTracker — Khởi động Demo Expo Go (iPhone / Android)"
echo "  (Bấm Ctrl+C 1 lần để tắt sạch cả Frontend & Backend)"
echo "============================================================"

if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
  echo "[ERROR] Docker daemon không sẵn sàng. Hãy bật Docker Desktop / docker service rồi thử lại."
  exit 1
fi

check_ports_available
: >"$PID_FILE"
ensure_backend_env

API_PUBLIC_URL=""
MINIO_PUBLIC_URL=""
EXPO_FLAGS=(--go -c)

if [[ "$MODE" == "tunnel" ]]; then
  if ! command -v cloudflared >/dev/null 2>&1; then
    echo "[WARN] Không tìm thấy 'cloudflared'. Tự động chuyển sang chế độ --lan."
    MODE="lan"
  elif [[ ! -d "$MOBILE_DIR/node_modules/@expo/ngrok" ]]; then
    echo "[WARN] Thiếu '@expo/ngrok' (bắt buộc cho 'expo start --tunnel'). Tự động chuyển sang --lan."
    echo "       Cài một lần nếu cần demo qua 4G: cd mobile && npm i -D @expo/ngrok@^4.1.0"
    MODE="lan"
  else
    echo "[1/4] Đang mở 2 Cloudflare Quick Tunnel (API :8000 & MinIO :9000)..."
    if start_tunnels; then
      EXPO_FLAGS=(--go --tunnel -c)
      echo "      API Tunnel   : $API_PUBLIC_URL"
      echo "      MinIO Tunnel : $MINIO_PUBLIC_URL"
    else
      echo "[WARN] Không lấy được URL Cloudflare Tunnel kịp thời. Chuyển sang --lan."
      stop_tunnel_processes
      MODE="lan"
    fi
  fi
fi

if [[ "$MODE" == "lan" ]]; then
  LAN_IP="$(detect_lan_ip)"
  API_PUBLIC_URL="http://${LAN_IP}:8000"
  MINIO_PUBLIC_URL="http://${LAN_IP}:9000"
  EXPO_FLAGS=(--go -c)
  echo "[1/4] Chế độ LAN / Hotspot:"
  echo "      API LAN URL   : $API_PUBLIC_URL"
  echo "      MinIO LAN URL : $MINIO_PUBLIC_URL"
fi

echo "[2/4] Khởi động PostgreSQL, MinIO & Backend API (S3_PUBLIC_ENDPOINT=$MINIO_PUBLIC_URL)..."
cd "$BACKEND_DIR"
export S3_PUBLIC_ENDPOINT="$MINIO_PUBLIC_URL"
STARTED_DOCKER=1
docker compose -f "$COMPOSE_FILE" up -d postgres minio minio-setup
docker compose -f "$COMPOSE_FILE" up -d --force-recreate api

echo "[3/4] Chạy migrate & seed dữ liệu mẫu..."
docker compose -f "$COMPOSE_FILE" exec -T api alembic upgrade head
docker compose -f "$COMPOSE_FILE" exec -T api python scripts/seed_dev.py

echo -n "      Đang đợi http://localhost:8000/health/ready "
READY=0
for _ in $(seq 1 45); do
  if curl -sf http://localhost:8000/health/ready >/dev/null 2>&1; then
    READY=1
    break
  fi
  echo -n "."
  sleep 1
done
echo ""
if [[ "$READY" -ne 1 ]]; then
  echo "[ERROR] Backend không sẵn sàng sau 45s. Kiểm tra 'cd backend && docker compose logs api'."
  exit 1
fi
echo "      Backend & MinIO đã sẵn sàng!"

echo "[4/4] Cập nhật mobile/.env (EXPO_PUBLIC_API_BASE_URL=$API_PUBLIC_URL)..."
update_mobile_env "$API_PUBLIC_URL"

echo ""
echo "------------------------------------------------------------"
echo "  HƯỚNG DẪN DEMO TRÊN ĐIỆN THOẠI (EXPO GO):"
echo "  1. Mở app Expo Go và quét mã QR ở dưới."
echo "  2. Tính năng Offline 100% (không cần mạng):"
echo "     - Quét VietQR / Mở file demo-qr-samples.html trên laptop"
echo "     - Nhập đa giao dịch ('Cà phê 45k, Grab 32k, ăn trưa 55k')"
echo "     - Feed, Ngân sách, Báo cáo, Trợ lý offline, Khóa PIN"
echo "  3. Cloud Sync / Media Backup / Cloud Vision AI (opt-in):"
echo "     - Cài đặt -> Đăng nhập Dev -> Bật Đồng bộ / Sao lưu ảnh / Cloud Vision AI"
echo "  4. Bấm Ctrl+C 1 lần khi xong để TẮT SẠCH toàn bộ (không chạy ngầm)."
echo "------------------------------------------------------------"
echo ""

if [[ "$CHECK_ONLY" -eq 1 ]]; then
  echo "[CHECK] Hoàn tất kiểm tra chuẩn bị demo (--check)."
  exit 0
fi

cd "$MOBILE_DIR"
EXPO_NO_TELEMETRY=1 npx expo start "${EXPO_FLAGS[@]}"
