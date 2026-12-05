# BillTracker — Đặc tả Shared Components, Screens & API Mapping (Flutter → React Native TypeScript)

> **Nguồn đối chiếu:** Toàn bộ các file trong `bill_tracker/lib/core/widgets/`, `bill_tracker/lib/features/*/presentation/`, `bill_tracker/lib/core/extensions/format_extensions.dart`, `bill_tracker/lib/core/storage/`, `backend/app/modules/*/router.py`, `PRD.md`, `PRD_BACKEND.md`.
>
> **Format Helpers chuẩn (`lib/core/extensions/format_extensions.dart`):**
> - **Tiền tệ (`toVnd()`):** `NumberFormat('#,###', 'vi_VN').format(amount) + 'đ'` → VD: `1.234.500đ` (dấu phân cách hàng nghìn là dấu chấm `.`, không có số thập phân nếu nguyên, ký hiệu `đ` dính liền phía sau).
> - **Ngày tương đối (`toRelativeLabel()`):** chênh lệch ngày theo lịch địa phương: `0` → `'Hôm nay'`, `1` → `'Hôm qua'`, khác → `DateFormat('dd MMM yyyy', 'vi_VN')` (VD: `'27 thg 11 2026'`).
> - **Ngày (`toDisplayDate()`):** `dd/MM/yyyy`
> - **Giờ (`toDisplayTime()`):** `HH:mm`
> - **Ngày giờ (`toDisplayDateTime()`):** `HH:mm · dd/MM/yyyy`

---

## 1. Shared Components (Custom Widgets dùng chung)

### 1.1. `ImageSourceSheet` (`core/widgets/image_source_sheet.dart`)
- **Mục đích:** Modal bottom sheet chọn nguồn ảnh (`camera` | `gallery` | `null`).
- **Props (RN):**
  ```ts
  interface ImageSourceSheetProps {
    visible: boolean;
    onSelect: (source: 'camera' | 'gallery' | null) => void;
  }
  ```
- **Kích thước & Layout:**
  - Container: Modal Bottom Sheet, `borderRadius` góc trên `20px`, nền `background` (`#FFFFFF` / `#0B0B0C`), `padding: { top: 12, left: 16, right: 16, bottom: 24 }`, safe-area bottom.
  - Drag handle: `width: 40, height: 4, borderRadius: 2`, `marginBottom: 16`, màu `line` (`#E9E9EC` / `#2A2A2E`), căn giữa.
  - Title: `'Chọn nguồn ảnh'`, `16px / w700`, `textAlign: center`, `marginBottom: 16`.
  - Option 1 (`_SourceOptionCard`): `borderRadius: 14`, nền `surfaceAlt` @ `~31%` opacity (`alpha 80/255`), `padding: { horizontal: 16, vertical: 14 }`, `gap: 14`:
    - Icon badge: `48×48` tròn, nền `Colors.deepOrange` (`#FF5722`) @ `~12%` (`alpha 30`), icon `camera-alt` (`24px`, `#FF5722`).
    - Text col: Title `'Chụp ảnh mới'` (`15px / w700`), Subtitle `'Dùng Camera thiết bị để chụp'` (`12px`, `muted`, `marginTop: 2`).
    - Trailing: `chevron-right` (`22px`, `muted`).
  - `gap: 10`
  - Option 2 (`_SourceOptionCard`):
    - Icon badge: `48×48` tròn, nền `Colors.indigo` (`#3F51B5`) @ `~12%` (`alpha 30`), icon `photo-library` (`24px`, `#3F51B5`).
    - Text col: Title `'Tải từ thư viện'` (`15px / w700`), Subtitle `'Chọn ảnh JPG, PNG hoặc HEIC có sẵn'` (`12px`, `muted`).
  - `gap: 10`
  - Cancel Button (`TextButton`): `'Hủy'`, chữ màu `muted`, `padding: { horizontal: 16, vertical: 12 }`.

### 1.2. `AddTransactionSheet` (`_MainShell._showAddTransactionSheet`, `core/router/app_router.dart`)
- **Mục đích:** Bottom sheet chọn phương thức nhập giao dịch từ nút FAB `+` ở Tab `Giao dịch`.
- **Cấu trúc giống hệt `ImageSourceSheet`:** Drag handle `40×4`, title `'Thêm giao dịch mới'` (`16px / w700`), `gap: 16`, 3 `_AddOptionCard` (`gap: 10`, `borderRadius: 14`, `padding: 16×14`, icon circle `48×48`):
  1. `camera-alt` (`#FF5722` `deepOrange`): `'Chụp sản phẩm'` / `'AI nhận diện danh mục tự động'` → push `ProductSnap`
  2. `receipt-long` (`#3F51B5` `indigo`): `'Quét hóa đơn'` / `'OCR tự động đọc tổng tiền & cửa hàng'` → push `ReceiptScan`
  3. `edit-note` (`#009688` `teal`): `'Nhập thủ công'` / `'Tự điền số tiền & danh mục'` → push `CreateEditTransaction`

### 1.3. `AmountNumpad` (`features/transaction/presentation/widgets/amount_numpad.dart`)
- **Dùng tại:** `ProductSnapScreen`, `ReceiptScanScreen`, `CreateEditTransactionScreen`, `RecurringRuleEditScreen`.
- **Props (RN):**
  ```ts
  interface AmountNumpadProps {
    amount: number;
    onAmountChanged: (val: number) => void;
    currency?: string; // default 'VND'
    maxDigits?: number; // default 11 (tối đa 99 tỷ)
  }
  ```
- **Layout & Thông số:**
  - **Display box:** `padding: { vertical: 16, horizontal: 24 }`, căn giữa:
    - Label `'Số tiền'`: `labelMedium` (`12px / w500`, `muted`), `gap: 4`.
    - Value (`FittedBox scaleDown`): `amount === 0 ? '0đ' : toVnd(amount)`, `displayMedium` (`34px / w700 / lineHeight 39.1 / letterSpacing -1.0`), màu `muted/line` (`colorScheme.outline`) nếu `0`, ngược lại `ink` (`colorScheme.primary`).
  - **Keypad Grid:** `paddingHorizontal: 24`, 4 hàng cách nhau `8px`, 3 cột mỗi hàng cách nhau `8px`:
    - Hàng 1: `1`, `2`, `3`
    - Hàng 2: `4`, `5`, `6`
    - Hàng 3: `7`, `8`, `9`
    - Hàng 4: `000`, `0`, `backspace-outlined`
  - **Mỗi phím (`_buildKey`):** `flex: 1`, `height: 54px`, `borderRadius: 12`, nền `transparent`, viền `1px solid rgba(158, 158, 158, 0.196)` (`Colors.grey.withAlpha(50)`).
    - Chữ số `1–9`: `22px / w600`.
    - Chữ `'000'`: `titleMedium` (`16px / w600`).
    - Chữ `'0'`: `headlineSmall` (`20px / w600`).
    - Nút Backspace: `onPress` xóa 1 ký tự cuối (kèm `HapticFeedback.selectionClick`), **`onLongPress` xóa toàn bộ về `0`** (kèm `HapticFeedback.mediumImpact`). Các phím số gọi `HapticFeedback.lightImpact`. Chặn nhập `'000'` khi `amount === 0` hoặc vượt `maxDigits`.

### 1.4. `CategoryPicker` (`features/transaction/presentation/widgets/category_picker.dart`)
- **Dùng tại:** `ProductSnapScreen`, `ReceiptScanScreen`, `CreateEditTransactionScreen`, `CreateEditBudgetScreen`, `RecurringRuleEditScreen`.
- **Props (RN):**
  ```ts
  interface CategoryPickerProps {
    selectedCategoryId?: string | null;
    onCategorySelected: (category: Category) => void;
  }
  ```
