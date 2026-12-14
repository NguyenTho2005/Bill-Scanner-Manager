# OCR cloud hiện trạng

OCR module có router/schema/service/interface nhưng mức sẵn sàng thể hiện trong endpoint/test, không từ tên module. Đối chiếu status code và response trước khi tích hợp client. Raw OCR là dữ liệu nhạy cảm; không log hoặc đưa vào sync.

## Nguồn

- `backend/app/modules/ocr/router.py`
- `backend/app/modules/ocr/schemas.py`
- `mobile/src/core/ai/cloudVisionAdapter.ts`
- `backend/tests/integration/test_ocr_vision.py`

