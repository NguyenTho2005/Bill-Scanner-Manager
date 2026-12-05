# BillTracker — Đặc tả Design System & Navigation (Flutter → React Native TypeScript)

> **Nguồn đối chiếu:** `bill_tracker/lib/core/theme/app_theme.dart`, `bill_tracker/lib/core/router/app_router.dart`, `bill_tracker/lib/core/router/routes.dart`, `bill_tracker/lib/main.dart`, `bill_tracker/lib/core/database/app_database.dart`, `bill_tracker/pubspec.yaml`, `bill_tracker/l10n.yaml`, `bill_tracker/lib/l10n/app_vi.arb`, `PRD.md`, `PROJECT_CONTEXT.md`.
>
> **Triết lý thiết kế (`AppTheme`):** Flat design / Minimalism — bề mặt đơn sắc (monochrome), một màu nhấn xanh lá dịu (quiet green accent), viền mảnh 1px (hairline borders), một họ font sans-serif duy nhất (`Inter`). Mặc định **không đổ bóng, không gradient** (ngoại trừ vài điểm nhấn cục bộ ở `ReportMetricsOverview`, `PhotoGridView`, `AssistantChatPanel`, `ChatMessageBubble`, `AssistantPopup`).

---

## 1. Design Tokens

### 1.1. Bảng màu (Color Tokens)

#### A. Bảng màu nền tảng (`AppTheme` — Light & Dark)
Ứng dụng hỗ trợ `ThemeMode.system` (tự động theo hệ thống trong `BillTrackerApp`, `lib/main.dart#L121`).

| Token | Flutter Source | Light Mode (Hex) | Dark Mode (Hex) | Ghi chú sử dụng RN |
|---|---|---|---|---|
| `brandAccent` | `_accentLight` / `_accentDark` | `#1A6B4A` | `#6FCF97` | Map vào `colorScheme.secondary` và `tertiary` |
| `onAccent` | `onSecondary` | `#FFFFFF` | `#06210F` | Chữ/icon trên nền `brandAccent` |
| `background` | `background` / `_darkBackground` | `#FFFFFF` | `#0B0B0C` | `scaffoldBackgroundColor`, `surface`, `onPrimary`, AppBar, Card, Dialog, BottomSheet |
| `surface` | `colorScheme.surface` | `#FFFFFF` | `#0B0B0C` | Bề mặt chính |
| `surfaceContainerLow` | `surfaceContainerLow` / `Lowest` | `#FFFFFF` | `#0B0B0C` | Đồng nhất với `background` |
| `surfaceAlt` | `surfaceAlt` / `_darkSurfaceAlt` | `#F5F5F6` | `#1C1C1F` | Input fill, `primaryContainer`, `secondaryContainer`, `tertiaryContainer`, `surfaceContainer*`, Tab active indicator |
| `card` | `cardTheme.color` | `#FFFFFF` | `#0B0B0C` | Nền `Card` (viền 1px `line`) |
| `ink` (Text Primary) | `ink` / `_darkInk` | `#111113` | `#F4F4F5` | `colorScheme.primary`, `onSurface`, `onPrimaryContainer`, `onSecondaryContainer`, icon mặc định, nút CTA chính (`FilledButton`/`ElevatedButton`/`FAB`), SnackBar bg |
| `muted` (Text Secondary / Muted) | `muted` / `_darkMuted` | `#6E6E76` | `#9A9AA2` | `onSurfaceVariant`, hint, label, subtitle, icon unselected, disabled (`alpha 0.5`) |
| `line` (Border / Divider) | `line` / `_darkLine` | `#E9E9EC` | `#2A2A2E` | `outline`, `outlineVariant`, `dividerColor`, viền Card/AppBar/Dialog/OutlinedButton |
| `disabled` | `disabledColor` | `#6E6E7680` (`0.5` opacity) | `#9A9AA280` (`0.5` opacity) | Trạng thái disabled |
| `highlight` | `highlightColor` | `#1111130A` (`0.04` opacity) | `#F4F4F50A` (`0.04` opacity) | Press/hover highlight |
| `splash` | `splashColor` | `#1111130F` (`0.06` opacity) | `#F4F4F50F` (`0.06` opacity) | Ripple/tap feedback |
| `selection` | `selectionColor` | `#11111326` (`0.15` opacity) | `#F4F4F526` (`0.15` opacity) | Text selection highlight |