- **Layout & Thông số:**
  - Danh sách cuộn ngang `FlatList horizontal`, `height: 90px`, `paddingHorizontal: 16`, `ItemSeparatorComponent` `width: 12px`.
  - **Mỗi item:** `width: 72px`, `paddingVertical: 8`, `borderRadius: 12`, animation `200ms`:
    - **Unselected:** nền `transparent`, viền `2px solid transparent`. Icon container `42×42` tròn nền `catColor` @ `~15.7%` (`alpha 40`), icon `22px` màu `catColor`. Text `11px / w500`, màu `ink`, `numberOfLines={1}`.
    - **Selected:** nền `catColor` @ `~15.7%` (`alpha 40`), viền `2px solid catColor`. Icon container `42×42` tròn nền `catColor` (`100%`), icon `22px` màu `#FFFFFF`. Text `11px / w600`, màu `catColor`.
  - **States:** Loading → `SizedBox(height: 80)` + Spinner giữa; Error → `'Lỗi tải danh mục: $e'`.

### 1.5. `FeedStatsHeader` (`features/feed/presentation/widgets/feed_stats_header.dart`)
- **Dùng tại:** `VisualFeedScreen` (trên cùng danh sách).
- **Props:** `{ transactions: Transaction[] }`
- **Thông số:**
  - Container: `margin: 16`, `padding: 18`, `borderRadius: 16`, nền `surfaceAlt` @ `~31%` (`alpha 80`), viền `1px solid line @ ~23.5%` (`alpha 60`).
  - **Hàng trên:**
    - Trái: `'Số dư tháng này'` (`14px / w600`, `muted`).
    - Phải: `balance.toVnd()` (`totalIncome - totalExpense`), `18px / w800`, màu `ink` (`primary`) nếu `>= 0`, `error` (`#BA1A1A` / `#FFB4AB`) nếu `< 0`.
  - **Divider:** `height: 24` (tổng vertical spacing ~24px với đường kẻ 1px `line`).
  - **Hàng dưới (2 cột đều nhau, giữa có divider dọc `width: 1, height: 32, line @ ~39%`):**
    - Cột trái (`Chi tiêu`): vòng tròn `padding: 8` nền `errorContainer @ ~47%` (`alpha 120`), icon `arrow-upward` (`18px`, `error`), `gap: 10`, label `'Chi tiêu'` (`12px`, `muted`), value `totalExpense.toVnd()` (`w700`, `error`).
    - Cột phải (`Thu nhập`): vòng tròn `padding: 8` nền `primary @ ~12%` (`alpha 30`), icon `arrow-downward` (`18px`, `primary`), `gap: 10`, label `'Thu nhập'` (`12px`, `muted`), value `totalIncome.toVnd()` (`w700`, `primary`).

### 1.6. `FeedFilterBar` (`features/feed/presentation/widgets/feed_filter_bar.dart`)
- **Dùng tại:** `VisualFeedScreen`.
- **Layout:**
  - **Search Bar:** `paddingHorizontal: 16`, `height: 44px`:
    - Input pill `borderRadius: 999`, nền `surfaceAlt @ ~31%` (`alpha 80`), không viền, `prefixIcon: search (20px)`, `hintText: 'Tìm cửa hàng, món đồ, ghi chú...'` (`14px`, màu `line/outline`).
    - Tích hợp **NLP tiếng Việt cục bộ (`VietnameseTransactionQueryParser.parse`)**: hiểu các cụm thời gian (`hôm nay`, `hôm qua`, `tuần này/trước`, `tháng này/trước`, `năm nay/ngoái`, `N ngày qua`), khoảng tiền (`trên/hơn/từ/tối thiểu X`, `dưới/ít hơn/nhỏ hơn/tối đa X`, `khoảng X` ±10%, hỗ trợ `k`/`nghìn`/`ngàn`/`tr`/`triệu`), khớp tên danh mục (`resolveCategoryId`), phần còn lại tìm `LIKE` trên `merchant`/`note`.
  - `gap: 10`
  - **Category Filter Chips:** `height: 36px`, cuộn ngang `paddingHorizontal: 16`, `gap: 8`:
    - Chip đầu: `'Tất cả'` (selected khi `filter.categoryId == null`).
    - Các chip tiếp theo: `ChoiceChip` với `avatar`: chấm tròn `12×12px` màu `cat.color`, label `cat.name`.

### 1.7. `PhotoGridView` & `_PhotoGridCard` (`features/feed/presentation/widgets/photo_grid_view.dart`)
- **Dùng tại:** `VisualFeedScreen` khi ở chế độ Grid (`isGrid === true`).
- **Layout Grid:** 2 cột cố định (`crossAxisCount: 2`), `padding: { left: 16, top: 8, right: 16, bottom: 96 }`, `crossAxisSpacing: 12`, `mainAxisSpacing: 12`, `childAspectRatio: 0.85` (card cao hơn rộng: `height = width / 0.85`).
- **Card (`_PhotoGridCard`):** `borderRadius: 12`, `border: 1px solid line @ ~23.5%`, `overflow: hidden`:
  - **Nền:** Nếu có `thumbnailPath` (file tồn tại) → `Image` `resizeMode="cover"` fill toàn card. Nếu không có ảnh → `View` nền `catColor @ ~9.8%` (`alpha 25`), icon `category` (`48px`, `catColor @ ~39%`).
  - **Top-left Badge (`top: 8, left: 8`):** Pill `borderRadius: 999`, nền `rgba(0,0,0,0.627)` (`alpha 160`), `padding: { horizontal: 8, vertical: 4 }`:
    - Icon `11px` trắng: `productSnap` → `camera-alt`, `receiptScan` → `receipt`, khác → `edit`.
    - `gap: 4`, Text `cat.name ?? 'Khác'` (`10px / w600 / #FFFFFF`).
  - **Bottom Gradient Overlay (`bottom: 0, left: 0, right: 0`):**
    - Gradient dọc: `transparent` → `rgba(0,0,0,0.784)` (`alpha 200`), `padding: 10`.
    - `merchant` (nếu có): `12px / w600 / #FFFFFF`, `numberOfLines={1}`.
    - `gap: 2`, Số tiền: `'-' / '+' + toVnd()`, `14px / w800`, màu `#FF8A80` (chi tiêu) hoặc `#B9F6CA` (thu nhập).

### 1.8. `BudgetSummaryCard`, `BudgetForecastBanner`, `BudgetCard` (`features/budget/presentation/widgets/`)
1. **`BudgetSummaryCard`:**
   - `margin: { horizontal: 16, vertical: 8 }`, `padding: 20`, `borderRadius: 16`, nền `surfaceAlt @ ~47%` (`alpha 120`), viền `1px solid line @ ~23.5%`.
   - Top row: `'Tổng ngân sách tháng này'` (`16px / w600`) + pill badge `%` (`padding: 10×4`, `borderRadius: 999`, nền `statusColor @ ~12%`, chữ `12px / w700` `statusColor`).
   - Status color logic: `>= 100%` → `error`; `>= 80%` → `Colors.orange` (`#FF9800`); `< 80%` → `primary` (`ink`).
   - `gap: 12`, Amount row: `totalSpent.toVnd()` (`20px / w800`, `statusColor`) + `'/ ${totalLimit.toVnd()}'` (`14px`, `muted`).
   - `gap: 12`, Progress bar: `height: 10`, `borderRadius: 999`, track `surfaceAlt`, fill `statusColor`, clamped `[0, 1]`.
   - `gap: 12`, Bottom row: `'Vượt quá hạn mức:'` / `'Còn lại có thể chi:'` (`12px`, `muted`) + `remaining.abs().toVnd()` (`12px / w700`, `error` hoặc `primary`).
