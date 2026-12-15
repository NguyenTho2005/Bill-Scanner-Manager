// Các hàm tiện ích xử lý và định dạng ngày giờ hiển thị tiếng Việt
export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 1, 0, 0, 0, 0 - 1);
}

export function toDisplayDate(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

export function toDisplayTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function toDisplayDateTime(date: Date): string {
  return `${toDisplayTime(date)} · ${toDisplayDate(date)}`;
}

// Quy đổi ngày giao dịch thành nhãn tương đối (Hôm nay, Hôm qua hoặc ngày tháng)
export function toRelativeLabel(date: Date, now: Date = new Date()): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today.getTime() - target.getTime()) / 86_400_000);
  if (diffDays === 0) return 'Hôm nay';
  if (diffDays === 1) return 'Hôm qua';
  const dd = String(date.getDate()).padStart(2, '0');
  return `${dd} thg ${date.getMonth() + 1} ${date.getFullYear()}`;
}

export function formatMonthYearVi(date: Date): string {
  return `Tháng ${date.getMonth() + 1} ${date.getFullYear()}`;
}

export function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
