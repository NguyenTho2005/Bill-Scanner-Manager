# Phân tích VietQR

Parser EMVCo nằm trong domain và route camera thu payload. Parser có thể kiểm tra mà không gọi server; QR lỗi/tag lạ cần fallback an toàn. Kết quả điền bản nháp, không phải giao dịch đã xác nhận.

## Nguồn

- `mobile/src/features/transaction/domain/vietQrParser.ts`
- `mobile/src/features/transaction/domain/__tests__/vietQrParser.test.ts`
- `mobile/app/qr-scan.tsx`

