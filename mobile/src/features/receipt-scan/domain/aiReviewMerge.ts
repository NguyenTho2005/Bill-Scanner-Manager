import { toIntegerVnd } from '@/core/utils/money';
import type { PaymentMethod } from '@/features/transaction/domain/entities/types';
import type { ReceiptExtractionResult } from './entities/receipt';

export interface ProductSnapMergeInput {
  readonly currentCategoryId: string;
  readonly currentAmount: number;
  readonly categoryEdited: boolean;
  readonly amountEdited: boolean;
  readonly suggestedCategoryId: string | null | undefined;
  readonly suggestedAmount: number | null | undefined;
}

// Hợp nhất gợi ý từ AI cho Product Snap, bảo toàn trường do người dùng đã sửa tay
export function mergeProductSnapAi(input: ProductSnapMergeInput): {
  readonly categoryId: string;
  readonly amount: number;
  readonly amountAutoFilled: boolean;
} {
  const categoryId =
    !input.categoryEdited && input.suggestedCategoryId
      ? input.suggestedCategoryId
      : input.currentCategoryId;

  const canFillAmount =
    !input.amountEdited && input.suggestedAmount !== null && input.suggestedAmount !== undefined;

  return {
    categoryId,
    amount: canFillAmount ? input.suggestedAmount : input.currentAmount,
    amountAutoFilled: canFillAmount,
  };
}

export interface ReceiptScanMergeInput {
  readonly currentAmount: number;
  readonly currentMerchant: string;
  readonly currentOccurredAt: Date;
  readonly currentPaymentMethod: PaymentMethod;
  readonly amountEdited: boolean;
  readonly merchantEdited: boolean;
  readonly paymentMethodEdited: boolean;
  readonly extraction: ReceiptExtractionResult;
}

// Hợp nhất kết quả OCR hóa đơn vào form kiểm tra, không ghi đè dữ liệu người dùng đã sửa
export function mergeReceiptScanAi(input: ReceiptScanMergeInput): {
  readonly amount: number;
  readonly merchant: string;
  readonly occurredAt: Date;
  readonly paymentMethod: PaymentMethod;
} {
  const ext = input.extraction;
  return {
    amount: !input.amountEdited && ext.total ? toIntegerVnd(ext.total) : input.currentAmount,
    merchant: !input.merchantEdited && ext.merchant ? ext.merchant : input.currentMerchant,
    occurredAt: ext.transactionDate,
    paymentMethod:
      !input.paymentMethodEdited && ext.paymentMethod
        ? ext.paymentMethod
        : input.currentPaymentMethod,
  };
}
