"""Phase 10 hardening tests: durable deletion cleanup, sync idempotency TTL & IDOR collision."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db.models.account import AccountDeletionRequest, ExportJob
from app.db.models.media import Media
from app.db.models.sync import SyncIdempotency
from app.db.models.transaction import Transaction
from app.db.models.user import Device, User
from app.modules.privacy.service import PrivacyService
from app.modules.sync.schemas import PushRequest, SyncOperation
from app.modules.sync.service import SyncService

pytestmark = pytest.mark.asyncio


async def test_privacy_deletion_cleanup_deletes_s3_and_marks_complete(
    test_db: AsyncSession,
) -> None:
    now = datetime.now(UTC)
    test_db.add(User(id="u_del", created_at=now))
    test_db.add(
        Device(
            id="d_del",
            user_id="u_del",
            name="Phone",
            platform="android",
            created_at=now,
            last_seen_at=now,
        )
    )
    test_db.add(
        Media(
            id="m_del",
            user_id="u_del",
            object_key="objects/u_del/m_del.jpg",
            thumbnail_key="objects/u_del/m_del_thumb.jpg",
            content_hash="abc",
            size_bytes=128,
            mime_type="image/jpeg",
            media_type="receipt",
            state="ready",
            created_at=now,
            updated_at=now,
        )
    )
    test_db.add(
        ExportJob(
            id="exp_del",
            user_id="u_del",
            status="ready",
            download_key="exports/u_del/exp_del.json",
            created_at=now,
        )
    )
    test_db.add(
        Transaction(
            id="tx_del",
            user_id="u_del",
            type="expense",
            amount=50000,
            currency="VND",
            category_id="food_drinks",
            occurred_at=now,
            source="manual",
            status="confirmed",
            created_at=now,
            updated_at=now,
        )
    )
    await test_db.commit()

    storage = AsyncMock()
    storage.delete_object = AsyncMock()
    service = PrivacyService(storage=storage)

    resp = await service.request_account_deletion(test_db, "u_del", device_id="d_del")
    assert resp.scheduled_delete_at > now
    await service.drain_cleanup_tasks()

    deleted_keys = {call.args[0] for call in storage.delete_object.await_args_list}
    assert deleted_keys == {
        "objects/u_del/m_del.jpg",
        "objects/u_del/m_del_thumb.jpg",
        "exports/u_del/exp_del.json",
    }

    remaining_tx = (
        (await test_db.execute(select(Transaction).where(Transaction.user_id == "u_del")))
        .scalars()
        .all()
    )
    assert remaining_tx == []

    req_row = (
        await test_db.execute(
            select(AccountDeletionRequest).where(AccountDeletionRequest.user_id == "u_del")
        )
    ).scalar_one()
    assert req_row.completed is True
    assert req_row.completed_at is not None


async def test_sync_idempotency_uses_configured_ttl_and_purges_expired(
    test_db: AsyncSession,
) -> None:
    now = datetime.now(UTC)
    test_db.add(User(id="u_sync", created_at=now))
    test_db.add(
        Device(
            id="d_sync",
            user_id="u_sync",
            name="Phone",
            platform="android",
            created_at=now,
            last_seen_at=now,
        )
    )
    test_db.add(
        SyncIdempotency(
            operation_id="op_expired",
            user_id="u_sync",
            device_id="d_sync",
            response_hash="{}",
            created_at=now - timedelta(days=20),
            expires_at=now - timedelta(days=1),
        )
    )
    await test_db.commit()

    sync_svc = SyncService()
    op = SyncOperation(
        operation_id="op_fresh",
        entity_type="transaction",
        entity_id="tx_fresh",
        operation="upsert",
        base_revision=0,
        occurred_at=now,
        payload={
            "type": "expense",
            "amount": 25000,
            "currency": "VND",
            "category_id": "food_drinks",
            "occurred_at": now.isoformat(),
            "status": "confirmed",
            "source": "manual",
        },
    )
    resp = await sync_svc.push(
        test_db, "u_sync", "d_sync", PushRequest(device_id="d_sync", operations=[op])
    )
    assert len(resp.acknowledged) == 1

    expired = (
        await test_db.execute(
            select(SyncIdempotency).where(SyncIdempotency.operation_id == "op_expired")
        )
    ).scalar_one_or_none()
    assert expired is None

    fresh = (
        await test_db.execute(
            select(SyncIdempotency).where(SyncIdempotency.operation_id == "op_fresh")
        )
    ).scalar_one()
    ttl_days = get_settings().SYNC_IDEMPOTENCY_TTL_DAYS
    delta_days = (fresh.expires_at.replace(tzinfo=UTC) - fresh.created_at.replace(tzinfo=UTC)).days
    assert delta_days == ttl_days


async def test_sync_cross_tenant_pk_collision_returns_sanitized_conflict(
    async_client: AsyncClient, user_a_headers, user_b_headers, device_a, device_b
) -> None:
    now_iso = datetime.now(UTC).isoformat()
    await async_client.post(
        "/v1/sync/push",
        json={
            "device_id": device_a,
            "operations": [
                {
                    "operation_id": "op_col_a",
                    "entity_type": "transaction",
                    "entity_id": "tx_collision_shared_pk",
                    "operation": "upsert",
                    "base_revision": 0,
                    "occurred_at": now_iso,
                    "payload": {
                        "type": "expense",
                        "amount": 90000,
                        "currency": "VND",
                        "category_id": "other",
                        "occurred_at": now_iso,
                        "status": "confirmed",
                        "source": "manual",
                    },
                }
            ],
        },
        headers=user_a_headers,
    )

    attack = await async_client.post(
        "/v1/sync/push",
        json={
            "device_id": device_b,
            "operations": [
                {
                    "operation_id": "op_col_b",
                    "entity_type": "transaction",
                    "entity_id": "tx_collision_shared_pk",
                    "operation": "upsert",
                    "base_revision": 0,
                    "occurred_at": now_iso,
                    "payload": {
                        "type": "expense",
                        "amount": 1,
                        "currency": "VND",
                        "category_id": "other",
                        "occurred_at": now_iso,
                        "status": "confirmed",
                        "source": "manual",
                    },
                }
            ],
        },
        headers=user_b_headers,
    )
    assert attack.status_code == 200
    body = attack.json()
    assert len(body["conflicts"]) == 1
    assert body["conflicts"][0]["server_payload"] is None


async def test_auth_exchange_refresh_list_and_revoke_device_jwt(
    async_client: AsyncClient,
) -> None:
    token_res = await async_client.post(
        "/v1/auth/dev-token",
        json={"sub": "sub_jwt_e2e", "email": "e2e@billtracker.local"},
    )
    assert token_res.status_code == 200
    id_token = token_res.json()["id_token"]

    ex = await async_client.post(
        "/v1/auth/exchange",
        json={
            "provider": "dev_mock",
            "id_token": id_token,
            "device_name": "Pixel 9",
            "device_platform": "android",
        },
    )
    assert ex.status_code == 200
    auth_data = ex.json()
    headers = {"Authorization": f"Bearer {auth_data['access_token']}"}

    me_res = await async_client.get("/v1/me", headers=headers)
    assert me_res.status_code == 200

    devs = await async_client.get("/v1/devices", headers=headers)
    assert devs.status_code == 200
    assert any(d["id"] == auth_data["device_id"] and d["is_current"] for d in devs.json())

    reg = await async_client.post(
        "/v1/devices",
        json={"name": "Tablet", "platform": "ios"},
        headers=headers,
    )
    assert reg.status_code == 201
    second_dev_id = reg.json()["id"]

    ref = await async_client.post(
        "/v1/auth/refresh",
        json={
            "refresh_token": auth_data["refresh_token"],
            "device_id": auth_data["device_id"],
        },
    )
    assert ref.status_code == 200
    assert ref.json()["access_token"]

    rev = await async_client.delete(f"/v1/devices/{second_dev_id}", headers=headers)
    assert rev.status_code == 200


async def test_households_leave_update_and_export_expiry(
    async_client: AsyncClient,
    test_db: AsyncSession,
    user_a_headers: dict[str, str],
    user_b_headers: dict[str, str],
) -> None:
    hh = (
        await async_client.post(
            "/v1/households",
            json={"name": "Nhóm Chi Tiêu", "display_name": "An"},
            headers=user_a_headers,
        )
    ).json()
    hh_id = hh["id"]

    fetched = await async_client.get(f"/v1/households/{hh_id}", headers=user_a_headers)
    assert fetched.status_code == 200

    listed = await async_client.get("/v1/households", headers=user_a_headers)
    assert listed.status_code == 200
    assert any(h["id"] == hh_id for h in listed.json())

    invite = (
        await async_client.post(f"/v1/households/{hh_id}/invites", json={}, headers=user_a_headers)
    ).json()
    await async_client.post(
        "/v1/households/invites/accept",
        json={"code": invite["code"], "display_name": "Bảo"},
        headers=user_b_headers,
    )

    now = datetime.now(UTC)
    bgt = (
        await async_client.post(
            f"/v1/households/{hh_id}/budgets",
            json={
                "category_id": "food_drinks",
                "amount_limit": 2000000,
                "period_start": now.isoformat(),
                "period_end": (now + timedelta(days=30)).isoformat(),
            },
            headers=user_a_headers,
        )
    ).json()
    del_bgt = await async_client.delete(f"/v1/budgets/{bgt['id']}", headers=user_a_headers)
    assert del_bgt.status_code == 200
    assert del_bgt.json()["status"] == "deleted"

    # Personal budget create + list
    pbgt = await async_client.post(
        "/v1/budgets",
        json={
            "category_id": "shopping",
            "amount_limit": 1500000,
            "period_start": now.isoformat(),
            "period_end": (now + timedelta(days=30)).isoformat(),
        },
        headers=user_a_headers,
    )
    assert pbgt.status_code == 201
    all_bgts = await async_client.get("/v1/budgets", headers=user_a_headers)
    assert all_bgts.status_code == 200
    assert any(b["id"] == pbgt.json()["id"] for b in all_bgts.json())

    hh_txs = await async_client.get(f"/v1/households/{hh_id}/transactions", headers=user_a_headers)
    assert hh_txs.status_code == 200

    leave = await async_client.delete(
        f"/v1/households/{hh_id}/members/user_b", headers=user_b_headers
    )
    assert leave.status_code == 200

    # Expired export job returns status="expired" with download_url=None
    test_db.add(User(id="u_exp", created_at=now))
    test_db.add(
        ExportJob(
            id="exp_expired_1",
            user_id="u_exp",
            status="ready",
            download_key="exports/u_exp/exp_expired_1.json",
            created_at=now - timedelta(days=3),
            ready_at=now - timedelta(days=3),
            expires_at=now - timedelta(hours=1),
        )
    )
    await test_db.commit()

    storage = AsyncMock()
    storage.generate_download_url = AsyncMock(return_value="http://unused")
    polled = await PrivacyService(storage=storage).get_export_job(test_db, "u_exp", "exp_expired_1")
    assert polled.status == "expired"
    assert polled.download_url is None


async def test_storage_client_magic_bytes_and_presigned_urls() -> None:
    from contextlib import asynccontextmanager

    from botocore.exceptions import ClientError

    from app.modules.media.storage import StorageClient

    sc = StorageClient()
    assert sc.validate_mime_from_magic_bytes(b"\xff\xd8\xff\xe0abc", "image/jpeg") is True
    assert sc.validate_mime_from_magic_bytes(b"\x89PNG\r\n\x1a\nabc", "image/png") is True
    assert sc.validate_mime_from_magic_bytes(b"\x00\x00\x00\x18ftypheic", "image/heic") is True
    assert sc.validate_mime_from_magic_bytes(b"RIFF1234WEBP", "image/webp") is True
    assert sc.validate_mime_from_magic_bytes(b"ab", "image/jpeg") is False
    assert sc.validate_mime_from_magic_bytes(b"123456", "image/unknown") is False
    assert sc.generate_object_key("u1", "m1", "jpg").startswith("u1/m1/")

    mock_s3 = AsyncMock()
    mock_s3.head_bucket = AsyncMock(return_value={})
    mock_s3.generate_presigned_url = AsyncMock(return_value="https://s3.local/presigned")
    mock_s3.head_object = AsyncMock(
        return_value={"ContentLength": 512, "ContentType": "image/jpeg", "ETag": '"etag1"'}
    )
    mock_s3.delete_object = AsyncMock(return_value={})

    class _Body:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def read(self) -> bytes:
            return b"\xff\xd8\xff\xe0"

    mock_s3.get_object = AsyncMock(return_value={"Body": _Body()})

    @asynccontextmanager
    async def _ctx():
        yield mock_s3

    sc._client = _ctx  # type: ignore[method-assign]
    await sc.check_bucket()
    assert await sc.generate_upload_url("k", "image/jpeg") == "https://s3.local/presigned"
    assert await sc.generate_download_url("k") == "https://s3.local/presigned"
    meta = await sc.get_object_metadata("k")
    assert meta is not None
    assert meta["size_bytes"] == 512
    assert await sc.read_first_bytes("k") == b"\xff\xd8\xff\xe0"
    await sc.delete_object("k")

    mock_s3.head_object = AsyncMock(
        side_effect=ClientError({"Error": {"Code": "404"}}, "HeadObject")
    )
    assert await sc.get_object_metadata("missing") is None


async def test_auth_refresh_reuse_and_device_revocation_errors(
    async_client: AsyncClient,
) -> None:
    token_res = await async_client.post(
        "/v1/auth/dev-token",
        json={"sub": "sub_reuse_1", "email": "reuse@billtracker.local"},
    )
    ex = await async_client.post(
        "/v1/auth/exchange",
        json={
            "provider": "dev_mock",
            "id_token": token_res.json()["id_token"],
            "device_name": "Phone",
            "device_platform": "android",
        },
    )
    data = ex.json()
    headers = {"Authorization": f"Bearer {data['access_token']}"}

    # First refresh succeeds and marks old refresh token used
    r1 = await async_client.post(
        "/v1/auth/refresh",
        json={"refresh_token": data["refresh_token"], "device_id": data["device_id"]},
    )
    assert r1.status_code == 200

    # Reusing the rotated token triggers family revocation (401)
    r2 = await async_client.post(
        "/v1/auth/refresh",
        json={"refresh_token": data["refresh_token"], "device_id": data["device_id"]},
    )
    assert r2.status_code == 401

    # Invalid/missing refresh token returns 401
    r3 = await async_client.post(
        "/v1/auth/refresh",
        json={"refresh_token": "invalid", "device_id": data["device_id"]},
    )
    assert r3.status_code == 401

    # Revoking own device then calling list_devices returns 401
    rev = await async_client.delete(f"/v1/devices/{data['device_id']}", headers=headers)
    assert rev.status_code == 200
    after_rev = await async_client.get("/v1/devices", headers=headers)
    assert after_rev.status_code == 401


async def test_sync_pull_cursor_validation_and_category_upsert(
    async_client: AsyncClient, user_a_headers: dict[str, str], device_a: str
) -> None:
    bad = await async_client.get("/v1/sync/pull?cursor=invalid_cursor", headers=user_a_headers)
    assert bad.status_code == 422

    now_iso = datetime.now(UTC).isoformat()
    push = await async_client.post(
        "/v1/sync/push",
        json={
            "device_id": device_a,
            "operations": [
                {
                    "operation_id": "op_cat_1",
                    "entity_type": "category",
                    "entity_id": "cat_custom_1",
                    "operation": "upsert",
                    "base_revision": 0,
                    "occurred_at": now_iso,
                    "payload": {
                        "name": "Thú cưng",
                        "icon": "pets",
                        "color_value": 4280391411,
                        "type": "expense",
                        "is_default": False,
                        "sort_order": 99,
                    },
                }
            ],
        },
        headers=user_a_headers,
    )
    assert push.status_code == 200
    assert len(push.json()["acknowledged"]) == 1

    # Idempotent replay + bootstrap check
    replay = await async_client.post(
        "/v1/sync/push",
        json={
            "device_id": device_a,
            "operations": [
                {
                    "operation_id": "op_cat_1",
                    "entity_type": "category",
                    "entity_id": "cat_custom_1",
                    "operation": "upsert",
                    "base_revision": 0,
                    "occurred_at": now_iso,
                    "payload": {},
                }
            ],
        },
        headers=user_a_headers,
    )
    assert replay.status_code == 200
    assert len(replay.json()["acknowledged"]) == 1

    boot = await async_client.get("/v1/sync/bootstrap", headers=user_a_headers)
    assert boot.status_code == 200
    assert any(e["entity_id"] == "cat_custom_1" for e in boot.json()["entities"])