> **Lưu ý quan trọng về Material 3 `ColorScheme.fromSeed`:**
> Trong `app_theme.dart#L46-L72`, `colorScheme` được tạo từ `ColorScheme.fromSeed(seedColor: ink, brightness: brightness)` rồi `.copyWith(...)`. Các màu **`error`, `onError`, `errorContainer`, `onErrorContainer`** KHÔNG bị ghi đè trong `.copyWith(...)`, nên chúng lấy giá trị chuẩn Material 3:
> - **Light Mode (M3 baseline):** `error`: `#BA1A1A`, `onError`: `#FFFFFF`, `errorContainer`: `#FFDAD6`, `onErrorContainer`: `#410002` (trong M3 Flutter 3.44 có thể là `#93000A`).
> - **Dark Mode (M3 baseline):** `error`: `#FFB4AB`, `onError`: `#690005`, `errorContainer`: `#93000A`, `onErrorContainer`: `#FFDAD6`.
> - **Lưu ý `primary` trong `AppTheme`:** `colorScheme.primary` được override thành `ink` (`#111113` Light / `#F4F4F5` Dark), KHÔNG phải xanh lá! Vì vậy các chỗ dùng `colorScheme.primary` (như số dương Thu nhập trong `FeedStatsHeader`, nút chính, tab active, progress bar ngân sách an toàn) thực tế hiển thị **màu đen `#111113` (Light) / trắng ngà `#F4F4F5` (Dark)**. Chỉ các chỗ dùng `AppColors.*` hoặc `Colors.*` mới có màu sắc riêng.

#### B. Màu ngữ nghĩa & Trạng thái (`AppColors` & Hardcoded Widget Colors)

| Nhóm | Token / Vị trí | Giá trị Hex / Alpha | Ý nghĩa & Nơi dùng |
|---|---|---|---|
| **Status (Core)** | `AppColors.success` | `#4CAF50` | Trạng thái thành công, dot online của `AssistantBubble`, icon check draft `created`, `NoteTone.success` (`alpha 30/255 ≈ 12%`) |
| **Status (Core)** | `AppColors.warning` | `#FF9800` | Cảnh báo chung |
| **Status (Core)** | `AppColors.danger` | `#F44336` | Nguy hiểm / lỗi |
| **Budget Progress** | `AppColors.budgetSafe` | `#4CAF50` | Khai báo token (`BudgetCard` thực tế dùng `colorScheme.primary` cho "Trong tầm kiểm soát") |
| **Budget Progress** | `AppColors.budgetWarning` | `#FF9800` | Khai báo token (`BudgetCard` & `BudgetSummaryCard` thực tế dùng `Colors.orange` = `#FF9800` cho `>= 80%`) |
| **Budget Progress** | `AppColors.budgetExceeded` | `#F44336` | Khai báo token (`BudgetCard` & `BudgetSummaryCard` thực tế dùng `colorScheme.error` cho `>= 100%`) |
| **Income / Expense (Card Overlay)** | `PhotoGridView` (`_PhotoGridCard`) | Expense: `#FF8A80` / Income: `#B9F6CA` | Chữ số tiền trên nền đen gradient của Photo Grid card |
| **Income / Expense (List & Detail)** | `FeedStatsHeader`, `VisualFeedScreen`, `TransactionDetailScreen`, `ReportMetricsOverview` | Expense: `colorScheme.error` (`#BA1A1A` / `#FFB4AB`)<br>Income: `colorScheme.primary` (`#111113` / `#F4F4F5`) hoặc `Colors.green` (`#4CAF50` trong `ReportMetricsOverview`) | `ReportMetricsOverview` dùng `Colors.green` (`#4CAF50`) cho Thu nhập & badge giảm chi tiêu |
| **Transaction Status** | `TransactionStatus` enum | `draft`, `confirmed`, `needs_review`, `failed` | Không có token `Paid`/`Overdue`/`Pending`; `needs_review` hiển thị banner `colorScheme.errorContainer` + icon `colorScheme.error` trong `ReceiptScanScreen` |
| **Action Option Icons** | `_MainShell._showAddTransactionSheet` & `ImageSourceSheet` | Product Snap / Camera: `Colors.deepOrange` (`#FF5722`)<br>Receipt Scan / Gallery: `Colors.indigo` (`#3F51B5`)<br>Manual Entry: `Colors.teal` (`#009688`) | Vòng tròn icon 48×48 nền `iconColor.withAlpha(30)` (`~12%` opacity), icon 24px màu `iconColor` |
| **Settings Local-first** | `SettingsScreen` | `Colors.green` (`#4CAF50`), nền vòng tròn `alpha 30` (`~12%`) | Icon `offline_pin_rounded` trong card Đồng bộ đám mây |
| **Numpad border** | `AmountNumpad._buildKey` | `Colors.grey.withAlpha(50)` (`#9E9E9E` @ `19.6%`) | Viền 1px của phím số |
| **Photo Grid Fallback** | `PhotoGridView` | Overlay badge: `#000000` @ `alpha 160` (`62.7%`) | Pill badge nguồn + tên danh mục góc trên trái ảnh |

#### C. Màu Danh mục Hệ thống (`AppColors` & `defaultCategories` trong `app_database.dart`)