2. **`BudgetForecastBanner`:**
   - Tính on-device qua `BudgetForecaster.forecast(...)`. Ẩn (`null`) nếu tất cả `onTrack`.
   - `Card` `margin: { horizontal: 16, vertical: 4 }`, `padding: 14`, nền `errorContainer @ ~43%` (nếu `likelyExceed`) hoặc `tertiaryContainer @ ~43%` (`nearLimit`).
   - Header: icon `trending-up` (`20px`) + `'Dự báo đến cuối kỳ'` (`14px / w700`).
   - Danh sách câu cảnh báo `12px`: mức chi trung bình/ngày & dự tính cuối tháng.
3. **`BudgetCard`:**
   - `Card` `margin: { horizontal: 16, vertical: 6 }`, `borderRadius: 16`, viền: nếu vượt `1.5px solid error @ ~47%` (`alpha 120`), bình thường `1px solid line @ ~23.5%`. `padding: 16`.
   - Header: Icon circle `40×40` (`catColor @ ~13.7%`, icon `22px` `catColor`), `gap: 12`, Title `cat.name` (`16px / w700`), Subtitle `'Ngân sách chung (Nhóm)'` (`primary / w600`) hoặc `'Ngân sách hàng tháng'` (`12px / muted`), trailing `PopupMenuButton` (`more-vert`) với 2 item: `'Chỉnh sửa'` (`edit-outlined`) & `'Xóa'` (`delete-outline`, chữ `error`).
   - `gap: 14`, Spent vs Limit row: `spent.toVnd()` (`16px / w800`, `statusColor`) + `' / ${limit.toVnd()}'` (`12px`, `muted`) và bên phải `'${percent}%'` (`14px / w800`, `statusColor`).
   - `gap: 8`, `LinearProgressIndicator`: `height: 8`, `borderRadius: 999`, track `surfaceAlt`, fill `statusColor`.
   - `gap: 10`, Footer row: `statusIcon` (`16px`) + `statusLabel` (`'Đã vượt ngân sách'` / `'Sắp chạm mức (80%)'` / `'Trong tầm kiểm soát'`, `12px / w600`) + `'Vượt Xđ'` / `'Còn lại Xđ'` (`12px / w600`, `muted`).

### 1.9. Report Widgets (`features/reports/presentation/widgets/`)
1. **`MonthPickerBar`:** `padding: { horizontal: 16, vertical: 8 }`. Trái: `IconButton.outlined` (`chevron-left`), Giữa: InkWell `borderRadius: 8`, `padding: 12×6`, icon `calendar-today` (`18px`, `primary`) + tháng viết hoa chữ đầu (`DateFormat('MMMM yyyy', 'vi_VN')`, `16px / w700`), nhấn mở DatePicker chế độ chọn năm/tháng (`firstDate: 2020`, `lastDate: nextMonth`). Phải: `IconButton.outlined` (`chevron-right`, disabled nếu đang ở tháng hiện tại).
2. **`ReportMetricsOverview`:** `paddingHorizontal: 16`.
   - Card tổng chi: `padding: 20`, `borderRadius: 16`, Gradient `TopLeft→BottomRight` (`primaryContainer @ 58.8%` → `surfaceAlt @ 47%`), viền `1px solid line @ ~23.5%`. Góc trên phải có badge % so với tháng trước (nếu `previousMonthExpense > 0`): pill `borderRadius: 999`, nền `(isIncreased ? error : #4CAF50) @ ~12%`, icon `arrow-upward`/`arrow-downward` `14px`, text `'$changeText% so với tháng trước'` (`11px / w700`). Số tiền `summary.totalExpense.toVnd()` (`22px / w900`).
   - `gap: 12`, Row 2 card con (`flex: 1`, `gap: 12`, `padding: 16`, `borderRadius: 12`, nền `surfaceAlt @ ~31%`, viền `1px solid line @ ~15.7%`): `'Thu nhập'` (`#4CAF50`, `16px / w700`) và `'Số dư ròng'` (`>=0 ? primary : error`, `16px / w700`).
3. **`CategoryDonutChart`:**
   - Thư viện Flutter: `fl_chart` (`PieChart`, `height: 240px`, `centerSpaceRadius: 62px`, `sectionsSpace: 3px`, `radius: 26px` bình thường / `34px` khi chạm giữ, chỉ hiện label `%` trên lát cắt nếu `percentage >= 8%`, `12px / w800 / #FFFFFF`).
   - RN đề xuất: `react-native-gifted-charts` (`PieChart` với `donut`, `innerRadius={62}`, `radius={88}`, `focusOnPress`, `sectionAutoFocus`) hoặc `victory-native` + Skia.
   - Center hole label: `'Tổng chi'` (hoặc tên danh mục đang chọn) `12px / w600 / muted` + số tiền `16px / w800` + `%` `11px / w700` khi active.
   - Empty fallback (`spendings.isEmpty || totalExpense <= 0`): `height: 220`, icon `pie-chart-outline` `48px` + `'Chưa có dữ liệu chi tiêu tháng này'`.
4. **`CategorySpendingList`:**
   - `paddingHorizontal: 16`, title `'Chi tiêu theo danh mục'` (`14px / w700`), container `padding: 16`, `borderRadius: 16`, nền `surfaceAlt @ ~31%`, viền `1px solid line @ ~19.6%`.
   - Item ngăn cách bởi `Divider(height: 18)`. Mỗi item: dot `12×12` màu danh mục + tên (`14px / w600`) + `'N giao dịch'` (`12px`, `muted`) + `amount.toVnd()` (`14px / w700`); dòng dưới: `LinearProgressIndicator` `height: 6, borderRadius: 999` màu danh mục + `percentage.toStringAsFixed(1)%` (`11px / w700`, `muted`).
5. **`TopExpensesWidget`:**
   - `paddingHorizontal: 16`, header `'Top 5 khoản chi lớn nhất'` + icon `photo-library-outlined` (`18px`, `primary`).
   - Danh sách `gap: 8`, mỗi item là `Card` `borderRadius: 12`, `padding: 10`, chạm mở `/feed/transaction/:id`:
     - Rank badge `24×24` tròn (`#1`..`#5`): top 3 nền `primaryContainer` chữ `primary`, còn lại nền `surfaceAlt` chữ `muted`, `11px / w800`.
     - Thumbnail `50×50`, `borderRadius: 8`: ảnh hoặc fallback `catColor @ ~12%` + icon `receipt-long` `24px`.
     - Tên (`merchant ?? note ?? category.name`, `14px / w700`) + subtitle `'${catName} · ${occurredAt.toDisplayDate()}'` (`12px`, `muted`).
     - Trailing: `tx.amount.toVnd()` (`14px / w800`, `error`).
6. **`MonthlyTrendChart`:**
   - Thư viện Flutter: `fl_chart` (`BarChart`, `height: 180px`, `maxY = maxExpense * 1.25` hoặc `1.000.000`).
   - Container `padding: { left: 16, top: 20, right: 16, bottom: 12 }`, `borderRadius: 16`, nền `surfaceAlt @ ~31%`, viền `1px solid line @ ~19.6%`.
   - 6 cột (`barWidth: 18px`, `borderRadius top: 6px`), không lưới/viền trục, chỉ có label tháng ở đáy (`T4`, `T5`..., `11px`, tháng đang chọn `w800` màu `primary`, tháng khác `w500` màu `muted`). Cột đang chọn màu `primary`, cột khác `primary @ ~35%` (`alpha 90`). Touch tooltip hiện `'${label}: ${expense.toVnd()}'` (`12px / w700 / #FFFFFF`).

