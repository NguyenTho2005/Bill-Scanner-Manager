# Theme và lỗi ứng dụng

Theme tokens/provider/store tập trung style dùng chung. `AppFailure` biểu diễn lỗi có cấu trúc để UI chuyển thành thông báo; không dùng exception thô làm hợp đồng giữa tầng repository và screen.

## Nguồn

- `mobile/src/core/theme/tokens.ts`
- `mobile/src/core/theme/ThemeProvider.tsx`
- `mobile/src/core/errors/AppFailure.ts`
- `mobile/src/shared/components/__tests__/uiComponents.test.tsx`