| ID (`id`) | Tên hiển thị (`name`) | Icon (`icon`) | Hex (`colorValue`) | Alpha-tint bg (`withAlpha(40)` / `~15.7%`) |
|---|---|---|---|---|
| `food_drinks` | Ăn uống | `restaurant` | `#FF6B35` | `#FF6B3528` |
| `transport` | Di chuyển | `directions_car` | `#2196F3` | `#2196F328` |
| `shopping` | Mua sắm | `shopping_bag` | `#9C27B0` | `#9C27B028` |
| `entertainment` | Giải trí | `movie` | `#E91E63` | `#E91E6328` |
| `health` | Sức khỏe | `medical_services` | `#4CAF50` | `#4CAF5028` |
| `education` | Giáo dục | `school` | `#00BCD4` | `#00BCD428` |
| `bills` | Hóa đơn | `receipt` | `#FF9800` | `#FF980028` |
| `work` | Công việc | `work` | `#607D8B` | `#607D8B28` |
| `travel` | Du lịch | `flight` | `#009688` | `#00968828` |
| `other` | Khác | `more_horiz` | `#9E9E9E` | `#9E9E9E28` |

#### D. Gradients (chỉ dùng tại 4 component cụ thể)

| Component | Direction | Stops / Colors |
|---|---|---|
| `PhotoGridView` (`_PhotoGridCard` bottom overlay) | Top → Bottom (`0,0` → `0,1`) | `transparent` (`#00000000`) → `rgba(0,0,0,0.784)` (`alpha 200`) |
| `ReportMetricsOverview` (Main Expense Card) | TopLeft → BottomRight | `primaryContainer.withAlpha(150)` (`#F5F5F696` / `#1C1C1F96`) → `surfaceContainerHighest.withAlpha(120)` (`#F5F5F678` / `#1C1C1F78`) |
| `AssistantChatPanel` (`_PanelHeader`) | TopLeft → BottomRight | `primaryContainer.withAlpha(isDark ? 90 : 165)` → `surface` |
| `AssistantChatPanel` (`_EmptyState` banner) | TopLeft → BottomRight | `primaryContainer.withAlpha(isDark ? 80 : 150)` → `surfaceContainerHighest.withAlpha(isDark ? 70 : 90)` |
| `AssistantChatPanel` (`_AssistantAvatar`) & `ChatMessageBubble` (`_AssistantGlyph`) | TopLeft → BottomRight | `[colorScheme.primary, AppColors.bills]` (`#111113` / `#F4F4F5` → `#FF9800`) |
| `ChatMessageBubble` (User message bubble) | TopLeft → BottomRight | `[colorScheme.primary, Color.alphaBlend(#FF980096, colorScheme.primary)]` |

---

### 1.2. Typography

- **Font Family duy nhất:** `Inter` (loaded via `google_fonts: ^6.2.1`, `GoogleFonts.inter`). Trong React Native nên cài `@expo-google-fonts/inter` hoặc bundle file font `Inter-Regular.ttf`, `Inter-Medium.ttf`, `Inter-SemiBold.ttf`, `Inter-Bold.ttf`, `Inter-ExtraBold.ttf`, `Inter-Black.ttf` (`400`–`900`).
- **Màu chữ mặc định:** `ink` (`#111113` Light / `#F4F4F5` Dark).

#### Type Scale (`AppTheme._flatTextTheme`)

| Token | fontSize (px) | fontWeight | lineHeight (multiplier / px) | letterSpacing (px) | Ghi chú sử dụng |
|---|---:|---|---:|---:|---|
| `displayLarge` | `40` | `700` (Bold) | `1.10` (`44`) | `-1.2` | Hero display |
| `displayMedium` | `34` | `700` (Bold) | `1.15` (`39.1`) | `-1.0` | `AmountNumpad` hiển thị số tiền |
| `displaySmall` | `28` | `700` (Bold) | `1.20` (`33.6`) | `-0.6` | Display nhỏ |
| `headlineLarge` | `26` | `700` (Bold) | auto | `-0.4` | Headline lớn |
| `headlineMedium` | `22` | `600` (SemiBold) | auto | `-0.3` | `LockScreen` title (`w700`), `TransactionDetailScreen` amount (`w800`), `ReportMetricsOverview` total (`w900`) |
| `headlineSmall` | `20` | `600` (SemiBold) | auto | `-0.2` | `LockScreen` numpad key, `CreateEditBudgetScreen` input, `BudgetSummaryCard` spent (`w800`), `DraftCard` amount (`w700`) |
| `titleLarge` | `18` | `600` (SemiBold) | auto | `-0.2` | `FeedStatsHeader` balance (`w800`), `AssistantSettingsSheet` heading (`w700`) |
| `titleMedium` | `16` | `600` (SemiBold) | auto | `0` | `BudgetCard` cat name (`w700`), `MonthPickerBar` month label (`w700`), `ReportMetricsOverview` subcards (`w700`) |
| `titleSmall` | `14` | `600` (SemiBold) | auto | `0` | Section headers (`w700`), `FeedStatsHeader` label, `TopExpensesWidget` amount (`w800`) |
| `bodyLarge` | `16` | `400` (Regular) | `1.45` (`23.2`) | `0` | Body lớn (`LockScreen` subtitle) |
| `bodyMedium` | `14` | `400` (Regular) | `1.45` (`20.3`) | `0` | Body chuẩn, chat bubble text, `DetailRow`, `CategorySpendingList` |
| `bodySmall` | `12` | `400` (Regular) | `1.40` (`16.8`) | `0` | Subtitles, metadata, timestamps, hints |
| `labelLarge` | `14` | `600` (SemiBold) | auto | `0` | Button labels, percentage badges (`BudgetCard`) |
| `labelMedium` | `12` | `500` (Medium) | auto | `0` | Navigation labels, `AmountNumpad` caption, `MetricBlock` title |
| `labelSmall` | `11` | `500` (Medium) | auto | `0` | Chips, badge counts, assistant meta, `CategorySpendingList` % (`w700`) |

