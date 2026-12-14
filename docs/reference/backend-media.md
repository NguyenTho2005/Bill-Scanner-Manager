# Vòng đời media

Media API xử lý upload intent, complete, download intent và xóa metadata. Binary đi qua storage URL tạm; không ghi URL ký sẵn vào log. Client media backup hoàn tất metadata sau upload; test bao phủ quan hệ media với sync.

## Nguồn

- `backend/app/modules/media/router.py`
- `backend/app/modules/media/service.py`
- `mobile/src/features/transaction/data/mediaBackupService.ts`
- `backend/tests/integration/test_media.py`

