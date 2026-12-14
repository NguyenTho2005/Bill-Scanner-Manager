# Trích xuất hóa đơn

Parser receipt/price nhận OCR text và đưa ra merchant, ngày, tổng, line item cùng confidence. Đây là gợi ý cần review. Raw text được lưu cục bộ; không serialize vào sync payload.

## Nguồn

- `mobile/src/core/ai/vietnameseReceiptParser.ts`
- `mobile/src/core/ai/priceTextExtractor.ts`
- `mobile/src/features/receipt-scan/domain/entities/receipt.ts`
- `mobile/src/core/database/schema.ts`