#### Component-specific Text Styles (`AppTheme` overrides & inline)

| Component | fontSize | fontWeight | letterSpacing | lineHeight | Color |
|---|---:|---|---:|---:|---|
| `AppBar` title (`appBarTheme.titleTextStyle`) | `20` | `700` | `-0.3` | auto | `ink` (`VisualFeedScreen` ghi đè `w800`) |
| `Dialog` title | `20` | `700` | `-0.3` | auto | `ink` |
| `Dialog` content | `14` | `400` | `0` | `1.45` (`20.3`) | `muted` |
| `ElevatedButton` / `FilledButton` / `OutlinedButton` | `15` | `600` | `0` | auto | `background` (Filled/Elevated) / `ink` (Outlined) |
| `TextButton` | `14` | `600` | `0` | auto | `ink` |
| `Input` hint / label | `14` | `400` | `0` | auto | `muted` |
| `Input` helper / error | `12` | `400` | `0` | auto | `muted` / `colorScheme.error` |
| `NavigationBar` label | `12` | `600` (selected) / `500` (unselected) | `0` | auto | `ink` / `muted` |
| `SnackBar` content | `14` | `400` | `0` | auto | `background` |
| `PopupMenu` item | `14` | `400` | `0` | auto | `ink` |
| `MetricRow` value (`ChatMessageBubble`) | `14` | `700` | `0` | auto | `ink` + `tabular-nums` (`FontFeature.tabularFigures()`) |

---

### 1.3. Spacing, Border Radius, Elevation & Shadows

#### A. Spacing Scale (`AppSpacing`)
| Token | Giá trị (dp/px) |
|---|---|
| `AppSpacing.xs` | `4` |
| `AppSpacing.sm` | `8` |
| `AppSpacing.md` | `16` |
| `AppSpacing.lg` | `24` |
| `AppSpacing.xl` | `32` |
| `AppSpacing.xxl` | `48` |

**Quy ước khoảng cách thực tế trong UI:**
- **Screen horizontal margin:** `16px` (hầu hết card, list, filter bar, form); `20px` cho AppBar `titleSpacing` và section headers (`BudgetListScreen`, `SettingsScreen`).
- **Bottom scroll clearance:** `paddingBottom: 96px` trên các màn hình tab chính (`VisualFeedScreen`, `BudgetListScreen`, `ReportsScreen`, `SettingsScreen`) để tránh bị FAB / Floating Assistant Bubble che khuất item cuối.
- **Form field vertical gap:** `12px` giữa các TextField/Dropdown; `16px–24px` giữa các section.
- **Card internal padding:** `16px` chuẩn (`14px` cho `BudgetForecastBanner`, `18px` cho `FeedStatsHeader`, `20px` cho `BudgetSummaryCard` & `ReportMetricsOverview`).
- **Button padding:** `horizontal: 24, vertical: 15` (Filled/Elevated/Outlined); `horizontal: 16, vertical: 12` (TextButton).
- **Input contentPadding:** `horizontal: 16, vertical: 15`.

