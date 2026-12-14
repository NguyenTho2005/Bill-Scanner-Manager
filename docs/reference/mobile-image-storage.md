# Lưu ảnh cục bộ

Image service quản lý file ảnh; `transaction_medias` lưu đường dẫn compressed/thumbnail, hash và metadata. File và row DB cần có vòng đời tương ứng. Không giả định xóa row transaction đã xóa mọi file.

## Nguồn

- `mobile/src/core/storage/imageStorageService.ts`
- `mobile/src/core/database/schema.ts`
- `mobile/app/product-snap.tsx`
- `mobile/app/receipt-scan.tsx`