### 1.10. Assistant Components (`features/assistant/presentation/widgets/`)
1. **`AssistantBubbleHost`:**
   - Bubble `58×58px` tròn: viền `2px` màu `surface`, nền `ink` (`onSurface`), icon `auto-awesome` `26px` màu `surface`.
   - Góc dưới phải (`right: 1, bottom: 2`): chấm tròn `15×15` nền `surface` chứa chấm `9×9` màu `#4CAF50` (`AppColors.success`).
   - Góc trên phải (`top: -4, right: -4`): `_UnreadBadge` (`minWidth: 20, height: 20, borderRadius: 10`, nền `error`, viền `1.6px surface`, text `10px / w700 / #FFFFFF`, tối đa `'9+'`).
   - Kéo thả tự do (PanResponder / GestureHandler), thả tay tự animate `240ms` (`easeOutCubic`) snap về cạnh trái hoặc phải (`edge = 14px`, `bottom >= 14px`).
   - **`AssistantEntryTile`:** `ListTile` dùng trong `SettingsScreen`, icon box `40×40` `borderRadius: 12` nền `ink`, title `'Mở trợ lý chi tiêu'`, subtitle `'Hỏi về chi tiêu hoặc ghi nhanh "cà phê 45k"'`, trailing `open-in-new` `18px`.
2. **`showAssistantPopup` (`_AssistantPopupLayout`):**
   - Modal overlay nền `rgba(0,0,0,0.43)`, animation `260ms` fade + scale `0.92 → 1.0` từ góc dưới phải.
   - Kích thước responsive: nếu `width < 720px` (phone) → `width = screenWidth - 24`, `maxHeight = 760` (`minHeight = 260`), căn `bottomCenter`, `marginHorizontal: 12, marginBottom: keyboardHeight + 14`; nếu `>= 720px` → `width = 430, maxHeight = 640`, căn `bottomRight`. Bo góc `26px`, `elevation: 24`, viền `0.6px`.
3. **`AssistantChatPanel`:**
   - Header (`_PanelHeader`): `padding: { left: 14, top: 12, right: 6, bottom: 12 }`, gradient nền, avatar `40×40` tròn (`[primary, #FF9800]`), title `'Trợ lý chi tiêu'`, status dot `6×6` (`#FF9800` khi cloud on, `#4CAF50` khi offline) + `'AI cloud đang bật'` / `'Chạy hoàn toàn trên thiết bị'`, nút `tune` (mở `AssistantSettingsSheet`), menu `more-vert` (`Cấu hình trợ lý`, `Xoá hội thoại`), nút `close`.
   - Empty State: Hero card gradient `borderRadius: 20` + 5 `_PromptTile` (`borderRadius: 14`): `'Tháng này tôi tiêu bao nhiêu?'`, `'Top 5 khoản chi lớn nhất'`, `'Chi tiêu theo danh mục'`, `'Ngân sách còn lại'`, `'Cà phê 45k'`.
   - Thinking indicator: `_AssistantAvatar(28)` + 3 chấm nhấp nháy `1100ms` + `'Đang phân tích trên thiết bị…'`.
4. **`ChatMessageBubble`:**
   - **User bubble:** `marginLeft: 48, marginBottom: 12`, `padding: 14×10`, gradient `[primary, blend(#FF9800 @ 58.8%, primary)]`, `borderRadius: { topLeft: 18, topRight: 18, bottomLeft: 18, bottomRight: 5 }`, shadow nhẹ. Nếu `isFeedback` hiện badge `'Đã lưu phản hồi'` + giờ `HH:mm`.
   - **Assistant bubble:** `marginRight: 24, marginBottom: 16`, avatar `30×30` + card `padding: 14`, nền `surfaceAlt @ ~39%`, viền `0.6px`, `borderRadius: { tl: 5, tr: 18, bl: 18, br: 18 }`. Hỗ trợ 4 loại `AssistantBlock`:
     - `MetricBlock` (`_MetricsTable`): `borderRadius: 12`, nền `surface`, viền `0.5px`, các dòng cách nhau `Divider(height: 14)`, giá trị dùng `tabular-nums`.
     - `TransactionsBlock` (`_TransactionsList`): thanh màu danh mục `8×32px` (`borderRadius: 4`), tên, `'${cat} · ${date}'`, số tiền, dòng tổng ở đáy.
     - `NoteBlock` (`_NoteCallout`): `info` / `warning` / `success`, nút copy nếu `copyable`.
     - `DraftBlock` (`_DraftCard`): viền `1px` màu nhấn, badge `'Khoản chi'`/`'Khoản thu'`, số tiền `20px / w700`, danh mục, trạng thái `pending` (`Lưu giao dịch` + `Bỏ`) / `created` (`Đã lưu vào sổ giao dịch`) / `dismissed` (`Đã bỏ qua`).
   - Bên dưới assistant bubble: `Wrap` `ActionChip` gợi ý tiếp theo + nhãn `'Xử lý trên thiết bị'` / `'Trả lời bởi AI cloud'` + giờ `HH:mm`.
5. **`ChatInputBar`:**
   - Pill container `borderRadius: 24`, `margin: { horizontal: 10, top: 6, bottom: 10 }`, `padding: { left: 6, top: 4, right: 4, bottom: 4 }`, viền `0.8px` (focus: `1.2px` màu `primary @ ~58.8%`).
   - `TextField` `minLines: 1, maxLines: 4`, hint `'Hỏi về chi tiêu hoặc nhập "cà phê 45k"'`.
   - Nút gửi tròn `40×40px`, icon `arrow-upward` (`20px`).
6. **`AssistantSettingsSheet`:**
   - Bottom sheet cấu hình `cloudEnabled` (bật lên hiện `AlertDialog` cảnh báo chỉ gửi tóm tắt gộp, không ảnh/merchant/key), chọn `OpenAI` hoặc `Gemini` qua `SegmentedButton`, 3 input: `Base URL` (mặc định `https://api.openai.com/v1` hoặc `https://generativelanguage.googleapis.com/v1beta`), `Model` (`gpt-4o-mini` hoặc `gemini-2.5-flash`), `API key` (`obscureText` + nút ẩn/hiện, lưu `SecureStorage`), khung privacy note + nút `'Lưu cấu hình'`.

---

## 2. Chi tiết từng Màn hình (Screens)

### 2.1. `LockScreen` (`/lock`)
- **File:** `features/auth/presentation/screens/lock_screen.dart`
- **Header:** Không có AppBar (Full-screen `SafeArea`).
- **Body Layout (căn giữa theo chiều dọc bằng `Spacer`):**
  1. Logo box `80×80px`, `borderRadius: 24`, nền `surfaceAlt` (`primaryContainer`), icon `account-balance-wallet` (`40px`, `ink`).
  2. `gap: 20`, Title `'BillTracker'` (`22px / w700`, `ink`).
  3. `gap: 8`, Subtitle: `_showPinFallback ? 'Nhập mã PIN' : 'Xác thực để tiếp tục'` (`16px`, `muted`).
  4. `Spacer`
  5. **Nếu `_showPinFallback === false` (Biometric primary):**
     - Đang tải: `CircularProgressIndicator`.
     - Chờ nhấn: `FilledButton.icon` (`fingerprint` + `'Xác thực'`).
  6. **Nếu `_showPinFallback === true` (PIN 4 số):**
     - `_PinDots`: 4 chấm `16×16px`, `marginHorizontal: 8`, viền `2px` (`error` nếu lỗi, ngược lại `ink`), tô đặc khi đã nhập.
     - Error text (nếu sai PIN): `14px`, `error`, `textAlign: center`.
     - `gap: 32`, `_Numpad` (`paddingHorizontal: 48`, `gap: 12` giữa các hàng): phím tròn `72×72px` (`borderRadius: 999`, nền `surfaceAlt`, chữ `20px / w600`), hàng cuối: spacer `72px` | `'0'` | nút `backspace-outlined` (`24px`).
     - `gap: 24`, `TextButton.icon` (`fingerprint` + `'Dùng sinh trắc học'`).