#### B. Border Radius (`AppRadius` & Component Overrides)
| Token / Vị trí | Giá trị (px) | Áp dụng |
|---|---|---|
| `AppRadius.sm` | `8` | Thumbnail trong `TopExpensesWidget`, `MonthPickerBar` inkwell |
| `AppTheme.navigationBarTheme` indicator | `9` | Active pill của Bottom Navigation Bar |
| `AppTheme.inputDecorationTheme`, Buttons | `10` | `TextField`, `ElevatedButton`, `FilledButton`, `OutlinedButton`, `TextButton` |
| `AppRadius.md` / `SnackBar` / `PopupMenu` | `12` | `AmountNumpad` keys, `CategoryPicker` item, `PhotoGridView` card, `TopExpensesWidget` card, `ReportMetricsOverview` sub-cards, `NoteCallout`, `DraftCard`, `MetricsTable`, `TransactionsList`, `AssistantEntryTile` |
| `AppTheme.cardTheme` / `_AddOptionCard` / `_SourceOptionCard` | `14` | `Card` mặc định, `_AddOptionCard`, `_SourceOptionCard`, `_PromptTile`, `AssistantSettingsSheet` toggle box |
| `AppRadius.lg` / `FAB` | `16` | `FloatingActionButton`, `FeedStatsHeader`, `BudgetSummaryCard`, `BudgetCard`, `CategorySpendingList`, `MonthlyTrendChart`, `ReportMetricsOverview` main card, `TransactionDetailScreen` photo |
| `AppTheme.dialogTheme` / Chat bubbles | `18` | `AlertDialog`, `ChatMessageBubble` (góc nhọn `5px` ở góc dưới-phải cho user và trên-trái cho assistant) |
| `AppTheme.bottomSheetTheme` | `20` (top) | Modal Bottom Sheets (`_showAddTransactionSheet`, `ImageSourceSheet`), `_EmptyState` hero banner |
| `AppRadius.xl` / `ChatInputBar` | `24` | `LockScreen` app icon box (`24`), `ChatInputBar` pill container (`24`) |
| `AssistantPopup` | `26` | Floating popup container |
| `AppRadius.full` | `999` | Pill chips, search bar (`FeedFilterBar`), progress bars, PIN numpad keys, circular avatars/badges |

#### C. Elevation & Shadows
Triết lý mặc định: **`elevation: 0`** cho toàn bộ AppBar, Card, Button, Dialog, BottomSheet, PopupMenu, FAB, NavigationBar, SnackBar. Thay bằng viền `1px` màu `line` (`#E9E9EC` Light / `#2A2A2E` Dark).

**3 ngoại lệ có đổ bóng (đều nằm trong module `assistant`):**
1. **`_AssistantPopupLayout` (`assistant_popup.dart#L75-L76`):** `elevation: 24`, `shadowColor: rgba(0, 0, 0, 0.353)` (`alpha 90`), kèm viền `0.6px` màu `outlineVariant.withAlpha(150)`.
2. **`_AssistantAvatar` (`assistant_chat_panel.dart#L303-L308`):** `boxShadow: [{ color: primary.withAlpha(60) (~23.5%), blurRadius: size / 4, offset: { width: 0, height: 2 } }]`.
3. **`ChatMessageBubble` (user bubble, `chat_message_bubble.dart#L65-L71`):** `boxShadow: [{ color: primary.withAlpha(38) (~14.9%), blurRadius: 12, offset: { width: 0, height: 4 } }]`.

---

### 1.4. Assets, Icons & Đa ngôn ngữ (i18n)

#### A. Bộ Icon (`pubspec.yaml`)
- `uses-material-design: true` — sử dụng **Material Icons** (trong React Native dùng `@expo/vector-icons/MaterialIcons` hoặc `react-native-vector-icons/MaterialIcons`).
- **Không** dùng `flutter_svg`, **không** có custom icon font.
- **Mapping icon danh mục (`_resolveCategoryIcon` / `_resolveIcon`):**

| DB `icon` string | Flutter `IconData` | Material Icon Name (RN) |
|---|---|---|
| `restaurant` | `Icons.restaurant_rounded` | `restaurant` |
| `directions_car` | `Icons.directions_car_rounded` | `directions-car` |
| `shopping_bag` | `Icons.shopping_bag_rounded` | `shopping-bag` |
| `movie` | `Icons.movie_rounded` | `movie` |
| `medical_services` | `Icons.medical_services_rounded` | `medical-services` |
| `school` | `Icons.school_rounded` | `school` |
| `receipt` | `Icons.receipt_long_rounded` | `receipt-long` |
| `work` | `Icons.work_rounded` | `work` |
| `flight` | `Icons.flight_rounded` | `flight` |
| `more_horiz` / fallback | `Icons.category_rounded` | `category` |

#### B. Assets (`bill_tracker/assets/` & `pubspec.yaml`)
Khai báo trong `pubspec.yaml`:
- `assets/icons/categories/` → hiện chỉ có `.gitkeep` (rỗng)
- `assets/images/` → hiện chỉ có `.gitkeep` (rỗng)
- `assets/fonts/` → hiện chỉ có `.gitkeep` (rỗng; font Inter được tải runtime qua `google_fonts: ^6.2.1`)

#### C. Cấu trúc đa ngôn ngữ (`l10n.yaml` + `app_vi.arb`)
- **`l10n.yaml`:**
  - `arb-dir: lib/l10n`
  - `template-arb-file: app_vi.arb`
  - `output-localization-file: app_localizations.dart`
  - `output-class: AppLocalizations`
  - `nullable-getter: false`
