import type { ReceiptExtractionResult } from '@/features/receipt-scan/domain/entities/receipt';
import type { CategorySuggestion } from './labelToCategoryMapper';
import type { PriceOcrResult } from './priceTextExtractor';

// Cổng giao tiếp trừu tượng cho các dịch vụ phân loại sản phẩm, OCR hóa đơn và đọc giá
export interface ImageLabelResult {
  readonly label: string;
  readonly confidence: number;
}

export interface ProductClassificationResult {
  readonly labels: readonly ImageLabelResult[];
  readonly suggestion: CategorySuggestion | null;
  readonly modelVersion: string;
  readonly latencyMs: number;
}

export interface ProductClassifier {
  classifyImage(imageUri: string): Promise<ProductClassificationResult>;
}

export interface ReceiptOcrService {
  extractReceipt(imageUri: string): Promise<ReceiptExtractionResult>;
}

export interface PriceOcrService {
  readPrices(imageUri: string): Promise<PriceOcrResult>;
}