- **Tương tác & Haptic:** Tự động gọi `authenticateWithBiometric` ngay sau frame đầu (`addPostFrameCallback`). Khi nhập đủ 4 số tự verify; sai PIN rung `HapticFeedback.heavyImpact()` và xóa trắng input.
- **API Mapping:** Hoàn toàn local (`LocalAuthentication` + `FlutterSecureStorage`).

---

### 2.2. `VisualFeedScreen` (`/feed`)
- **File:** `features/feed/presentation/screens/visual_feed_screen.dart`
- **Header / AppBar:**
  - Title `'BillTracker'` (`20px / w800`), viền đáy `1px solid line`.
  - Action phải: `IconButton` chuyển đổi chế độ xem (`Icons.view_list_rounded` ↔ `Icons.grid_view_rounded`, tooltip `'Dạng danh sách'` / `'Dạng lưới ảnh'`). Mặc định `Grid`.
- **Body Layout (`RefreshIndicator` → `SingleChildScrollView`):**
  1. `FeedStatsHeader` (Số dư tháng này, Chi tiêu, Thu nhập).
  2. `FeedFilterBar` (Search NLP + horizontal Category `ChoiceChip`s).
  3. `gap: 12`.
  4. **Chế độ Grid (`PhotoGridView`):** 2 cột, `aspectRatio: 0.85`, `gap: 12`, `paddingBottom: 96`.
  5. **Chế độ Timeline List (`_buildTimelineList`):** Nhóm theo ngày `yyyy-MM-dd`, `paddingBottom: 96`. Mỗi nhóm ngày gồm:
     - Day Header (`padding: { l: 16, t: 12, r: 16, b: 6 }`): Trái `occurredAt.toRelativeLabel()` (`14px / w700 / muted`), Phải `dayTotal.toVnd()` (`12px / w600`, âm → `error`, dương → `primary`).
     - `Card` (`margin: { horizontal: 16, vertical: 4 }`): các `ListTile` ngăn bởi `Divider(height: 1, indent: 64, line @ ~19.6%)`:
       - Leading: vòng tròn `42×42`, nền `catColor @ ~15.7%`, icon danh mục `20px` màu `catColor`.
       - Title: `merchant ?? category?.name ?? 'Giao dịch'` (`15px / w600`, `maxLines: 1`).
       - Subtitle: `occurredAt.toDisplayTime()` (`HH:mm`, `12px`, `muted`).
       - Trailing: `'${isExpense ? '-' : '+'}${amount.toVnd()}'` (`15px / w700`, `error` hoặc `primary`).
- **UI States:**
  - **Loading:** `Center(CircularProgressIndicator())`.
  - **Error:** `Center(Text('Lỗi: $err'))`.
  - **Empty (`transactions.isEmpty`):** `paddingVertical: 48`, icon `photo-library-outlined` (`64px`, `outline`), `'Không có giao dịch nào'` (`16px / w600`), `'Chụp món đồ hoặc quét hóa đơn ngay!'` (`12px`, `muted`), `FilledButton.icon` (`add` + `'Thêm giao dịch'` → push `/transaction/new`).
- **Tương tác:** Tap card/row → `/feed/transaction/:id`; Pull-to-refresh invalidate stream; FAB `+` mở `AddTransactionSheet`.
- **API Mapping:**
  - Local: `TransactionRepository.watchTransactions(filter)` (SQLite/Drift).
  - Backend sync (chưa wire vào UI): `GET /v1/sync/pull?cursor=&limit=200`, `GET /v1/sync/bootstrap`, `GET /v1/media/{id}/download-intent` (tải ảnh qua pre-signed URL). Lưu ý `PRD.md` có mô tả `/v1/transactions` nhưng `backend/` thực tế dùng mô hình sync event-log `/v1/sync/*`.

---

### 2.3. `TransactionDetailScreen` (`/feed/transaction/:id`)
- **File:** `features/transaction/presentation/screens/transaction_detail_screen.dart`
- **Header / AppBar:** Title `'Chi tiết giao dịch'`; Action phải: `IconButton(Icons.delete_outline, color: error)` mở `AlertDialog` xác nhận xóa (`'Xác nhận xóa'` / `'Hủy'` / `'Xóa'` đỏ).
- **Body Layout (`SingleChildScrollView`, `padding: 16`, căn giữa):**
  1. `gap: 8` + Category Icon Badge `64×64` tròn (nền `catColor @ ~15.7%`, icon `category` `32px` `catColor`).
  2. `gap: 12` + Category name (`16px / w600`) + `merchant` (nếu có, `gap: 4`, `14px / muted`).
  3. `gap: 16` + Số tiền: `'${isExpense ? '-' : '+'}${amount.toVnd()}'` (`22px / w800`, `error` / `primary`).
  4. `gap: 24` + Ảnh đính kèm (nếu `thumbnailPath` tồn tại): `Image` `width: 100%, height: 180px`, `borderRadius: 16`, `resizeMode: cover` + `gap: 16`.
  5. **Metadata Card (`Card`, `padding: 16`):** các `_DetailRow` ngăn bởi `Divider(height: 24)`:
     - `'Thời gian'`: `occurredAt.toDisplayDateTime()` (`HH:mm · dd/MM/yyyy`)
     - `'Phương thức'`: `'Tiền mặt'` / `'Thẻ ngân hàng'` / `'Chuyển khoản'` / `'Ví điện tử'` / `'Khác'`
     - `'Nguồn ghi nhận'`: `'Chụp sản phẩm (AI)'` / `'Quét hóa đơn (OCR)'` / `'Nhập thủ công'` / `'Nhập từ file'` / `'Giao dịch định kịt'` *(typo gốc trong Dart: `định kịt` — RN nên sửa `'Giao dịch định kỳ'`)*
     - `'Ghi chú'` (nếu có)
     - `'Quyền riêng tư'`: `'Chia sẻ với nhóm'` hoặc `'Riêng tư'`
     - `'Người tạo'` (nếu `createdByName` không rỗng)
  6. `gap: 24` + Full-width `OutlinedButton.icon` (`edit-outlined` + `'Chỉnh sửa giao dịch'`) → mở `CreateEditTransactionScreen(initialTransaction: tx)`.
- **UI States:** Loading (spinner), Error (`'Lỗi: $e'`), Not found (`'Không tìm thấy giao dịch'`).
- **API Mapping:**
  - Local: `getTransactionById(id)`, `deleteTransaction(id)` (hard delete SQLite + enqueue tombstone `delete` vào `sync_outbox`).
  - Backend sync: `POST /v1/sync/push` (`operation: "delete"` hoặc `"upsert"` cho `entity_type: "transaction"`), `DELETE /v1/media/{id}` nếu xóa media.

---

### 2.4. `CreateEditTransactionScreen` (`/transaction/new` & `/transaction/edit/:id`)
- **File:** `features/transaction/presentation/screens/create_edit_transaction_screen.dart`
- **Header / AppBar:** Title `'Sửa giao dịch'` hoặc `'Thêm giao dịch'`; Action phải: `TextButton('Lưu', 16px / w700)` (hiện spinner `20×20` khi `_isSaving`).
- **Body Layout (`SingleChildScrollView`):**
  1. `Padding(16×8)`: `SegmentedButton<TransactionType>` — 2 segment: `'Chi tiêu'` (`arrow-upward`) | `'Thu nhập'` (`arrow-downward`).
  2. `AmountNumpad` (hiển thị + bàn phím nhập tiền).
  3. `Divider(height: 32)`.
  4. `'Danh mục'` (`14px / w600 / muted`, `paddingHorizontal: 16`) + `gap: 8` + `CategoryPicker`.
  5. `gap: 16` + Form chi tiết (`paddingHorizontal: 16`, `gap: 12` giữa các field):
     - `TextField` `'Cửa hàng / Người nhận'` (hint `'VD: Highlands Coffee, Vinmart'`, icon `storefront-outlined`).
     - `ListTile` chọn ngày giờ (`borderRadius: 12`, viền `0.5px line`, icon `calendar-today-outlined`, title `'Thời gian'`, trailing `_occurredAt.toDisplayDateTime()`, tap mở DatePicker + TimePicker).
     - `DropdownButtonFormField` `'Phương thức thanh toán'` (`cash`, `card`, `transfer`, `ewallet`, `other`).
     - `TextField` `'Ghi chú'` (`maxLines: 2`, icon `notes-outlined`).
     - `SwitchListTile` (`contentPadding: 0`, icon `groups-outlined`): `'Chia sẻ với ngân sách chung'` / subtitle `'Tắt: giữ riêng tư · Bật: hiển thị cho thành viên nhóm'`. Khi bật → hiện `DropdownButtonFormField` `'Chia sẻ với nhóm'` (nếu chưa có nhóm hiện text hướng dẫn).
     - `gap: 24`.
