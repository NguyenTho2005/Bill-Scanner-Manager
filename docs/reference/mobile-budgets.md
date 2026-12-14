# Ngân sách và dự báo

Budget entity/repository lưu decimal amount, kỳ và ngưỡng; forecaster nằm riêng trong domain. Alert threshold không đồng nghĩa notification chắc chắn được gửi; cần lần theo notification service/caller. UI budget ở tab và màn hình edit.

## Nguồn

- `mobile/src/features/budget/domain/budgetForecaster.ts`
- `mobile/src/features/budget/data/budgetRepositoryImpl.ts`
- `mobile/src/features/budget/domain/entities/budget.ts`
- `mobile/app/(tabs)/budget.tsx`