- **Cấu hình runtime (`main.dart#L125-L127`):** `locale: const Locale('vi')` cố định tiếng Việt.
- **`lib/l10n/app_vi.arb` (58 keys):**
  - Chung: `appName`, `ok`, `cancel`, `save`, `edit`, `delete`, `confirm`, `retry`, `loading`, `errorUnknown`
  - Điều hướng: `navFeed`, `navBudget`, `navReports`, `navSettings`
  - Giao dịch / Camera: `addTransaction`, `productSnap`, `receiptScan`, `manualEntry`, `amount`, `amountHint`, `amountRequired`, `category`, `merchant`, `merchantHint`, `note`, `noteHint`, `date`, `paymentMethod`
  - Danh mục: `catFoodDrinks`, `catTransport`, `catShopping`, `catEntertainment`, `catHealth`, `catEducation`, `catBills`, `catWork`, `catTravel`, `catOther`
  - Thanh toán: `paymentCash`, `paymentCard`, `paymentTransfer`, `paymentEwallet`
  - AI / Bảo mật / Ngân sách / Thời gian: `aiSuggested`, `aiLowConfidence`, `editBeforeSave`, `biometricPrompt`, `biometricSubtitle`, `pinEnter`, `pinForgot`, `budgetLimit`, `budgetSpent`, `budgetRemaining`, `budgetExceeded`, `budgetWarning80` (có placeholder `{category}`), `today`, `yesterday`, `thisMonth`, `lastMonth`
  - Màn hình Cài đặt (`settings*`): 25 keys (`settingsTitle` .. `settingsDeleteAllSubtitle`) — hiện tại **chỉ `SettingsScreen` đọc `AppLocalizations`**, các màn hình còn lại dùng string tiếng Việt viết trực tiếp trong code. Khi rebuild sang RN nên gom toàn bộ chuỗi UI vào 1 file i18n `vi.json` (`i18next` / `expo-localization`).

---

## 2. Navigation & App Shell

### 2.1. Auth / App Lock Gate (`main.dart` & `app_router.dart`)
- **Orientation:** Portrait-only (`portraitUp`, `portraitDown`).
- **Auto-lock lifecycle (`_BillTrackerAppState.didChangeAppLifecycleState`):**
  - Khi app chuyển sang `paused` hoặc `detached`, kiểm tra `securityService.isLockEnabled`. Nếu `true` → gọi `appLockProvider.notifier.lock()`.
  - Khởi động (`AppLockNotifier.build`): mặc định `state = false` (locked), đọc `security.isLockEnabled`; nếu `false` → `state = true` (cho qua ngay); nếu `true` → giữ ở `/lock`.
- **Redirect Guard (`GoRouter.redirect`):**
  - `!isAuthenticated && location != '/lock'` → redirect `/lock`
  - `isAuthenticated && location == '/lock'` → redirect `/feed`

### 2.2. Bottom Tab Bar & Main Shell (`_MainShell`)
Dùng Material 3 `NavigationBar` (`height: 68px`, `elevation: 0`, `backgroundColor: background`, `indicatorColor: surfaceAlt`, `indicatorShape: borderRadius 9px`, `labelBehavior: alwaysShow`):

| Tab Index | Route | Label | Icon (Unselected) | Icon (Selected) | FAB đi kèm |
|---:|---|---|---|---|---|
| `0` | `/feed` | `Giao dịch` | `photo_library_outlined` | `photo_library` | `FloatingActionButton` (`Icons.add`, tooltip `'Thêm giao dịch'`, vị trí `endFloat`, mở Add Transaction Bottom Sheet) |
| `1` | `/budget` | `Ngân sách` | `pie_chart_outline` | `pie_chart` | `BudgetListScreen` tự render `FloatingActionButton.extended` (`Icons.add_rounded` + `'Thêm ngân sách'`) |
| `2` | `/reports` | `Báo cáo` | `bar_chart_outlined` | `bar_chart` | Không có |
| `3` | `/settings` | `Cài đặt` | `settings_outlined` | `settings` | Không có |

**Floating Assistant Bubble (`AssistantBubbleHost`):**
- Bọc `body` của `_MainShell` **chỉ khi** `location` là 1 trong 4 root tabs (`/feed`, `/budget`, `/reports`, `/settings`) — tự động ẩn ở các màn hình con như `/feed/transaction/:id` hay `/feed/recurring-rules` để không che nút hành động phía dưới.
- Kích thước `58×58px`, vị trí mặc định `right: 14px, bottom: 78px` (nằm ngay trên Bottom Tab Bar; lưu ý ở tab `0` có thể gần FAB `endFloat` — khi người dùng kéo thả sẽ snap về cạnh trái hoặc phải gần nhất với `edge = 14px`).

### 2.3. Toàn bộ Bảng Routes, Stack Screens & Params

