import asyncio
import json
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Literal, cast

import structlog
from fastapi import BackgroundTasks
from sqlalchemy import Engine, delete, select, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.core.errors import NotFoundError
from app.db.models.account import AccountDeletionRequest, ExportJob
from app.db.models.ai import AIInference
from app.db.models.budget import Budget
from app.db.models.category import Category
from app.db.models.household import HouseholdMember
from app.db.models.media import Media
from app.db.models.receipt import ReceiptExtraction, ReceiptLineItem
from app.db.models.sync import ChangeLog, SyncIdempotency
from app.db.models.transaction import Transaction
from app.db.models.user import AuthIdentity, Device, RefreshToken, User
from app.modules.media.storage import StorageClient

from .schemas import DeleteAccountResponse, ExportJobResponse

logger = structlog.get_logger(__name__)


# Dịch vụ xuất dữ liệu người dùng và xóa tài khoản kèm dọn dẹp dữ liệu đám mây
class PrivacyService:
    def __init__(self, storage: StorageClient) -> None:
        self.storage = storage
        self._cleanup_tasks: set[asyncio.Task[None]] = set()

    # Tạo job xuất toàn bộ giao dịch, danh mục, ngân sách, media ra JSON và đẩy lên S3
    async def request_export(
        self,
        db: AsyncSession,
        user_id: str,
    ) -> ExportJobResponse:
        job_id = str(uuid.uuid4())
        now = datetime.now(UTC)
        expires_at = now + timedelta(days=1)

        # Track the job from the start (§4.6 #12) so clients can poll status.
        job = ExportJob(
            id=job_id,
            user_id=user_id,
            status="processing",
            created_at=now,
        )
        db.add(job)
        await db.commit()

        # P1 synchronous export (job row keeps the result queryable).
        transactions = await db.execute(
            select(Transaction).where(
                Transaction.user_id == user_id, Transaction.deleted_at.is_(None)
            )
        )
        categories = await db.execute(
            select(Category).where(Category.user_id == user_id, Category.deleted_at.is_(None))
        )
        budgets = await db.execute(
            select(Budget).where(Budget.user_id == user_id, Budget.deleted_at.is_(None))
        )
        media = await db.execute(
            select(Media).where(Media.user_id == user_id, Media.deleted_at.is_(None))
        )

        export_data = {
            "transactions": [
                {
                    "id": t.id,
                    "amount": f"{Decimal(str(t.amount)):.4f}" if t.amount is not None else "0.0000",
                    "type": t.type,
                    "currency": t.currency,
                    "occurred_at": t.occurred_at.isoformat() if t.occurred_at else None,
                    "note": t.note,
                    "merchant": t.merchant,
                    "category_id": t.category_id,
                    "status": t.status,
                }
                for t in transactions.scalars().all()
            ],
            "categories": [
                {
                    "id": c.id,
                    "name": c.name,
                    "icon": c.icon,
                    "color_value": c.color_value,
                }
                for c in categories.scalars().all()
            ],
            "budgets": [
                {
                    "id": b.id,
                    "category_id": b.category_id,
                    "amount_limit": (
                        f"{Decimal(str(b.amount_limit)):.4f}"
                        if b.amount_limit is not None
                        else "0.0000"
                    ),
                    "period": b.period,
                }
                for b in budgets.scalars().all()
            ],
            "media": [
                {
                    "id": m.id,
                    "media_type": m.media_type,
                    "size_bytes": m.size_bytes,
                    "captured_at": m.captured_at.isoformat() if m.captured_at else None,
                }
                for m in media.scalars().all()
            ],
        }

        json_content = json.dumps(export_data).encode("utf-8")
        object_key = f"exports/{user_id}/{job_id}.json"

        try:
            # Use storage client
            async with self.storage._client() as client:
                await client.put_object(
                    Bucket=self.storage.bucket,
                    Key=object_key,
                    Body=json_content,
                    ContentType="application/json",
                )

            download_url = await self.storage.generate_download_url(
                object_key=object_key,
                expires=86400,  # 24h
            )
        except Exception:
            job.status = "failed"
            await db.commit()
            raise

        # Mark the job ready with its downloadable key (§4.6 #12).
        completed_at = datetime.now(UTC)
        job.status = "ready"
        job.download_key = object_key
        job.ready_at = completed_at
        job.expires_at = expires_at
        await db.commit()

        return ExportJobResponse(
            job_id=job_id,
            status="ready",
            download_url=download_url,
            expires_at=expires_at,
            created_at=now,
        )

    async def get_export_job(
        self,
        db: AsyncSession,
        user_id: str,
        job_id: str,
    ) -> ExportJobResponse:
        """Fetch a previously created export job for status polling (§4.6 #12)."""
        stmt = select(ExportJob).where(
            ExportJob.id == job_id,
            ExportJob.user_id == user_id,
        )
        job = (await db.execute(stmt)).scalar_one_or_none()
        if not job:
            raise NotFoundError("Export job not found")

        now = datetime.now(UTC)
        status = job.status
        expires_at = job.expires_at
        if expires_at is not None and expires_at.tzinfo is None:
            # SQLite (tests) returns naive datetimes; treat stored values as UTC.
            expires_at = expires_at.replace(tzinfo=UTC)
        if status == "ready" and expires_at is not None and expires_at < now:
            status = "expired"

        download_url: str | None = None
        if status == "ready" and job.download_key:
            download_url = await self.storage.generate_download_url(
                object_key=job.download_key,
                expires=86400,
            )

        status_lit = cast(
            Literal["queued", "processing", "ready", "failed", "expired"],
            status,
        )
        return ExportJobResponse(
            job_id=job.id,
            status=status_lit,
            download_url=download_url,
            expires_at=job.expires_at,
            created_at=job.created_at,
        )

    # Lên lịch xóa tài khoản sau 30 ngày, thu hồi ngay token/thiết bị và chạy dọn nền
    # Thời gian ân hạn mặc định 30 ngày trước khi xóa hoàn toàn tài khoản
    async def request_account_deletion(
        self,
        db: AsyncSession,
        user_id: str,
        device_id: str = "unknown",
        background_tasks: BackgroundTasks | None = None,
    ) -> DeleteAccountResponse:
        now = datetime.now(UTC)
        scheduled_delete_at = now + timedelta(days=30)

        deletion_request_id = str(uuid.uuid4())
        deletion_request = AccountDeletionRequest(
            id=deletion_request_id,
            user_id=user_id,
            initiated_by_device_id=device_id,
            requested_at=now,
            scheduled_delete_at=scheduled_delete_at,
            completed=False,
        )
        db.add(deletion_request)

        # Revoke all refresh tokens & devices immediately.
        await db.execute(
            update(RefreshToken).where(RefreshToken.user_id == user_id).values(revoked_at=now)
        )
        await db.execute(update(Device).where(Device.user_id == user_id).values(revoked_at=now))
        await db.execute(
            update(User)
            .where(User.id == user_id)
            .values(deleted_at=now, deletion_scheduled_at=scheduled_delete_at)
        )

        await db.commit()

        # Run cleanup in a dedicated session bound to the same engine (never share request `db`).
        raw_bind = db.get_bind()
        async_bind = (
            AsyncEngine(raw_bind) if isinstance(raw_bind, Engine) else cast(AsyncEngine, raw_bind)
        )
        session_factory = async_sessionmaker(
            bind=async_bind,
            class_=AsyncSession,
            expire_on_commit=False,
        )
        if background_tasks is not None:
            background_tasks.add_task(
                self._cleanup_user_data, session_factory, user_id, deletion_request_id
            )
        else:
            await self._cleanup_user_data(session_factory, user_id, deletion_request_id)

        return DeleteAccountResponse(
            message="Account scheduled for deletion", scheduled_delete_at=scheduled_delete_at
        )

    async def drain_cleanup_tasks(self) -> None:
        """Await pending background deletion tasks (useful in tests & graceful shutdown)."""
        if self._cleanup_tasks:
            await asyncio.gather(*list(self._cleanup_tasks), return_exceptions=True)

    async def _cleanup_user_data(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        user_id: str,
        deletion_request_id: str | None = None,
    ) -> None:
        """Delete user media objects and scrub user-owned records in an independent session."""
        try:
            async with session_factory() as db:
                media_rows = (
                    (await db.execute(select(Media).where(Media.user_id == user_id)))
                    .scalars()
                    .all()
                )
                for m in media_rows:
                    if m.object_key:
                        await self.storage.delete_object(m.object_key)
                    if m.thumbnail_key:
                        await self.storage.delete_object(m.thumbnail_key)

                export_rows = (
                    (await db.execute(select(ExportJob).where(ExportJob.user_id == user_id)))
                    .scalars()
                    .all()
                )
                for job in export_rows:
                    if job.download_key:
                        await self.storage.delete_object(job.download_key)

                # Delete child records first (FK-safe) and remove auth identities/sync metadata.
                await db.execute(delete(ReceiptLineItem).where(ReceiptLineItem.user_id == user_id))
                await db.execute(
                    delete(ReceiptExtraction).where(ReceiptExtraction.user_id == user_id)
                )
                await db.execute(delete(AIInference).where(AIInference.user_id == user_id))
                await db.execute(delete(Media).where(Media.user_id == user_id))
                await db.execute(delete(Transaction).where(Transaction.user_id == user_id))
                await db.execute(delete(Budget).where(Budget.user_id == user_id))
                await db.execute(delete(Category).where(Category.user_id == user_id))
                await db.execute(delete(SyncIdempotency).where(SyncIdempotency.user_id == user_id))
                await db.execute(delete(ChangeLog).where(ChangeLog.user_id == user_id))
                await db.execute(delete(ExportJob).where(ExportJob.user_id == user_id))
                await db.execute(delete(HouseholdMember).where(HouseholdMember.user_id == user_id))
                await db.execute(delete(AuthIdentity).where(AuthIdentity.user_id == user_id))

                if deletion_request_id:
                    await db.execute(
                        update(AccountDeletionRequest)
                        .where(AccountDeletionRequest.id == deletion_request_id)
                        .values(completed=True, completed_at=datetime.now(UTC))
                    )
                await db.commit()
        except Exception as exc:  # pragma: no cover - defensive log for background task
            logger.warning("privacy_cleanup_failed", user_id=user_id, error=str(exc))