- **Interactions & Validation:**
  - Nếu `amount <= 0` → SnackBar `'Vui lòng nhập số tiền lớn hơn 0'`.
  - Nếu tạo mới (`!_isEditing`): chạy `DuplicateDetector.findDuplicates()` trong cửa sổ ±24h; nếu có trùng → hiện `AlertDialog` `'Phát hiện giao dịch trùng'` (liệt kê tối đa 3 item) với nút `'Hủy'` / `'Vẫn lưu'`.
- **API Mapping:**
  - Local: `createTransaction` / `updateTransaction` → SQLite + `sync_outbox` + `BudgetRepository.checkAndTriggerAlerts()`.
  - Backend sync: `POST /v1/sync/push` (`entity_type: "transaction"`).

---

### 2.5. `ProductSnapScreen` (`/product-snap`)
- **File:** `features/product_snap/presentation/screens/product_snap_screen.dart`
- **Luồng khởi tạo:** Ngay khi mount (`addPostFrameCallback`) tự mở `ImageSourceSheet`. Nếu user hủy mà chưa có ảnh → `pop()`. Ảnh chọn được nén max `2048px`, `imageQuality: 85` (picker) rồi `LocalImageStorageService` nén JPEG quality `80` + tạo thumbnail vuông `200×200` (quality `75`). Lưu ảnh gốc nếu `keepOriginalPhotosProvider === true`. Chạy song song/tuần tự ML Kit Image Labeling + `MlKitPriceOcrService.readPrices` (nếu ra đúng 1 giá tin cậy thì prefill `amount` và gắn cờ `_amountAutoFilledByOcr = true`).
- **UI States:**
  - **Processing (`_isProcessing`):** AppBar `'Chụp sản phẩm'`, giữa màn hình: Spinner + `gap: 16` + `'Đang nhận diện món đồ...'` (`16px / w600`) + `'AI đang phân tích trên thiết bị của bạn'` (`12px / muted`).
  - **No image fallback:** AppBar `'Chụp sản phẩm'`, nút `'Chọn nguồn ảnh sản phẩm'` (`camera-alt`).
  - **Review & Confirm (`_imageFile != null`):**
    - **AppBar:** Title `'Xác nhận chi tiêu'`, actions: `IconButton(Icons.refresh, tooltip: 'Chụp lại')` + `TextButton('Lưu', 16px / w700)`.
    - **Body:**
      1. Preview Row (`padding: 16`): Ảnh `90×90px` (`borderRadius: 12`, `cover`) + `gap: 16` + cột thông tin:
         - Pill `'AI gợi ý: XX%'` (nếu có `_selectedCategoryId`): nền `surfaceAlt`, `borderRadius: 999`, `padding: 10×4`, icon `auto-awesome` `14px`, text `12px / w700`.
         - `'Phát hiện: $topLabel'` (`12px / muted`).
         - `'Kiểm tra & chỉnh sửa trước khi lưu'` (`12px / italic / outline`).
      2. Nếu `_amountAutoFilledByOcr`: banner nhỏ `padding: {16, 8, 16, 0}` icon `auto-awesome` `13px` + `'Giá tự động nhận diện từ nhãn — vui lòng kiểm tra & sửa nếu cần'` (tự tắt ngay khi user chạm numpad sửa giá).
      3. `AmountNumpad` + `Divider(height: 24)` + `CategoryPicker` + `gap: 16` + `TextField` `'Cửa hàng / Người nhận'` + `'Ghi chú'`.
- **API Mapping:**
  - Local: `ProductClassifier` (ML Kit on-device) + `MlKitPriceOcrService` + `createTransaction(..., media)` + `saveProductSnapInference(...)` (`ai_inferences` chỉ audit local).
  - Backend (P1/P2): `POST /v1/media/upload-intents` → PUT lên S3 pre-signed URL → `POST /v1/media/{id}/complete`, `POST /v1/sync/push` (`transaction` + `media`). *(Lưu ý: `PRD.md` liệt kê `POST /v1/vision/product-classify` và `POST /v1/media/upload` nhưng backend hiện thực chỉ có `/v1/media/upload-intents` + `/complete` và chưa có endpoint product-classify).*

---

### 2.6. `ReceiptScanScreen` (`/receipt-scan`)
- **File:** `features/receipt_scan/presentation/screens/receipt_scan_screen.dart`
- **Luồng khởi tạo:** Tự mở `ImageSourceSheet`, nén ảnh (`2048px`, picker `quality: 90`, storage `quality: 80` + thumbnail `200×200`), chạy `ReceiptOcrService.extractReceipt` (ML Kit Text Recognition + `VietnameseReceiptParser`). Prefill `total`, `merchant`, `transactionDate`, `paymentMethod`, đoán danh mục (`_guessCategory`), tạo danh sách `_LineItemDraft`.
- **UI States:**
  - **Processing:** AppBar `'Quét hóa đơn'`, Spinner + `'Đang nhận diện chữ & số tiền...'` + `'OCR chạy 100% trên thiết bị của bạn'`.
  - **Review (`_imageFile != null`):**
    - **AppBar:** `'Kiểm tra hóa đơn'`, actions: `refresh` (`Chụp lại`) + `Lưu`.
    - **Body:**
      1. **Low-confidence Banner** (nếu `requiresReview === true`, tức thiếu `total` hoặc `totalConfidence < 0.70`): full-width `padding: 12`, nền `errorContainer`, icon `warning-amber` (`error`) + `'Độ tin cậy OCR thấp. Vui lòng kiểm tra lại số tiền và tên cửa hàng trước khi lưu.'` (`12px / w600 / onErrorContainer`). Status giao dịch lưu sẽ là `needs_review`, ngược lại `confirmed`.
      2. **Receipt Preview Row (`padding: 16`):** Thumbnail `80×80px` (`borderRadius: 12`) + `gap: 16` + Tên cửa hàng (`16px / w700`), `'Thời gian: ${_occurredAt.toDisplayDateTime()}'` (`12px / muted`), `'Mọi thông tin đều có thể chỉnh sửa'` (`12px / italic / outline`).
      3. `AmountNumpad` + `Divider(height: 24)` + `CategoryPicker`.
      4. Form (`paddingHorizontal: 16`, `gap: 12`): `merchant`, `PaymentMethod` dropdown, `note`.
      5. **Line Items Editor (`_LineItemsEditorSection`, hiện khi `_lineItemDrafts.isNotEmpty`):**
         - Header: icon `receipt-long` (`18px`) + `'Món hàng trong hóa đơn'` (`14px / w600`) + `TextButton.icon('Thêm dòng')`.
         - Mỗi dòng (`padding: {16, 0, 16, 8}`): `Checkbox` (`include`) + `TextField('Tên món', flex 5)` + `gap: 8` + `TextField('SL', flex 2)` + `gap: 8` + `TextField('Thành tiền', flex 3)` + `IconButton(delete-outline, error)`.
