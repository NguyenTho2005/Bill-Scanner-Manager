# Lưu trữ S3-compatible

`media/storage.py` trừu tượng object storage; Compose dùng MinIO local và settings cấp cấu hình. Database lưu metadata/object key, storage giữ byte ảnh. Cleanup phải phối hợp hai nơi và xử lý lỗi riêng.

## Nguồn

- `backend/app/modules/media/storage.py`
- `backend/app/modules/media/service.py`
- `backend/app/config.py`
- `backend/docker-compose.yml`

