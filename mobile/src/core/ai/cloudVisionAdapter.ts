import * as FileSystem from 'expo-file-system/legacy';
import { AppFailure } from '@/core/errors/AppFailure';
import { normalizeCanonicalDecimal } from '@/core/utils/money';
import type {
  ParsedLineItem,
  ReceiptExtractionResult,
} from '@/features/receipt-scan/domain/entities/receipt';
import type { PaymentMethod } from '@/features/transaction/domain/entities/types';
import type { PriceOcrResult } from './priceTextExtractor';
import type {
  ImageLabelResult,
  PriceOcrService,
  ProductClassificationResult,
  ProductClassifier,
  ReceiptOcrService,
} from './ports';

// Giới hạn kích thước base64 tương ứng 5 MB ảnh sau khi nén
const MAX_BASE64_LENGTH = Math.ceil((5 * 1024 * 1024 * 4) / 3);

export interface ByoLlmConfig {
  readonly provider: 'openai' | 'gemini';
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey?: string;
}

export interface CloudVisionConfigProvider {
  isCloudOcrEnabled(): Promise<boolean>;
  isSignedIn(): Promise<boolean>;
  authenticatedFetch(path: string, init?: RequestInit): Promise<Response>;
  getByoLlmConfig(): Promise<ByoLlmConfig>;
}

export type ImageBase64Reader = (uri: string) => Promise<string>;

async function defaultImageBase64Reader(uri: string): Promise<string> {
  if (!uri) {
    throw new AppFailure('VALIDATION_ERROR', 'Đường dẫn ảnh không hợp lệ');
  }
  const b64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  if (!b64) {
    throw new AppFailure('STORAGE_ERROR', 'Không đọc được tệp ảnh cục bộ');
  }
  return b64;
}

interface BackendReceiptPayload {
  merchant?: string | null;
  merchant_confidence?: number | null;
  transaction_date?: string | null;
  date_confidence?: number | null;
  total?: string | null;
  total_confidence?: number | null;
  subtotal?: string | null;
  tax?: string | null;
  payment_method?: PaymentMethod | null;
  line_items?: {
    name: string;
    quantity?: number | null;
    unit_price?: string | null;
    total: string;
    confidence?: number;
  }[];
  overall_confidence?: number;
  requires_review?: boolean;
  model?: string;
}

interface BackendProductPayload {
  labels?: { label: string; confidence: number }[];
  suggested_category_id?: string | null;
  suggested_category_confidence?: number | null;
  suggested_amount?: string | null;
  confidence?: number;
  model?: string;
}

// Trích xuất đối tượng JSON từ phản hồi văn bản của LLM/Vision
function extractJsonObject(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  const fence = /```(?:json)?\s*(\{[\s\S]*\})\s*```/.exec(trimmed);
  let jsonStr = fence?.[1] ?? trimmed;
  if (!fence) {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      jsonStr = trimmed.slice(start, end + 1);
    }
  }
  const parsed = JSON.parse(jsonStr);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JSON object');
  }
  return parsed as Record<string, unknown>;
}

// Chuẩn hóa kết quả nhận dạng OCR hóa đơn từ API về thực thể ReceiptExtractionResult
function mapReceiptPayload(data: BackendReceiptPayload): ReceiptExtractionResult {
  const total = data.total ? normalizeCanonicalDecimal(data.total) : null;
  const totalConfidence = data.total_confidence ?? (total ? 0.85 : null);
  const overallConfidence = data.overall_confidence ?? totalConfidence ?? 0.3;
  const parsedDate = data.transaction_date ? new Date(data.transaction_date) : new Date();
  const transactionDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const lineItems: ParsedLineItem[] = (data.line_items ?? []).map((li) => ({
    name: li.name,
    quantity: li.quantity ?? null,
    unitPrice: li.unit_price ? normalizeCanonicalDecimal(li.unit_price) : null,
    total: normalizeCanonicalDecimal(li.total),
    confidence: li.confidence ?? 0.85,
  }));

  return {
    rawText: '', // Cloud Vision never persists raw OCR text
    merchant: data.merchant ?? null,
    merchantConfidence: data.merchant_confidence ?? null,
    transactionDate,
    dateConfidence: data.date_confidence ?? 0.8,
    total,
    totalConfidence,
    subtotal: data.subtotal ? normalizeCanonicalDecimal(data.subtotal) : null,
    tax: data.tax ? normalizeCanonicalDecimal(data.tax) : null,
    paymentMethod: data.payment_method ?? null,
    lineItems,
    overallConfidence,
    // Nếu tổng tiền bị thiếu hoặc độ tin cậy < 0.7 thì gắn cờ yêu cầu người dùng kiểm tra lại
    requiresReview: data.requires_review ?? (total === null || (totalConfidence ?? 0) < 0.7),
  };
}

