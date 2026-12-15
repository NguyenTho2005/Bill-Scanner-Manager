"""Lightweight opt-in Cloud Vision AI service (OpenAI-compatible).

Reuses the existing ``httpx`` dependency and ``LLM_*`` configuration without
adding heavy local ML dependencies. Never stores or logs OCR text or images.
"""

from __future__ import annotations

import json
import re
from decimal import Decimal, InvalidOperation
from typing import Any, Literal, cast

import httpx

import app.core.errors as errors
from app.modules.ocr.schemas import (
    AnalyzeImageRequest,
    AnalyzeReceiptResponse,
    ClassifyProductResponse,
    ProductLabelSchema,
    ReceiptLineItemSchema,
)

# Danh sách mã danh mục hợp lệ mà mô hình Cloud Vision được phép trả về
ALLOWED_CATEGORY_IDS = frozenset(
    {
        "food_drinks",
        "transport",
        "shopping",
        "entertainment",
        "health",
        "education",
        "bills",
        "work",
        "travel",
        "other",
    }
)

ALLOWED_PAYMENT_METHODS = frozenset({"cash", "card", "transfer", "ewallet", "other"})

RECEIPT_SYSTEM_PROMPT = (
    "You are a Vietnamese receipt extraction assistant. Return ONLY valid JSON (no markdown) "
    "with keys: merchant (string|null), merchant_confidence (0..1), transaction_date (ISO-8601 "
    "string|null), date_confidence (0..1), total (numeric string|null, VND), total_confidence "
    "(0..1), subtotal (numeric string|null), tax (numeric string|null), payment_method "
    "(cash|card|transfer|ewallet|other|null), line_items ([{name, quantity, unit_price, total, "
    "confidence}]), overall_confidence (0..1). Never invent numbers not visible on the receipt."
)

PRODUCT_SYSTEM_PROMPT = (
    "You classify Vietnamese consumer product photos for an expense tracker. Return ONLY valid "
    "JSON (no markdown) with keys: labels ([{label, confidence}]), suggested_category_id "
    "(one of: food_drinks, transport, shopping, entertainment, health, education, bills, work, "
    "travel, other), suggested_category_confidence (0..1), suggested_amount (numeric string "
    "in VND if a price tag is clearly visible else null), confidence (0..1)."
)


# Chuẩn hóa giá trị số từ kết quả AI về chuỗi thập phân 4 chữ số sau dấu phẩy
def _normalize_decimal(val: Any) -> str | None:
    if val is None or val == "":
        return None
    raw = str(val).strip().replace(",", "")
    try:
        dec = Decimal(raw)
    except InvalidOperation:
        return None
    if dec < 0:
        return None
    return f"{dec.quantize(Decimal('0.0001'))}"


# Trích xuất đối tượng JSON hợp lệ từ phản hồi văn bản của mô hình Vision
def _extract_json_object(content: str) -> dict[str, Any]:
    cleaned = content.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        brace_start = cleaned.find("{")
        brace_end = cleaned.rfind("}")
        if brace_start != -1 and brace_end > brace_start:
            cleaned = cleaned[brace_start : brace_end + 1]
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError("Expected JSON object")
    return parsed


