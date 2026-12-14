# Hợp nhất kết quả OCR với chỉnh sửa

`aiReviewMerge.ts` hợp nhất gợi ý với giá trị người dùng đã chỉnh; receipt schema giữ cờ edited cho một số trường. Khi thêm field OCR, xác định confidence và precedence để AI không ghi đè xác nhận của người dùng.

## Nguồn

- `mobile/src/features/receipt-scan/domain/aiReviewMerge.ts`
- `mobile/src/features/receipt-scan/domain/entities/receipt.ts`
- `mobile/src/core/database/schema.ts`