// Client Cloud Vision AI: chỉ chạy khi người dùng bật opt-in, hỗ trợ backend hoặc BYO key
export class CloudVisionClient {
  private readonly productCache = new Map<string, {
    classification: ProductClassificationResult;
    suggestedAmount: string | null;
  }>();

  constructor(
    private readonly config: CloudVisionConfigProvider,
    private readonly httpFetch: typeof fetch = fetch,
    private readonly readBase64: ImageBase64Reader = defaultImageBase64Reader,
  ) {}

  // Kiểm tra quyền bật Cloud OCR, đọc ảnh base64 và giới hạn dung lượng tối đa 5 MB
  async assertEnabledAndReadImage(imageUri: string): Promise<string> {
    const enabled = await this.config.isCloudOcrEnabled();
    if (!enabled) {
      throw new AppFailure(
        'AI_INFERENCE_ERROR',
        'Nhận diện ảnh bằng Cloud AI đang tắt. Hãy bật trong Cài đặt hoặc dùng Quét VietQR / Nhập đa giao dịch.',
        { retryable: false },
      );
    }
    const b64 = await this.readBase64(imageUri);
    if (b64.length > MAX_BASE64_LENGTH) {
      throw new AppFailure('VALIDATION_ERROR', 'Ảnh nén vượt quá giới hạn 5 MB');
    }
    return b64;
  }

  // Nhận dạng OCR hóa đơn: ưu tiên gọi backend khi đã đăng nhập, ngược lại dùng BYO key
  async analyzeReceipt(imageUri: string): Promise<ReceiptExtractionResult> {
    const b64 = await this.assertEnabledAndReadImage(imageUri);
    const signedIn = await this.config.isSignedIn();

    if (signedIn) {
      const data = await this.callBackend<BackendReceiptPayload>('/v1/ocr/analyze-receipt', b64);
      return mapReceiptPayload(data);
    }

    const byo = await this.config.getByoLlmConfig();
    const prompt =
      'Trích xuất hóa đơn tiếng Việt thành JSON (không markdown) với keys: merchant, merchant_confidence, transaction_date (ISO-8601), date_confidence, total (chuỗi số VND), total_confidence, subtotal, tax, payment_method (cash|card|transfer|ewallet|other|null), line_items ([{name, quantity, unit_price, total, confidence}]), overall_confidence.';
    const raw = await this.callByoVision(byo, prompt, b64);
    return mapReceiptPayload(raw as unknown as BackendReceiptPayload);
  }

  // Phân loại sản phẩm và gợi ý giá bán từ ảnh chụp (có cache LRU tối đa 5 ảnh)
  async classifyProduct(imageUri: string): Promise<{
    classification: ProductClassificationResult;
    suggestedAmount: string | null;
  }> {
    const cached = this.productCache.get(imageUri);
    if (cached) return cached;

    const start = Date.now();
    const b64 = await this.assertEnabledAndReadImage(imageUri);
    const signedIn = await this.config.isSignedIn();

    let payload: BackendProductPayload;
    if (signedIn) {
      payload = await this.callBackend<BackendProductPayload>('/v1/ocr/classify-product', b64);
    } else {
      const byo = await this.config.getByoLlmConfig();
      const prompt =
        'Phân loại sản phẩm trong ảnh sang JSON (không markdown) với keys: labels ([{label, confidence}]), suggested_category_id (một trong: food_drinks, transport, shopping, entertainment, health, education, bills, work, travel, other), suggested_category_confidence (0..1), suggested_amount (chuỗi số VND nếu thấy tem giá hoặc null), confidence (0..1).';
      payload = (await this.callByoVision(byo, prompt, b64)) as unknown as BackendProductPayload;
    }

    const labels: ImageLabelResult[] = (payload.labels ?? []).map((l) => ({
      label: l.label,
      confidence: l.confidence,
    }));
    const catId = payload.suggested_category_id ?? null;
    const catConf = payload.suggested_category_confidence ?? payload.confidence ?? 0.8;

    const result = {
      classification: {
        labels,
        suggestion: catId
          ? {
              categoryId: catId,
              confidence: catConf,
              matchedLabel: labels[0]?.label ?? catId,
            }
          : null,
        modelVersion: payload.model ?? 'cloud-vision-v1',
        latencyMs: Date.now() - start,
      },
      suggestedAmount: payload.suggested_amount
        ? normalizeCanonicalDecimal(payload.suggested_amount)
        : null,
    };

    // Giới hạn cache phân loại sản phẩm tối đa 5 ảnh gần nhất (FIFO) để tiết kiệm RAM
    if (this.productCache.size >= 5) {
      const firstKey = this.productCache.keys().next().value;
      if (firstKey) this.productCache.delete(firstKey);
    }
    this.productCache.set(imageUri, result);
    return result;
  }

