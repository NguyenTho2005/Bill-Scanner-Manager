"""Integration tests for opt-in Cloud Vision OCR endpoints."""

from __future__ import annotations

import base64
import json

import httpx
from httpx import AsyncClient

from app.main import app
from app.modules.ocr.router import get_cloud_vision_service
from app.modules.ocr.service import CloudVisionService

SAMPLE_JPEG_B64 = base64.b64encode(
    b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x01\x00H\x00H\x00\x00\xff\xd9"
).decode("ascii")


def _vision_mock_transport(json_payload: dict, status_code: int = 200):
    def handler(request: httpx.Request) -> httpx.Response:
        body = {
            "choices": [{"message": {"role": "assistant", "content": json.dumps(json_payload)}}]
        }
        return httpx.Response(status_code, json=body, request=request)

    return httpx.MockTransport(handler)


async def test_ocr_requires_auth(async_client: AsyncClient):
    res = await async_client.post(
        "/v1/ocr/analyze-receipt",
        json={"image_base64": SAMPLE_JPEG_B64, "content_type": "image/jpeg"},
    )
    assert res.status_code in (401, 403)


async def test_ocr_returns_503_when_unconfigured(async_client: AsyncClient, user_a_headers):
    unconfigured = CloudVisionService(base_url="", api_key="", model="gpt-4o-mini")
    app.dependency_overrides[get_cloud_vision_service] = lambda: unconfigured
    try:
        res = await async_client.post(
            "/v1/ocr/analyze-receipt",
            json={"image_base64": SAMPLE_JPEG_B64, "content_type": "image/jpeg"},
            headers=user_a_headers,
        )
    finally:
        app.dependency_overrides.pop(get_cloud_vision_service, None)

    assert res.status_code == 503
    assert res.json()["error"]["code"] == "ai_unavailable"


async def test_ocr_rejects_invalid_image_magic_bytes(async_client: AsyncClient, user_a_headers):
    bad_b64 = base64.b64encode(b"not-a-valid-image-payload-12345").decode("ascii")
    res = await async_client.post(
        "/v1/ocr/classify-product",
        json={"image_base64": bad_b64, "content_type": "image/jpeg"},
        headers=user_a_headers,
    )
    assert res.status_code == 422


async def test_analyze_receipt_parses_structured_json_without_raw_text(
    async_client: AsyncClient, user_a_headers
):
    service = CloudVisionService(
        base_url="https://vision.test/v1",
        api_key="test-key",
        model="gpt-4o-mini",
        transport=_vision_mock_transport(
            {
                "merchant": "Highlands Coffee",
                "merchant_confidence": 0.96,
                "transaction_date": "2026-12-02T09:30:00Z",
                "date_confidence": 0.9,
                "total": "89000",
                "total_confidence": 0.95,
                "subtotal": "89000",
                "tax": None,
                "payment_method": "ewallet",
                "line_items": [
                    {
                        "name": "Phin Sua Da",
                        "quantity": 1,
                        "unit_price": "49000",
                        "total": "49000",
                        "confidence": 0.92,
                    },
                    {
                        "name": "Banh Mi Que",
                        "quantity": 1,
                        "unit_price": "40000",
                        "total": "40000",
                        "confidence": 0.9,
                    },
                ],
                "overall_confidence": 0.95,
            }
        ),
    )
    app.dependency_overrides[get_cloud_vision_service] = lambda: service
    try:
        res = await async_client.post(
            "/v1/ocr/analyze-receipt",
            json={"image_base64": SAMPLE_JPEG_B64, "content_type": "image/jpeg"},
            headers=user_a_headers,
        )
    finally:
        app.dependency_overrides.pop(get_cloud_vision_service, None)

    assert res.status_code == 200, res.text
    data = res.json()
    assert data["merchant"] == "Highlands Coffee"
    assert data["total"] == "89000.0000"
    assert data["requires_review"] is False
    assert data["payment_method"] == "ewallet"
    assert len(data["line_items"]) == 2
    assert "raw_text" not in data


async def test_classify_product_returns_category_and_price(
    async_client: AsyncClient, user_a_headers
):
    service = CloudVisionService(
        base_url="https://vision.test/v1",
        api_key="test-key",
        model="gpt-4o-mini",
        transport=_vision_mock_transport(
            {
                "labels": [{"label": "Coffee", "confidence": 0.94}],
                "suggested_category_id": "food_drinks",
                "suggested_category_confidence": 0.91,
                "suggested_amount": "45000",
                "confidence": 0.91,
            }
        ),
    )
    app.dependency_overrides[get_cloud_vision_service] = lambda: service
    try:
        res = await async_client.post(
            "/v1/ocr/classify-product",
            json={"image_base64": SAMPLE_JPEG_B64, "content_type": "image/jpeg"},
            headers=user_a_headers,
        )
    finally:
        app.dependency_overrides.pop(get_cloud_vision_service, None)

    assert res.status_code == 200, res.text
    data = res.json()
    assert data["suggested_category_id"] == "food_drinks"
    assert data["suggested_amount"] == "45000.0000"
    assert data["labels"][0]["label"] == "Coffee"
