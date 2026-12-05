import { AppFailure } from '@/core/errors/AppFailure';
import {
  CloudPriceOcrService,
  CloudProductClassifier,
  CloudReceiptOcrService,
  CloudVisionClient,
  type CloudVisionConfigProvider,
} from '../cloudVisionAdapter';

function makeProvider(overrides?: Partial<CloudVisionConfigProvider>): CloudVisionConfigProvider {
  return {
    isCloudOcrEnabled: async () => false,
    isSignedIn: async () => false,
    authenticatedFetch: async () => new Response('{}', { status: 500 }),
    getByoLlmConfig: async () => ({
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
    }),
    ...overrides,
  };
}

describe('CloudVisionAdapter opt-in & backend/BYO routing', () => {
  test('never sends any network request when capability.cloud_ocr_enabled = false', async () => {
    let networkCalls = 0;
    const provider = makeProvider({
      isCloudOcrEnabled: async () => false,
      isSignedIn: async () => true,
      authenticatedFetch: async () => {
        networkCalls++;
        return new Response('{}', { status: 200 });
      },
    });
    const fakeFetch = (async () => {
      networkCalls++;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const client = new CloudVisionClient(provider, fakeFetch, async () => 'AQID');
    const receiptOcr = new CloudReceiptOcrService(client);
    const productCls = new CloudProductClassifier(client);

    await expect(receiptOcr.extractReceipt('file:///receipt.jpg')).rejects.toThrow(AppFailure);
    await expect(productCls.classifyImage('file:///product.jpg')).rejects.toThrow(AppFailure);
    expect(networkCalls).toBe(0);
  });

  test('calls backend /v1/ocr/analyze-receipt & /v1/ocr/classify-product when opted in and signed in', async () => {
    const calledPaths: string[] = [];
    const provider = makeProvider({
      isCloudOcrEnabled: async () => true,
      isSignedIn: async () => true,
      authenticatedFetch: async (path) => {
        calledPaths.push(path);
        if (path === '/v1/ocr/analyze-receipt') {
          return new Response(
            JSON.stringify({
              merchant: 'Highlands Coffee',
              merchant_confidence: 0.95,
              transaction_date: '2026-12-02T10:00:00Z',
              date_confidence: 0.9,
              total: '89000.0000',
              total_confidence: 0.94,
              payment_method: 'ewallet',
              line_items: [{ name: 'Phin Sua Da', quantity: 1, total: '49000.0000', confidence: 0.9 }],
              overall_confidence: 0.94,
              requires_review: false,
              model: 'gpt-4o-mini',
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            labels: [{ label: 'Coffee', confidence: 0.92 }],
            suggested_category_id: 'food_drinks',
            suggested_category_confidence: 0.92,
            suggested_amount: '45000.0000',
            confidence: 0.92,
            model: 'gpt-4o-mini',
          }),
          { status: 200 },
        );
      },
    });

    const client = new CloudVisionClient(provider, fetch, async () => 'FAKE_BASE64');
    const receiptOcr = new CloudReceiptOcrService(client);
    const productCls = new CloudProductClassifier(client);
    const priceOcr = new CloudPriceOcrService(client);

    const ext = await receiptOcr.extractReceipt('file:///r.jpg');
    expect(ext.merchant).toBe('Highlands Coffee');
    expect(ext.total).toBe('89000.0000');
    expect(ext.requiresReview).toBe(false);
    expect(ext.lineItems).toHaveLength(1);

    const cls = await productCls.classifyImage('file:///p.jpg');
    expect(cls.suggestion?.categoryId).toBe('food_drinks');
    const price = await priceOcr.readPrices('file:///p.jpg');
    expect(price.confidentValue?.value).toBe(45000);
    // Product + price share the single classify-product call for the same URI
    expect(calledPaths).toEqual(['/v1/ocr/analyze-receipt', '/v1/ocr/classify-product']);
  });

  test('falls back to BYO Gemini key when signed out and cloudOcrEnabled = true', async () => {
    let seenUrl = '';
    const provider = makeProvider({
      isCloudOcrEnabled: async () => true,
      isSignedIn: async () => false,
      getByoLlmConfig: async () => ({
        provider: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        model: 'gemini-2.5-flash',
        apiKey: 'AIzaTestKey',
      }),
    });
    const fakeFetch = (async (url: string) => {
      seenUrl = url;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      labels: [{ label: 'Milk Tea', confidence: 0.91 }],
                      suggested_category_id: 'food_drinks',
                      suggested_category_confidence: 0.9,
                      suggested_amount: '55000',
                      confidence: 0.9,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const client = new CloudVisionClient(provider, fakeFetch, async () => 'FAKE_BASE64');
    const cls = await new CloudProductClassifier(client).classifyImage('file:///tea.jpg');
    expect(seenUrl).toContain('gemini-2.5-flash:generateContent');
    expect(cls.suggestion?.categoryId).toBe('food_drinks');
  });
});