- **API Mapping:**
  - Local: `ReceiptOcrService` (on-device ML Kit) + `createTransaction` + `saveReceiptScanData` (`receipt_extractions` + `receipt_line_items`; **`raw_text` tuyệt đối giữ local, không đưa vào sync payload**).
  - Backend: `POST /v1/media/upload-intents` → S3 → `POST /v1/media/{id}/complete`, `POST /v1/sync/push` (`transaction`, `media`, `receipt_extraction`, `receipt_line_item`). Cloud OCR fallback trong `backend/app/modules/ocr/` (`POST /v1/ocr/jobs`, `GET /v1/ocr/jobs/{id}`, `DELETE /v1/ocr/jobs/{id}`) hiện trả **HTTP 501** (stub P2).

---

### 2.7. `BudgetListScreen` (`/budget`)
- **File:** `features/budget/presentation/screens/budget_list_screen.dart`
- **Header / AppBar:** Title `'Ngân sách & Hạn mức'`; Actions: `groups-outlined` (mở `/households`) + `add-circle-outline` (mở `/budget/new`).
- **Floating Action Button:** `FloatingActionButton.extended` (`add` + `'Thêm ngân sách'`).
- **Body Layout (`RefreshIndicator` → `ListView`, `padding: { top: 8, bottom: 96 }`):**
  1. `BudgetSummaryCard`
  2. `gap: 8` + `BudgetForecastBanner` (ẩn nếu tất cả `onTrack`)
  3. `gap: 8` + Section Header (`padding: 20×8`): `'Danh mục có ngân sách (N)'` (`14px / w700 / muted`) + `'Tháng này'` (`12px / w600 / primary`).
  4. Danh sách `BudgetCard` (tap → `/budget/edit/:id`; menu Xóa → `deleteBudget` + SnackBar `'Đã xóa ngân sách'`).
- **UI States:** Loading (spinner), Error (`'Lỗi: $err'`), Empty: icon box `80×80` tròn nền `primaryContainer @ ~31%`, icon `pie-chart-outline` `40px`, `'Chưa có ngân sách nào'`, mô tả, nút `'Tạo ngân sách đầu tiên'`.
- **API Mapping:**
  - Local: `BudgetRepository.watchBudgetProgressList()`.
  - Backend: `GET /v1/budgets`, `DELETE /v1/budgets/{id}` và `POST /v1/sync/push` (`entity_type: "budget"`). Lưu ý drift: local có `alert_sent_at_120`, backend chỉ có `alert_sent_at_80/100`.

---

### 2.8. `CreateEditBudgetScreen` (`/budget/new` & `/budget/edit/:id`)
- **File:** `features/budget/presentation/screens/create_edit_budget_screen.dart`
- **Header / AppBar:** Title `'Sửa ngân sách'` hoặc `'Thiết lập ngân sách mới'`; Action phải (chỉ khi sửa): `IconButton(delete-outline, error)` → `AlertDialog` xác nhận xóa.
- **Body Layout (`SingleChildScrollView`, `padding: 16`):**
  1. `'Chọn danh mục chi tiêu'` (`14px / w700`) + `gap: 10` + `CategoryPicker`.
  2. `gap: 24` + `'Hạn mức ngân sách hàng tháng (VND)'` (`14px / w700`) + `gap: 8` + `TextField` số nguyên (`digitsOnly`, `20px / w800 / primary`, hint `'Ví dụ: 3000000'`, suffix `'đ'`, prefixIcon `account-balance-wallet-outlined`, `OutlineInputBorder radius 12`).
  3. `gap: 10` + `Wrap(spacing: 8)` 4 `ActionChip` cộng nhanh: `+500.000đ`, `+1.000.000đ`, `+2.000.000đ`, `+5.000.000đ`.
  4. `gap: 24` + `'Cảnh báo thông báo thông minh'` + mô tả + 3 `CheckboxListTile` (`contentPadding: 0`):
     - `80%`: `'Cảnh báo khi đạt 80% ngân sách'` / `'Nhắc nhở kịp thời trước khi vượt ngân sách'`
     - `100%`: `'Cảnh báo khi đạt 100% ngân sách'` / `'Thông báo ngay khi đã chi hết hạn mức'`
     - `120%`: `'Cảnh báo nghiêm trọng tại 120%'` / `'Cảnh báo bội chi tài chính vượt mức'`
  5. `gap: 32` + `FilledButton` full-width `height: 52px`: `'Lưu thay đổi'` hoặc `'Tạo ngân sách'` (`16px / w700`).
- **API Mapping:** Local `saveBudget` / `deleteBudget`; Backend `POST /v1/budgets`, `GET /v1/budgets/{id}`, `DELETE /v1/budgets/{id}`, `POST /v1/sync/push`.

---

### 2.9. `HouseholdBudgetScreen` (`/households`)
- **File:** `features/households/presentation/screens/household_budget_screen.dart`
- **Header / AppBar:** Title `'Ngân sách chung & Gia đình'`; Actions: `group-add-outlined` (nhập mã mời) + `add-home-outlined` (tạo nhóm mới).
- **UI States:**
  - Loading / Error.
  - Empty: icon `groups-2-outlined` (`64px`), `'Chưa có nhóm ngân sách chung'`, giải thích quyền riêng tư, 2 nút `Wrap(spacing: 12)`: `FilledButton('Tạo nhóm')` + `OutlinedButton('Nhập mã mời')`.
- **Body Layout (`ListView`, `padding: 16`):**
  1. Nếu `households.length > 1`: `DropdownButtonFormField` `'Nhóm đang xem'` + `gap: 12`.
  2. **Members Card (`Card`, `padding: 16`):** `'Thành viên (N)'` + `TextButton.icon('Mời thêm')` → dialog tạo mã mời `BT-XXXXXX` + deep link `billtracker://household/join?code=...` + nút `'Sao chép link'`. Danh sách thành viên dạng `Wrap` `Chip` (icon `star` cho `owner`, `person-outline` cho `member`).
  3. `gap: 16` + **Shared Budgets Section:** Header `'Ngân sách chung'` + `'Thêm hạn mức'` (dialog chọn category + hạn mức tháng). Danh sách card ngân sách chung: tên category + `'spent / limit'` + `LinearProgressIndicator(height: 8)`.
  4. `gap: 16` + **Shared Spending Attribution Section:** `'Chi tiêu đã chia sẻ (Ai chi tiêu gì)'`. Chỉ hiển thị giao dịch có `isShared === true` (`CircleAvatar` chữ cái đầu tên, title `merchant ?? categoryId`, subtitle `'Người chi: ${createdByName} · ${occurredAt.toDisplayDateTime()}'`, trailing `'-${amount.toVnd()}'` màu `error`).
- **API Mapping (đã code sẵn trong `HouseholdApiClient`, chưa cấu hình `baseUrl` trong DI):**
  - `GET /v1/households`, `POST /v1/households`, `GET /v1/households/{id}`
  - `POST /v1/households/{id}/invites`, `POST /v1/households/invites/accept`, `DELETE /v1/households/{id}/members/{uid}`
  - `GET /v1/households/{id}/budgets`, `POST /v1/households/{id}/budgets`
  - `GET /v1/households/{id}/transactions`

---

### 2.10. `ReportsScreen` (`/reports`)
- **File:** `features/reports/presentation/screens/reports_screen.dart`
- **Header / AppBar:** Title `'Báo cáo chi tiêu'`.
- **Body Layout (`Column`):**
  1. `MonthPickerBar` (pinned top) + `Divider(height: 1)`.
  2. `Expanded`:
     - **Loading / Error.**
     - **Empty (`totalExpense == 0 && totalIncome == 0`):** icon `bar-chart` `64px`, `'Chưa có giao dịch trong tháng'`, mô tả.
     - **Data (`ListView`, `padding: { top: 12, bottom: 96 }`):**
       1. `ReportMetricsOverview` (Tổng chi + % MoM, Thu nhập, Số dư ròng)
       2. `gap: 20` + `CategoryDonutChart` (`fl_chart` PieChart)
       3. `gap: 20` + `CategorySpendingList`
       4. `gap: 24` + `TopExpensesWidget` (Top 5 giao dịch chi tiêu lớn nhất kèm thumbnail)
       5. `gap: 24` + `MonthlyTrendChart` (`fl_chart` BarChart 6 tháng gần nhất)