| Route Name | Path (Flutter GoRouter) | Thuộc Shell? | Params / Props truyền vào | Ghi chú & Migration RN (React Navigation) |
|---|---|---|---|---|
| `lock` | `/lock` | Không (Full-screen) | — | Màn hình khóa PIN/Biometric; không có back stack |
| `feed` | `/feed` | Có (Tab 0) | — | `VisualFeedScreen` |
| `transactionDetail` | `/feed/transaction/:id` | Có (Child of `/feed` -> ẩn Bubble, vẫn giữ BottomBar trong Flutter; **RN khuyến nghị push lên Root Stack để ẩn BottomBar**) | `id: string` (path param `transactionId`) | `TransactionDetailScreen` |
| `recurringRules` | `/feed/recurring-rules` *(khai báo nested `/recurring-rules` dưới `/feed`)* | Có (Child of `/feed`) | — | `RecurringTransactionScreen`. **Lưu ý bug ở Flutter:** `Routes.recurringRules = '/recurring-rules'` dùng `context.push(Routes.recurringRuleEdit)` bị lệch prefix nếu không gắn `/feed/`. Trong RN đặt vào Stack bình thường. |
| `recurringRuleEdit` | `/feed/recurring-rules/new/:ruleId` | Có (Child of `/feed`) | `ruleId?: string` (nullable; tạo mới nếu null) | `RecurringRuleEditScreen` |
| `budget` | `/budget` | Có (Tab 1) | — | `BudgetListScreen` |
| `reports` | `/reports` | Có (Tab 2) | — | `ReportsScreen` |
| `settings` | `/settings` | Có (Tab 3) | — | `SettingsScreen` |
| `createBudget` | `/budget/new` | Không (Stack) | `budgetId = undefined` | `CreateEditBudgetScreen` |
| `editBudget` | `/budget/edit/:id` | Không (Stack) | `id: string` (`budgetId`) | `CreateEditBudgetScreen` |
| `households` | `/households` | Không (Stack) | — | `HouseholdBudgetScreen` |
| `productSnap` | `/product-snap` | Không (Stack) | — | `ProductSnapScreen` (tự mở `ImageSourceSheet` ngay khi mount) |
| `receiptScan` | `/receipt-scan` | Không (Stack) | — | `ReceiptScanScreen` (tự mở `ImageSourceSheet` ngay khi mount) |
| `createTransaction` | `/transaction/new` | Không (Stack) | Optional: `initialAmount`, `initialCategoryId`, `initialMerchant`, `initialSource` | `CreateEditTransactionScreen` |
| `editTransaction` | `/transaction/edit/:id` | Không (Stack) | `id: string` -> fetch `Transaction` hoặc truyền `initialTransaction` | `_EditTransactionByIdScreen` → `CreateEditTransactionScreen`. Lưu ý `TransactionDetailScreen` dùng `Navigator.push(CreateEditTransactionScreen(initialTransaction: tx))` thay vì `context.push`. |

### 2.4. Modals, BottomSheets & Dialogs

| Tên | Kiểu trình bày | Trigger từ đâu | Hành động & Kết quả |
|---|---|---|---|
| **Add Transaction Sheet** (`_showAddTransactionSheet`) | Modal Bottom Sheet (`borderRadius top: 20`) | Nhấn FAB `+` ở Tab `Giao dịch` | 3 card lựa chọn:<br>1. **Chụp sản phẩm** → đóng sheet, push `/product-snap`<br>2. **Quét hóa đơn** → đóng sheet, push `/receipt-scan`<br>3. **Nhập thủ công** → đóng sheet, push `/transaction/new` |
| **Image Source Sheet** (`ImageSourceSheet`) | Modal Bottom Sheet (`borderRadius top: 20`) | Tự mở khi vào `ProductSnapScreen` / `ReceiptScanScreen`, hoặc nhấn nút Refresh (`Chụp lại`) | Trả về `ImageSource.camera` (`Chụp ảnh mới`), `ImageSource.gallery` (`Tải từ thư viện`), hoặc `null` (`Hủy`). Nếu `null` và chưa có ảnh → `pop()` màn hình. |
| **Assistant Popup** (`showAssistantPopup`) | GeneralDialog overlay (barrier `rgba(0,0,0,0.43)`, scale `0.92 → 1.0`, `260ms`, bo góc `26px`) | Nhấn `AssistantBubble` hoặc `AssistantEntryTile` ở `SettingsScreen` | Hiển thị `AssistantChatPanel` (chat lịch sử, starter prompts, confirm/dismiss draft giao dịch, mở `AssistantSettingsSheet`). |
| **Assistant Settings Sheet** (`AssistantSettingsSheet`) | Scrollable Modal Bottom Sheet (có `dragHandle`, keyboard-aware) | Icon `tune_rounded` trên header `AssistantChatPanel`, menu `Cấu hình trợ lý`, hoặc `SettingsScreen` | Bật/tắt Cloud AI (kèm AlertDialog xác nhận privacy), chọn provider (`OpenAI` / `Gemini`), nhập `Base URL`, `Model`, `API key` (lưu `SecureStorage`). |
| **Date & Time Picker** | Native `showDatePicker` + `showTimePicker` | `CreateEditTransactionScreen`, `RecurringRuleEditScreen`, `MonthPickerBar` | Chọn ngày/giờ (`2020` → `now + 365d` hoặc `2050`). |
| **System AlertDialogs** | Material `AlertDialog` (`radius 18`, viền `1px line`) | Nhiều màn hình | - Duplicate Warning (`_DuplicateWarningDialog` — `Hủy` / `Vẫn lưu`)<br>- Delete Transaction (`Hủy` / `Xóa` đỏ)<br>- Delete Budget (`Hủy` / `Xóa` đỏ)<br>- Clear Assistant Chat (`Huỷ` / `Xoá`)<br>- Enable Cloud AI Consent (`Để sau` / `Tôi đồng ý`)<br>- Create Household / Accept Invite / Show Invite Code / Create Shared Budget (`HouseholdBudgetScreen`)<br>- Import JSON (`SettingsScreen`)<br>- Delete All Data (`SettingsScreen` — `Hủy` / `Xóa toàn bộ dữ liệu` đỏ) |

