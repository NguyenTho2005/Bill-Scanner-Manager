# Xác thực cloud

`CloudAuthManager` cung cấp authenticatedFetch và điều phối refresh single-flight. Credential nhạy cảm được lưu trong secure storage; luồng local vẫn không phụ thuộc đăng nhập. Test auth/security là căn cứ cho hành vi lỗi/refresh.

## Nguồn

- `mobile/src/features/auth/data/cloudAuthManager.ts`
- `mobile/src/core/security/securityService.ts`
- `mobile/src/core/config/env.ts`
- `mobile/src/features/auth/__tests__/securityAndAuth.test.ts`