class CloudVisionService:
    """Calls an OpenAI-compatible Vision ``/chat/completions`` endpoint."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        timeout: float = 30.0,
        temperature: float = 0.1,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = (base_url or "").rstrip("/")
        self._api_key = api_key or ""
        self._model = model or "gpt-4o-mini"
        self._timeout = timeout
        self._temperature = temperature
        self._transport = transport

    @property
    def is_configured(self) -> bool:
        return bool(self._base_url and self._api_key)

    # Trích xuất dữ liệu hóa đơn: gọi Vision API và chuẩn hóa các trường tổng tiền, món hàng
    async def analyze_receipt(self, request: AnalyzeImageRequest) -> AnalyzeReceiptResponse:
        data = await self._call_vision_json(
            system_prompt=RECEIPT_SYSTEM_PROMPT,
            user_prompt="Trích xuất thông tin hóa đơn tiếng Việt từ ảnh này thành JSON.",
            request=request,
        )

        total_str = _normalize_decimal(data.get("total"))
        total_conf = self._clamp_conf(data.get("total_confidence"))
        overall_conf = self._clamp_conf(data.get("overall_confidence"))
        if overall_conf == 0.0 and total_conf is not None:
            overall_conf = total_conf

        pm_raw = str(data.get("payment_method") or "").lower().strip()
        payment_method = (
            cast(Literal["cash", "card", "transfer", "ewallet", "other"], pm_raw)
            if pm_raw in ALLOWED_PAYMENT_METHODS
            else None
        )

        items: list[ReceiptLineItemSchema] = []
        raw_items = data.get("line_items")
        if isinstance(raw_items, list):
            for item in raw_items:
                if not isinstance(item, dict):
                    continue
                name = str(item.get("name") or "").strip()
                item_total = _normalize_decimal(item.get("total"))
                if not name or not item_total:
                    continue
                qty_raw = item.get("quantity")
                qty = float(qty_raw) if isinstance(qty_raw, int | float) else None
                items.append(
                    ReceiptLineItemSchema(
                        name=name,
                        quantity=qty,
                        unit_price=_normalize_decimal(item.get("unit_price")),
                        total=item_total,
                        confidence=self._clamp_conf(item.get("confidence")) or 0.85,
                    )
                )

        # Ngưỡng tin cậy tối thiểu 0.70; nếu thấp hơn hoặc thiếu tổng tiền sẽ gắn cờ kiểm tra lại
        # Đánh dấu cần người dùng rà soát lại nếu thiếu tổng tiền hoặc độ tin cậy dưới 0.70
        requires_review = total_str is None or (total_conf or 0.0) < 0.70

        return AnalyzeReceiptResponse(
            merchant=str(data["merchant"]).strip() if data.get("merchant") else None,
            merchant_confidence=self._clamp_conf(data.get("merchant_confidence")),
            transaction_date=(
                str(data["transaction_date"]).strip() if data.get("transaction_date") else None
            ),
            date_confidence=self._clamp_conf(data.get("date_confidence")),
            total=total_str,
            total_confidence=total_conf,
            subtotal=_normalize_decimal(data.get("subtotal")),
            tax=_normalize_decimal(data.get("tax")),
            payment_method=payment_method,
            line_items=items,
            overall_confidence=overall_conf if overall_conf is not None else 0.0,
            requires_review=requires_review,
            model=self._model,
        )

    # Phân loại ảnh sản phẩm sang danh mục hệ thống và nhận diện giá bán nếu có
    async def classify_product(self, request: AnalyzeImageRequest) -> ClassifyProductResponse:
        data = await self._call_vision_json(
            system_prompt=PRODUCT_SYSTEM_PROMPT,
            user_prompt="Phân loại sản phẩm trong ảnh và nhận diện giá bán (nếu có) thành JSON.",
            request=request,
        )

        labels: list[ProductLabelSchema] = []
        raw_labels = data.get("labels")
        if isinstance(raw_labels, list):
            for lbl in raw_labels:
                if not isinstance(lbl, dict):
                    continue
                name = str(lbl.get("label") or "").strip()
                if name:
                    labels.append(
                        ProductLabelSchema(
                            label=name,
                            confidence=self._clamp_conf(lbl.get("confidence")) or 0.75,
                        )
                    )

        cat_raw = str(data.get("suggested_category_id") or "").strip()
        cat_id = cat_raw if cat_raw in ALLOWED_CATEGORY_IDS else "other"
        cat_conf = self._clamp_conf(data.get("suggested_category_confidence"))
        conf = self._clamp_conf(data.get("confidence")) or cat_conf or 0.7

        return ClassifyProductResponse(
            labels=labels,
            suggested_category_id=cat_id,
            suggested_category_confidence=cat_conf,
            suggested_amount=_normalize_decimal(data.get("suggested_amount")),
            confidence=conf,
            model=self._model,
        )

    # Gửi ảnh base64 tới endpoint /chat/completions của nhà cung cấp Vision và parse JSON
    async def _call_vision_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        request: AnalyzeImageRequest,
    ) -> dict[str, Any]:
        if not self.is_configured:
            raise errors.AssistantUnavailableError(
                "Cloud Vision AI is not configured on this server (missing LLM_API_KEY)."
            )

        payload = {
            "model": self._model,
            "temperature": self._temperature,
            "messages": [
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": user_prompt},
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": f"data:{request.content_type};base64,{request.image_base64}"
                            },
                        },
                    ],
                },
            ],
        }
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self._api_key}",
        }

        try:
            async with httpx.AsyncClient(
                timeout=self._timeout,
                transport=self._transport,
            ) as client:
                response = await client.post(
                    f"{self._base_url}/chat/completions",
                    json=payload,
                    headers=headers,
                )
        except httpx.TimeoutException as exc:
            raise errors.AssistantUpstreamError(
                "Cloud Vision AI timed out. Try again later."
            ) from exc
        except httpx.HTTPError as exc:
            raise errors.AssistantUpstreamError("Could not reach Cloud Vision provider.") from exc

        if response.status_code >= 400:
            raise errors.AssistantUpstreamError(
                f"Cloud Vision provider rejected request ({response.status_code})."
            )

        try:
            body = response.json()
            content = body["choices"][0]["message"]["content"]
            return _extract_json_object(str(content))
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise errors.AssistantUpstreamError(
                "Cloud Vision provider returned invalid JSON payload."
            ) from exc

    @staticmethod
    def _clamp_conf(val: Any) -> float | None:
        if val is None:
            return None
        try:
            num = float(val)
        except (TypeError, ValueError):
            return None
        return max(0.0, min(1.0, num))
