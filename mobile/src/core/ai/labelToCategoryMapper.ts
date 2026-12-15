export interface CategorySuggestion {
  readonly categoryId: string;
  readonly confidence: number;
  readonly matchedLabel: string;
}

const FOOD_KEYWORDS = [
  'food', 'drink', 'beverage', 'coffee', 'tea', 'beer', 'wine', 'bread', 'noodle', 'rice',
  'meat', 'fruit', 'vegetable', 'dessert', 'snack', 'dish', 'cuisine', 'pizza', 'hamburger',
  'sandwich', 'restaurant', 'fast food', 'meal', 'breakfast', 'lunch', 'dinner', 'cocktail',
  'juice', 'cup', 'bottle', 'tableware',
];

const TRANSPORT_KEYWORDS = [
  'car', 'automobile', 'vehicle', 'motorcycle', 'scooter', 'bicycle', 'bike', 'bus', 'train',
  'metro', 'taxi', 'fuel', 'gasoline', 'petrol', 'parking', 'tire', 'wheel', 'transport',
];

const SHOPPING_KEYWORDS = [
  'clothing', 'apparel', 'shirt', 't-shirt', 'pants', 'trousers', 'dress', 'skirt', 'jacket',
  'coat', 'shoe', 'footwear', 'sneakers', 'bag', 'handbag', 'backpack', 'wallet', 'watch',
  'jewelry', 'cosmetics', 'perfume', 'electronics', 'gadget', 'laptop', 'computer',
  'mobile phone', 'smartphone', 'headphones', 'camera',
];

const ENTERTAINMENT_KEYWORDS = [
  'toy', 'game', 'board game', 'video game', 'movie', 'cinema', 'ticket', 'musical instrument',
  'guitar', 'piano', 'sports equipment', 'ball', 'comic book',
];

const HEALTH_KEYWORDS = [
  'medicine', 'pharmacy', 'pill', 'tablet', 'capsule', 'medical', 'health', 'vitamin',
  'supplement', 'bandage', 'hospital', 'clinic', 'fitness', 'gym',
];

const EDUCATION_KEYWORDS = [
  'book', 'textbook', 'notebook', 'pen', 'pencil', 'stationery', 'school', 'paper',
  'document', 'library',
];

const TRAVEL_KEYWORDS = [
  'luggage', 'suitcase', 'passport', 'airplane', 'flight', 'airport', 'hotel', 'resort',
  'beach', 'tourism',
];

const WORK_KEYWORDS = ['office', 'desk', 'briefcase', 'business', 'paperwork'];

const BILLS_KEYWORDS = ['utility', 'electricity', 'water meter', 'invoice', 'bill'];

const KEYWORD_GROUPS: readonly { categoryId: string; keywords: readonly string[] }[] = [
  { categoryId: 'food_drinks', keywords: FOOD_KEYWORDS },
  { categoryId: 'transport', keywords: TRANSPORT_KEYWORDS },
  { categoryId: 'shopping', keywords: SHOPPING_KEYWORDS },
  { categoryId: 'entertainment', keywords: ENTERTAINMENT_KEYWORDS },
  { categoryId: 'health', keywords: HEALTH_KEYWORDS },
  { categoryId: 'education', keywords: EDUCATION_KEYWORDS },
  { categoryId: 'travel', keywords: TRAVEL_KEYWORDS },
  { categoryId: 'work', keywords: WORK_KEYWORDS },
  { categoryId: 'bills', keywords: BILLS_KEYWORDS },
];

// Ánh xạ nhãn phân loại ảnh tiếng Anh sang mã danh mục chi tiêu hệ thống
// Chỉ gợi ý danh mục khi nhãn AI đạt độ tin cậy tối thiểu minConfidence (mặc định 0.65)
export function mapLabelsToCategory(
  labelConfidences: Record<string, number>,
  minConfidence = 0.65,
): CategorySuggestion | null {
  for (const [rawLabel, conf] of Object.entries(labelConfidences)) {
    if (conf < minConfidence) continue;
    const label = rawLabel.toLowerCase().trim();
    for (const group of KEYWORD_GROUPS) {
      if (group.keywords.some((kw) => label.includes(kw))) {
        return {
          categoryId: group.categoryId,
          confidence: conf,
          matchedLabel: rawLabel,
        };
      }
    }
  }
  return null;
}
