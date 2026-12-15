from __future__ import annotations

import base64
import binascii
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.core.errors import MediaValidationError

# Giới hạn ảnh gửi phân tích OCR tối đa 5 MB sau khi giải mã base64
MAX_OCR_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB compressed image cap


# Kiểm tra dữ liệu ảnh base64 đầu vào: giới hạn 5 MB và đối chiếu magic bytes JPEG/PNG/WebP
class AnalyzeImageRequest(BaseModel):
    image_base64: str = Field(min_length=16)
    content_type: Literal["image/jpeg", "image/png", "image/webp"] = "image/jpeg"

    @field_validator("image_base64")
    @classmethod
    def validate_image_base64(cls, value: str) -> str:
        raw = value.strip()
        if raw.startswith("data:") and "," in raw:
            raw = raw.split(",", 1)[1].strip()
        try:
            decoded = base64.b64decode(raw, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise MediaValidationError("Invalid base64 image payload") from exc

        if len(decoded) == 0 or len(decoded) > MAX_OCR_IMAGE_BYTES:
            raise MediaValidationError("Image size must be between 1 byte and 5 MB")

        is_jpeg = decoded.startswith(b"\xff\xd8\xff")
        is_png = decoded.startswith(b"\x89PNG\r\n\x1a\n")
        is_webp = len(decoded) >= 12 and decoded[:4] == b"RIFF" and decoded[8:12] == b"WEBP"
        if not (is_jpeg or is_png or is_webp):
            raise MediaValidationError("Unsupported image magic bytes")
        return raw


class ReceiptLineItemSchema(BaseModel):
    name: str
    quantity: float | None = None
    unit_price: str | None = None
    total: str
    confidence: float = 0.85


class AnalyzeReceiptResponse(BaseModel):
    merchant: str | None = None
    merchant_confidence: float | None = None
    transaction_date: str | None = None
    date_confidence: float | None = None
    total: str | None = None
    total_confidence: float | None = None
    subtotal: str | None = None
    tax: str | None = None
    payment_method: Literal["cash", "card", "transfer", "ewallet", "other"] | None = None
    line_items: list[ReceiptLineItemSchema] = Field(default_factory=list)
    overall_confidence: float = 0.0
    requires_review: bool = True
    model: str


class ProductLabelSchema(BaseModel):
    label: str
    confidence: float


class ClassifyProductResponse(BaseModel):
    labels: list[ProductLabelSchema] = Field(default_factory=list)
    suggested_category_id: str | None = None
    suggested_category_confidence: float | None = None
    suggested_amount: str | None = None
    confidence: float = 0.0
    model: str
