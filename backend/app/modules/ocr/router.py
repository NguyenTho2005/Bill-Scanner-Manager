from fastapi import APIRouter, Depends, Request

from app.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.core.rate_limit import ASSISTANT_LIMIT, limiter
from app.db.models.user import User
from app.dependencies import get_current_user
from app.modules.ocr.schemas import (
    AnalyzeImageRequest,
    AnalyzeReceiptResponse,
    ClassifyProductResponse,
)
from app.modules.ocr.service import CloudVisionService

router = APIRouter(prefix="/ocr", tags=["ocr"])


def get_cloud_vision_service() -> CloudVisionService:
    settings = get_settings()
    return CloudVisionService(
        base_url=settings.LLM_BASE_URL,
        api_key=settings.LLM_API_KEY,
        model=settings.LLM_MODEL,
        timeout=settings.LLM_TIMEOUT_SECONDS,
    )


def _not_implemented() -> AppError:
    return AppError(
        error_code=ErrorCode.NOT_IMPLEMENTED,
        message="Async batch OCR jobs are planned for P2. Use /v1/ocr/analyze-receipt for opt-in Cloud Vision.",
        status_code=501,
        retryable=False,
    )


# Nhận dạng OCR hóa đơn: phân tích ảnh hóa đơn bằng Cloud Vision khi người dùng bật opt-in
@router.post("/analyze-receipt", response_model=AnalyzeReceiptResponse)
@limiter.limit(ASSISTANT_LIMIT)
async def analyze_receipt(
    request: Request,
    payload: AnalyzeImageRequest,
    current_user: User = Depends(get_current_user),
    service: CloudVisionService = Depends(get_cloud_vision_service),
) -> AnalyzeReceiptResponse:
    """Opt-in Cloud Vision receipt extraction (stateless, never persists raw_text)."""
    return await service.analyze_receipt(payload)


# Phân loại sản phẩm và gợi ý giá bán từ ảnh chụp món đồ qua Cloud Vision
@router.post("/classify-product", response_model=ClassifyProductResponse)
@limiter.limit(ASSISTANT_LIMIT)
async def classify_product(
    request: Request,
    payload: AnalyzeImageRequest,
    current_user: User = Depends(get_current_user),
    service: CloudVisionService = Depends(get_cloud_vision_service),
) -> ClassifyProductResponse:
    """Opt-in Cloud Vision product categorization & optional price-tag extraction."""
    return await service.classify_product(payload)


# Các endpoint placeholder cho tác vụ OCR bất đồng bộ dự kiến ở giai đoạn P2
@router.post("/jobs")
async def create_ocr_job() -> None:
    raise _not_implemented()


@router.get("/jobs/{job_id}")
async def get_ocr_job_status(job_id: str) -> None:
    raise _not_implemented()


@router.delete("/jobs/{job_id}")
async def cancel_ocr_job(job_id: str) -> None:
    raise _not_implemented()
