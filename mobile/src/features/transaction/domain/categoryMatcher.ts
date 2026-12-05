import { normalizeVietnamese } from '@/core/utils/vietnameseText';

const CATEGORY_KEYWORDS: readonly { readonly id: string; readonly keywords: readonly string[] }[] = [
  {
    id: 'food_drinks',
    keywords: [
      'highlands', 'phuc long', 'coffee house', 'starbucks', 'katinat', 'phe la', 'mixue',
      'ca phe', 'cafe', 'coffee', 'tra sua', 'tra chanh', 'tra da', 'pho', 'bun bo', 'bun cha',
      'bun rieu', 'com tam', 'com van phong', 'com binh dan', 'banh mi', 'xoi', 'chao',
      'lau', 'nuong', 'quan an', 'nha hang', 'do an', 'an sang', 'an trua', 'an toi',
      'an vat', 'nuoc mia', 'sinh to', 'pizza', 'kfc', 'lotteria', 'jollibee', 'bia', 'nhau',
    ],
  },
  {
    id: 'transport',
    keywords: [
      'petrolimex', 'pvoil', 'comecco', 'do xang', 'xang dau', 'xang', 'grab', 'xanh sm',
      'be ', 'gojek', 'taxi', 'mai linh', 'vinasun', 'xe buyt', 'metro', 'gui xe', 'giu xe',
      've xe', 'cau duong', 'vnpay-etc', 'epass', 'vetc', 'sua xe', 'rua xe', 'thay nhot',
    ],
  },
  {
    id: 'shopping',
    keywords: [
      'winmart', 'vinmart', 'circle k', 'gs25', 'familymart', '7-eleven', 'ministop',
      'coopmart', 'co.opmart', 'bach hoa xanh', 'lotte mart', 'aeon', 'go!', 'big c',
      'emart', 'sieu thi', 'tap hoa', 'minimart', 'shopee', 'lazada', 'tiki', 'tiktok shop',
      'quan ao', 'giay dep', 'giay', 'mua giay', 'mua ao', 'mua do', 'tui xach',
      'my pham', 'uniqlo', 'zara', 'mua sam', 'do gia dung',
    ],
  },
  {
    id: 'bills',
    keywords: [
      'evn', 'dien luc', 'tien dien', 'tien nuoc', 'cap nuoc', 'sawaco', 'hawaco',
      'internet', 'wifi', 'fpt telecom', 'vnpt', 'viettel', 'mobifone', 'vinaphone',
      'tien nha', 'thue nha', 'phi quan ly', 'chung cu', 'rac thai', 'hoa don', 'dien thoai',
    ],
  },
  {
    id: 'health',
    keywords: [
      'pharmacity', 'long chau', 'an khang', 'nha thuoc', 'tiem thuoc', 'benh vien',
      'phong kham', 'nha khoa', 'y te', 'bac si', 'kham benh', 'xet nghiem', 'thuoc',
    ],
  },
  {
    id: 'education',
    keywords: [
      'fahasa', 'phuong nam', 'nha sach', 'hoc phi', 'khoa hoc', 'ielts', 'toeic',
      'tieng anh', 'truong hoc', 'sach vo', 'giao trinh', 'udemy', 'coursera',
    ],
  },
  {
    id: 'entertainment',
    keywords: [
      'cgv', 'lotte cinema', 'galaxy cinema', 'bhd star', 'beta cinema', 'rap phim',
      'xem phim', 've phim', 'karaoke', 'netflix', 'spotify', 'youtube', 'game',
      'bida', 'bowling', 'gym', 'yoga', 'ca nhac', 'concert',
    ],
  },
  {
    id: 'travel',
    keywords: [
      'vietnam airlines', 'vietjet', 'bamboo airways', 've may bay', 'booking', 'agoda',
      'traveloka', 'khach san', 'homestay', 'resort', 'du lich', 've tau', 'nha xe',
    ],
  },
  {
    id: 'work',
    keywords: [
      'van phong pham', 'in an', 'photocopy', 'cong viec', 'thiet bi', 'laptop',
      'ban phim', 'chuot may tinh', 'hosting', 'domain', 'coworking',
    ],
  },
];

/**
 * Matches free Vietnamese merchant/note text against the 10 seeded system category IDs.
 */
export function suggestCategoryFromText(text: string, fallback = 'other'): string {
  const norm = ` ${normalizeVietnamese(text)} `;
  if (norm.trim().length === 0) return fallback;

  for (const entry of CATEGORY_KEYWORDS) {
    for (const kw of entry.keywords) {
      if (norm.includes(kw)) {
        return entry.id;
      }
    }
  }
  return fallback;
}