  private async callBackend<T>(path: string, imageBase64: string): Promise<T> {
    let res: Response;
    try {
      res = await this.config.authenticatedFetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: imageBase64,
          content_type: 'image/jpeg',
        }),
      });
    } catch (err) {
      if (err instanceof AppFailure) throw err;
      throw new AppFailure('NETWORK_ERROR', 'Không kết nối được máy chủ Cloud Vision AI', {
        retryable: true,
        cause: err,
      });
    }

    if (!res.ok) {
      throw new AppFailure(
        'AI_INFERENCE_ERROR',
        res.status === 503
          ? 'Máy chủ chưa cấu hình Cloud Vision API key. Hãy nhập BYO key trong Trợ lý AI hoặc dùng Quét VietQR.'
          : `Cloud Vision AI trả lỗi (${res.status})`,
        { retryable: res.status >= 500 && res.status !== 503 },
      );
    }

    return (await res.json()) as T;
  }

  // Gọi trực tiếp API Vision (Gemini hoặc OpenAI-compatible) bằng khóa cá nhân của người dùng
  private async callByoVision(
    byo: ByoLlmConfig,
    prompt: string,
    imageBase64: string,
  ): Promise<Record<string, unknown>> {
    if (!byo.apiKey?.trim()) {
      throw new AppFailure(
        'AUTH_ERROR',
        'Hãy đăng nhập tài khoản đám mây hoặc nhập API key trong Trợ lý AI để dùng Cloud Vision.',
      );
    }

    try {
      let res: Response;
      if (byo.provider === 'gemini') {
        const endpoint = `${byo.baseUrl.replace(/\/+$/, '')}/models/${byo.model}:generateContent`;
        res = await this.httpFetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': byo.apiKey.trim(),
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: 'image/jpeg', data: imageBase64 } },
                ],
              },
            ],
          }),
        });
        if (!res.ok) {
          throw new AppFailure('AI_INFERENCE_ERROR', `Gemini Vision HTTP ${res.status}`, {
            retryable: res.status >= 500,
          });
        }
        const data = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        return extractJsonObject(text);
      }

      const endpoint = `${byo.baseUrl.replace(/\/+$/, '')}/chat/completions`;
      res = await this.httpFetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${byo.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: byo.model,
          temperature: 0.1,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                {
                  type: 'image_url',
                  image_url: { url: `data:image/jpeg;base64,${imageBase64}` },
                },
              ],
            },
          ],
        }),
      });
      if (!res.ok) {
        throw new AppFailure('AI_INFERENCE_ERROR', `Cloud Vision HTTP ${res.status}`, {
          retryable: res.status >= 500,
        });
      }
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const text = data.choices?.[0]?.message?.content ?? '';
      return extractJsonObject(text);
    } catch (err) {
      if (err instanceof AppFailure) throw err;
      throw new AppFailure('NETWORK_ERROR', 'Không thể kết nối nhà cung cấp Cloud Vision AI', {
        retryable: true,
        cause: err,
      });
    }
  }
}

export class CloudProductClassifier implements ProductClassifier {
  constructor(private readonly client: CloudVisionClient) {}

  async classifyImage(imageUri: string): Promise<ProductClassificationResult> {
    const res = await this.client.classifyProduct(imageUri);
    return res.classification;
  }
}

export class CloudReceiptOcrService implements ReceiptOcrService {
  constructor(private readonly client: CloudVisionClient) {}

  async extractReceipt(imageUri: string): Promise<ReceiptExtractionResult> {
    return this.client.analyzeReceipt(imageUri);
  }
}

export class CloudPriceOcrService implements PriceOcrService {
  constructor(private readonly client: CloudVisionClient) {}

  async readPrices(imageUri: string): Promise<PriceOcrResult> {
    const start = Date.now();
    const res = await this.client.classifyProduct(imageUri);
    if (!res.suggestedAmount) {
      return {
        rawText: '',
        candidates: [],
        latencyMs: Date.now() - start,
        confidentValue: null,
      };
    }
    const value = Math.round(Number.parseFloat(res.suggestedAmount));
    const candidate = {
      value,
      decimalValue: res.suggestedAmount,
      confidence: 0.85,
    };
    return {
      rawText: '',
      candidates: [candidate],
      latencyMs: Date.now() - start,
      confidentValue: value > 0 ? candidate : null,
    };
  }
}