- **API Mapping:** Hoàn toàn tính toán cục bộ từ SQLite (`ReportRepositoryImpl.watchMonthlyReport`). *Ghi chú: `ReportPdfService` tồn tại nhưng chưa nối vào UI.*

---

### 2.11. `SettingsScreen` (`/settings`)
- **File:** `features/settings/presentation/screens/settings_screen.dart`
- **Header / AppBar:** Title `l10n.settingsTitle` (`'Cài đặt & Dữ liệu'`).
- **Body Layout (`ListView`, `padding: { top: 12, bottom: 96 }`), mỗi nhóm gồm `_SectionHeader` (`padding: 20×6`, `14px / w700 / muted`) + `Card(margin: { horizontal: 16, vertical: 4 })`:**
  1. **Section 0 — `'Trợ lý chi tiêu'`:**
     - `Cấu hình trợ lý` (icon `auto-awesome`) → mở `AssistantSettingsSheet`.
     - `Divider(1)` + `AssistantEntryTile` (`Mở trợ lý chi tiêu` → mở `AssistantPopup`).
  2. **Section 1 — `'Bảo mật & Quyền riêng tư'`:**
     - `SwitchListTile` (`fingerprint`): `'Khóa sinh trắc học / PIN'` → `securityService.setLockEnabled`.
     - `Divider(1)` + `ListTile` (`lock-reset`): `'Thiết lập lại mã PIN'` (RN: điều hướng tới màn hình đặt PIN mới).
     - `Divider(1)` + `SwitchListTile` (`photo-library-outlined`): `'Lưu ảnh gốc vào thư viện'` (`keepOriginalPhotosProvider`).
  3. **gap: 20 + Section 2 — `'Dung lượng & Sao lưu'`:**
     - `Bộ nhớ đã sử dụng`: subtitle `'Ảnh: X MB (N tệp) · CSDL: Y KB'`, trailing `formattedTotalSize` (`16px / w700 / primary`).
     - `Xuất dữ liệu Excel / CSV` (`table-chart-outlined`) → xuất file `.csv` RFC 4180 vào thư mục app documents + SnackBar đường dẫn.
     - `Sao lưu toàn bộ (JSON)` (`backup-outlined`) → xuất file `.json` + SnackBar.
     - `Khôi phục từ file sao lưu` (`settings-backup-restore`) → `AlertDialog` dán JSON + `'Khôi phục'`.
  4. **gap: 20 + Section 3 — `'Đồng bộ hóa đám mây (Tùy chọn)'`:**
     - Info block: vòng tròn xanh lá (`#4CAF50` @ 12%) + icon `offline-pin` + `'Chế độ Local-first an toàn'` + mô tả.
     - `SwitchListTile` (`cloud-sync-outlined`): `'Bật đồng bộ đám mây'` (`cloudSyncEnabledProvider` + log analytics `sync_enabled`).
  5. **gap: 20 + Section 4 — `'Vùng nguy hiểm'`:**
     - `Card` nền `errorContainer @ ~15.7%`, viền `1px solid error @ ~31%`, `borderRadius: 12`, `ListTile` (`delete-forever`, chữ `error`, `'Xóa toàn bộ dữ liệu'`) → `AlertDialog` cảnh báo → `DataManagementService.deleteAllData()` (xóa mọi bảng + xóa thư mục ảnh).
  6. **gap: 24 + Footer:** `'BillTracker'` (`16px / w800`) + `'Phiên bản 1.0.0 · Local-first & Smart Receipt Scanner'` (`12px / muted`).
- **API Mapping:**
  - Local: `LocalSecurityService`, `DataManagementService`, `SecureAssistantSettingsStore`.
  - Backend (khi bật Cloud Sync / Account trong tương lai):
    - Auth & Devices: `POST /v1/auth/exchange`, `POST /v1/auth/refresh`, `GET/POST/DELETE /v1/devices`
    - Sync: `POST /v1/sync/push`, `GET /v1/sync/pull`, `GET /v1/sync/bootstrap`
    - Privacy & Export: `GET /v1/me`, `GET /v1/me/export`, `GET /v1/me/export/{job_id}`, `DELETE /v1/me`

---

### 2.12. `RecurringTransactionScreen` (`/feed/recurring-rules`) & `RecurringRuleEditScreen` (`/feed/recurring-rules/new/:ruleId`)
- **Files:** `recurring_transaction_screen.dart`, `recurring_rule_edit_screen.dart`
- **`RecurringTransactionScreen`:**
  - AppBar: `'Giao dịch định kịt'` *(RN sửa `'Giao dịch định kỳ'`)*. FAB `+` tạo quy tắc mới.
  - States: Loading (spinner), Error, Empty (icon `repeat` `56px` + `'Chưa có quy tắc nào'`).
  - ListView: mỗi item là `Card(margin: {16, 4, 16, 4})` → `ListTile` (leading `repeat`, title `'${amount.toVnd()} • ${_describeRule}'`, subtitle `'Từ ${startDate} – Đến ${endDate}'`, trailing `PopupMenuButton`: `Sửa` / `Tạm dừng`↔`Mở lại` / `Xoá`).
- **`RecurringRuleEditScreen`:**
  - AppBar: `'Đặt giao dịch định kỳ'` hoặc `'Sửa quy tắc'`.
  - Body (`SingleChildScrollView`, `padding: 16×12`): `AmountNumpad` + `SegmentedButton` (`Chi tiêu` / `Thu nhập`) + `CategoryPicker` + `TextField` merchant & note + `SegmentedButton` Tần suất (`Hàng ngày` / `Hàng tuần` / `Hàng tháng`) → điều kiện theo tần suất (chọn Thứ 2–CN cho tuần, hoặc Dropdown ngày 1–28 cho tháng) + `ListTile` `'Bắt đầu từ'` (DatePicker) + `SwitchListTile` `'Đang hoạt động'` + inline error text + full-width `FilledButton('Lưu quy tắc')`.
- **API Mapping:** Hiện lưu hoàn toàn ở bảng `recurring_rules` trong Drift/SQLite (chưa có bảng/endpoint riêng trên backend; cũng lưu ý `checkAndRunDueRules()` chưa được gọi tự động trong Flutter hiện tại).

---

### 2.13. `AssistantPopup` / `AssistantChatPanel` (Overlay)
- **Files:** `assistant_popup.dart`, `assistant_chat_panel.dart`, `assistant_settings_sheet.dart`
- **API Mapping:**
  - **Mặc định (13 intents offline):** Xử lý 100% on-device bằng `AssistantNlu` + `AssistantEngine` đọc từ Drift/SQLite (tổng chi, thu nhập, top 5, danh mục, đếm giao dịch, so sánh tháng, ngân sách, gần đây, tạo draft giao dịch, hỗ trợ/phản hồi).
  - **Cloud AI tùy chọn (BYO key từ client):**
    - OpenAI-compatible: `POST {baseUrl}/chat/completions` (`Authorization: Bearer {apiKey}`)
    - Google Gemini: `POST {baseUrl}/models/{model}:generateContent` (`x-goog-api-key: {apiKey}`)
  - **Backend proxy (P2, tùy chọn nếu dùng qua server):** `POST /v1/assistant/chat` (yêu cầu JWT + rate limit).