### 2.5. Sơ đồ Luồng Điều hướng (Navigation Flow)

```mermaid
flowchart TD
    Boot["App Launch / Resume (if Lock enabled)"] --> Guard{"appLockProvider == true?"}
    Guard -- "false" --> Lock["/lock (LockScreen: Biometric -> PIN 4 digits)"]
    Lock -- "Unlock success" --> Feed
    Guard -- "true" --> Feed

    subgraph MainShell ["Main Shell (Bottom Tab Bar + Floating Assistant Bubble)"]
        Feed["Tab 0: /feed (VisualFeedScreen)"]
        Budget["Tab 1: /budget (BudgetListScreen)"]
        Reports["Tab 2: /reports (ReportsScreen)"]
        Settings["Tab 3: /settings (SettingsScreen)"]
    end

    Feed -- "Tap FAB +" --> AddSheet["BottomSheet: Thêm giao dịch mới"]
    AddSheet -- "Chụp sản phẩm" --> ProductSnap["/product-snap (ProductSnapScreen)"]
    AddSheet -- "Quét hóa đơn" --> ReceiptScan["/receipt-scan (ReceiptScanScreen)"]
    AddSheet -- "Nhập thủ công" --> CreateTx["/transaction/new (CreateEditTransactionScreen)"]

    Feed -- "Tap Transaction card/row" --> TxDetail["/feed/transaction/:id (TransactionDetailScreen)"]
    TxDetail -- "Chỉnh sửa" --> CreateTx

    Budget -- "Tap FAB / + icon" --> CreateBudget["/budget/new (CreateEditBudgetScreen)"]
    Budget -- "Tap BudgetCard" --> EditBudget["/budget/edit/:id (CreateEditBudgetScreen)"]
    Budget -- "Tap Groups icon" --> Households["/households (HouseholdBudgetScreen)"]

    Settings -- "Cấu hình trợ lý" --> AssistantSheet["BottomSheet: AssistantSettingsSheet"]
    Settings -- "Mở trợ lý chi tiêu" --> AssistantPopup["Overlay: AssistantPopup"]
    MainShell -- "Tap AssistantBubble" --> AssistantPopup
```

> **Gợi ý cấu trúc React Navigation (TypeScript):**
> - **RootStack** (`NativeStackNavigator`):
>   - `Lock` (conditional initial screen khi `isLocked === true`)
>   - `MainTabs` (`BottomTabNavigator`: `FeedTab`, `BudgetTab`, `ReportsTab`, `SettingsTab`)
>   - `TransactionDetail` (`{ transactionId: string }`)
>   - `CreateEditTransaction` (`{ transactionId?: string; initialAmount?: number; initialCategoryId?: string; initialMerchant?: string; initialSource?: TransactionSource }`)
>   - `ProductSnap`
>   - `ReceiptScan`
>   - `CreateEditBudget` (`{ budgetId?: string }`)
>   - `Households`
>   - `RecurringRules`
>   - `RecurringRuleEdit` (`{ ruleId?: string }`)
> - Chú ý sửa 2 điểm bất nhất của Flutter hiện tại khi sang RN:
>   1. Nút `Thiết lập lại mã PIN` ở `SettingsScreen` hiện push `/lock` nhưng bị redirect về `/feed` khi app đang mở khoá → trong RN nên làm modal/screen `SetupPinScreen` riêng cho luồng đổi/tạo PIN.
>   2. `RecurringTransactionScreen` cần link tới `RecurringRuleEdit` với `ruleId` optional đúng chuẩn.
