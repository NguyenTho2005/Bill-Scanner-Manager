"""TDD regression and full E2E tests for audit findings AUD-01, 02, 03, 07, 12, 14."""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.db.models.budget import Budget
from app.db.models.transaction import Transaction
from app.db.models.user import User
from app.main import app
from app.modules.households.service import HouseholdService
from app.modules.media.router import get_media_service
from app.modules.media.service import MediaService
from app.modules.privacy.router import get_privacy_service
from app.modules.privacy.service import PrivacyService
from tests.integration.test_c1_persistence_repro import _FakeStorage

pytestmark = pytest.mark.asyncio


async def test_aud01_member_cannot_hijack_or_privatize_shared_budget_via_sync(
    async_client: AsyncClient,
    test_db: AsyncSession,
    user_a_headers: dict[str, str],
    user_b_headers: dict[str, str],
    device_b: str,
) -> None:
    hh_id = (
        await async_client.post(
            "/v1/households",
            json={"name": "Home", "display_name": "Alice"},
            headers=user_a_headers,
        )
    ).json()["id"]
    invite_code = (
        await async_client.post(f"/v1/households/{hh_id}/invites", json={}, headers=user_a_headers)
    ).json()["code"]
    await async_client.post(
        "/v1/households/invites/accept",
        json={"code": invite_code, "display_name": "Bob"},
        headers=user_b_headers,
    )

    now = datetime.now(UTC)
    budget_res = await async_client.post(
        f"/v1/households/{hh_id}/budgets",
        json={
            "category_id": "food_drinks",
            "amount_limit": 3000000,
            "period_start": now.isoformat(),
            "period_end": (now + timedelta(days=30)).isoformat(),
        },
        headers=user_a_headers,
    )
    assert budget_res.status_code == 201
    budget_id = budget_res.json()["id"]

    # Member B tries to clear household_id to None via sync/push
    attack = await async_client.post(
        "/v1/sync/push",
        json={
            "device_id": device_b,
            "operations": [
                {
                    "operation_id": "op_aud01_privatize",
                    "entity_type": "budget",
                    "entity_id": budget_id,
                    "operation": "upsert",
                    "base_revision": 1,
                    "occurred_at": now.isoformat(),
                    "payload": {
                        "category_id": "food_drinks",
                        "household_id": None,
                        "amount_limit": "3000000.0000",
                        "period_start": now.isoformat(),
                        "period_end": (now + timedelta(days=30)).isoformat(),
                    },
                }
            ],
        },
        headers=user_b_headers,
    )
    assert attack.status_code == 403

    # Shared budget must still belong to household H
    hh_budgets = await async_client.get(f"/v1/households/{hh_id}/budgets", headers=user_a_headers)
    assert hh_budgets.status_code == 200
    assert any(b["id"] == budget_id and b["household_id"] == hh_id for b in hh_budgets.json())


async def test_aud02_privacy_export_and_household_budget_decimal_precision(
    test_db: AsyncSession,
) -> None:
    now = datetime.now(UTC)
    test_db.add(User(id="u_aud02", created_at=now))
    test_db.add(
        Transaction(
            id="tx_aud02_1",
            user_id="u_aud02",
            type="expense",
            amount=Decimal("12345678.9012"),
            currency="VND",
            category_id="food_drinks",
            occurred_at=now,
            source="manual",
            status="confirmed",
            created_at=now,
            updated_at=now,
        )
    )
    test_db.add(
        Transaction(
            id="tx_aud02_2",
            user_id="u_aud02",
            type="expense",
            amount=Decimal("0.1000"),
            currency="VND",
            category_id="bills",
            occurred_at=now,
            source="manual",
            status="confirmed",
            created_at=now,
            updated_at=now,
        )
    )
    test_db.add(
        Transaction(
            id="tx_aud02_3",
            user_id="u_aud02",
            type="expense",
            amount=Decimal("0.2000"),
            currency="VND",
            category_id="bills",
            occurred_at=now,
            source="manual",
            status="confirmed",
            created_at=now,
            updated_at=now,
        )
    )
    test_db.add(
        Budget(
            id="bgt_aud02_1",
            user_id="u_aud02",
            category_id="bills",
            amount_limit=Decimal("1000000.5678"),
            period_start=now - timedelta(days=1),
            period_end=now + timedelta(days=1),
            created_at=now,
            updated_at=now,
        )
    )
    await test_db.commit()

    captured_body: dict[str, bytes] = {}
    mock_client = AsyncMock()

    async def _put_object(**kwargs: object) -> None:
        captured_body["data"] = kwargs["Body"]  # type: ignore[assignment]

    mock_client.put_object = AsyncMock(side_effect=_put_object)

    class _Ctx:
        async def __aenter__(self):
            return mock_client

        async def __aexit__(self, *args: object) -> None:
            return None

    storage = MagicMock()
    storage.bucket = "test-bucket"
    storage._client = MagicMock(return_value=_Ctx())
    storage.generate_download_url = AsyncMock(return_value="http://s3.local/exp")

    svc = PrivacyService(storage=storage)
    await svc.request_export(test_db, "u_aud02")
    exported = json.loads(captured_body["data"].decode("utf-8"))
    tx1 = next(t for t in exported["transactions"] if t["id"] == "tx_aud02_1")
    assert tx1["amount"] == "12345678.9012"
    assert isinstance(tx1["amount"], str)
    assert exported["budgets"][0]["amount_limit"] == "1000000.5678"
    assert isinstance(exported["budgets"][0]["amount_limit"], str)

    # Household budget calculation uses Decimal internally without float summation drift
    hh_svc = HouseholdService()
    bgt = (await test_db.execute(select(Budget).where(Budget.id == "bgt_aud02_1"))).scalar_one()
    resp = await hh_svc._build_budget_response(test_db, "u_aud02", bgt)
    assert resp.spent_amount == 0.3


async def test_aud03_sync_push_preserves_date_like_strings_in_note_and_merchant(
    async_client: AsyncClient,
    user_a_headers: dict[str, str],
    device_a: str,
) -> None:
    now_iso = datetime.now(UTC).isoformat()
    push_res = await async_client.post(
        "/v1/sync/push",
        json={
            "device_id": device_a,
            "operations": [
                {
                    "operation_id": "op_aud03_date_str",
                    "entity_type": "transaction",
                    "entity_id": "tx_aud03_date_str",
                    "operation": "upsert",
                    "base_revision": 0,
                    "occurred_at": now_iso,
                    "payload": {
                        "type": "expense",
                        "amount": "45000.0000",
                        "currency": "VND",
                        "category_id": "food_drinks",
                        "merchant": "2026-05-10",
                        "note": "20260101",
                        "occurred_at": now_iso,
                        "status": "confirmed",
                        "source": "manual",
                    },
                }
            ],
        },
        headers=user_a_headers,
    )
    assert push_res.status_code == 200, push_res.text

    pull_res = await async_client.get(
        "/v1/sync/pull?cursor=seq_000000000000000000",
        headers=user_a_headers,
    )
    assert pull_res.status_code == 200
    item = next(c for c in pull_res.json()["changes"] if c["entity_id"] == "tx_aud03_date_str")
    assert item["payload"]["merchant"] == "2026-05-10"
    assert item["payload"]["note"] == "20260101"


async def test_aud07_unsharing_transaction_notifies_household_member_to_remove(
    async_client: AsyncClient,
    user_a_headers: dict[str, str],
    user_b_headers: dict[str, str],
    device_a: str,
) -> None:
    hh_id = (
        await async_client.post(
            "/v1/households",
            json={"name": "Unshare Home", "display_name": "Alice"},
            headers=user_a_headers,
        )
    ).json()["id"]
    code = (
        await async_client.post(f"/v1/households/{hh_id}/invites", json={}, headers=user_a_headers)
    ).json()["code"]
    await async_client.post(
        "/v1/households/invites/accept",
        json={"code": code, "display_name": "Bob"},
        headers=user_b_headers,
    )

    now_iso = datetime.now(UTC).isoformat()
    # 1. Share transaction
    push1 = await async_client.post(
        "/v1/sync/push",
        json={
            "device_id": device_a,
            "operations": [
                {
                    "operation_id": "op_aud07_share",
                    "entity_type": "transaction",
                    "entity_id": "tx_aud07_unshare",
                    "operation": "upsert",
                    "base_revision": 0,
                    "occurred_at": now_iso,
                    "payload": {
                        "type": "expense",
                        "amount": "80000.0000",
                        "currency": "VND",
                        "category_id": "food_drinks",
                        "occurred_at": now_iso,
                        "status": "confirmed",
                        "source": "manual",
                        "is_shared": True,
                        "household_id": hh_id,
                    },
                }
            ],
        },
        headers=user_a_headers,
    )
    assert push1.status_code == 200
    pull1 = (
        await async_client.get(
            "/v1/sync/pull?cursor=seq_000000000000000000", headers=user_b_headers
        )
    ).json()
    assert any(
        c["entity_id"] == "tx_aud07_unshare" and c["operation"] == "upsert"
        for c in pull1["changes"]
    )
    cursor_after_share = pull1["next_cursor"]

    # 2. Unshare transaction (is_shared -> False)
    push2 = await async_client.post(
        "/v1/sync/push",
        json={
            "device_id": device_a,
            "operations": [
                {
                    "operation_id": "op_aud07_unshare",
                    "entity_type": "transaction",
                    "entity_id": "tx_aud07_unshare",
                    "operation": "upsert",
                    "base_revision": 1,
                    "occurred_at": now_iso,
                    "payload": {
                        "type": "expense",
                        "amount": "80000.0000",
                        "currency": "VND",
                        "category_id": "food_drinks",
                        "occurred_at": now_iso,
                        "status": "confirmed",
                        "source": "manual",
                        "is_shared": False,
                        "household_id": None,
                    },
                }
            ],
        },
        headers=user_a_headers,
    )
    assert push2.status_code == 200

    # User B must receive a delete event to evict the unshared transaction locally
    pull2 = (
        await async_client.get(f"/v1/sync/pull?cursor={cursor_after_share}", headers=user_b_headers)
    ).json()
    evict = next(
        (c for c in pull2["changes"] if c["entity_id"] == "tx_aud07_unshare"),
        None,
    )
    assert evict is not None
    assert evict["operation"] == "delete"
    assert evict["payload"] is None


async def test_aud12_settings_rejects_dev_auth_in_production() -> None:
    with pytest.raises(RuntimeError, match="DEV_AUTH_ENABLED"):
        Settings(
            ENVIRONMENT="production",
            DEV_AUTH_ENABLED=True,
            JWT_PRIVATE_KEY_PEM="-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----",
            JWT_PUBLIC_KEY_PEM="-----BEGIN PUBLIC KEY-----\nfake\n-----END PUBLIC KEY-----",
        )


async def test_aud14_full_e2e_lifecycle_two_devices_idor_media_export_delete(
    async_client: AsyncClient,
    user_b_headers: dict[str, str],
    device_b: str,
) -> None:
    # Override media & privacy storage with in-memory fakes for full E2E flow
    fake_priv_storage = MagicMock()
    fake_priv_storage.bucket = "test-bucket"
    fake_priv_storage.generate_download_url = AsyncMock(return_value="http://s3.local/e2e-export")
    fake_priv_storage.delete_object = AsyncMock()
    fake_s3_client = AsyncMock()
    fake_s3_client.put_object = AsyncMock()

    class _PrivCtx:
        async def __aenter__(self):
            return fake_s3_client

        async def __aexit__(self, *args: object) -> None:
            return None

    fake_priv_storage._client = MagicMock(return_value=_PrivCtx())
    app.dependency_overrides[get_media_service] = lambda: MediaService(storage=_FakeStorage())
    app.dependency_overrides[get_privacy_service] = lambda: PrivacyService(
        storage=fake_priv_storage
    )
    try:
        # 1. Dev Auth + exchange 2 devices for same user
        tok1 = (
            await async_client.post(
                "/v1/auth/dev-token",
                json={"sub": "e2e_alice", "email": "alice@e2e.local"},
            )
        ).json()["id_token"]
        ex1 = (
            await async_client.post(
                "/v1/auth/exchange",
                json={
                    "provider": "dev_mock",
                    "id_token": tok1,
                    "device_name": "iPhone 15",
                    "device_platform": "ios",
                },
            )
        ).json()
        ex2 = (
            await async_client.post(
                "/v1/auth/exchange",
                json={
                    "provider": "dev_mock",
                    "id_token": tok1,
                    "device_name": "iPad",
                    "device_platform": "ios",
                },
            )
        ).json()
        h1 = {"Authorization": f"Bearer {ex1['access_token']}"}
        h2 = {"Authorization": f"Bearer {ex2['access_token']}"}
        d1 = ex1["device_id"]

        now_iso = datetime.now(UTC).isoformat()

        # 2. Push from device 1 + idempotency replay
        push_body = {
            "device_id": d1,
            "operations": [
                {
                    "operation_id": "op_e2e_1",
                    "entity_type": "transaction",
                    "entity_id": "tx_e2e_1",
                    "operation": "upsert",
                    "base_revision": 0,
                    "occurred_at": now_iso,
                    "payload": {
                        "type": "expense",
                        "amount": "55000.0000",
                        "currency": "VND",
                        "category_id": "food_drinks",
                        "occurred_at": now_iso,
                        "status": "confirmed",
                        "source": "manual",
                    },
                }
            ],
        }
        p1 = await async_client.post("/v1/sync/push", json=push_body, headers=h1)
        assert p1.status_code == 200
        p1_replay = await async_client.post("/v1/sync/push", json=push_body, headers=h1)
        assert p1_replay.status_code == 200
        assert p1.json()["acknowledged"] == p1_replay.json()["acknowledged"]

        # 3. Conflict & Tombstone
        conflict_push = await async_client.post(
            "/v1/sync/push",
            json={
                "device_id": d1,
                "operations": [
                    {
                        "operation_id": "op_e2e_conf",
                        "entity_type": "transaction",
                        "entity_id": "tx_e2e_1",
                        "operation": "upsert",
                        "base_revision": 0,
                        "occurred_at": now_iso,
                        "payload": {"amount": "1.0000", "category_id": "other"},
                    }
                ],
            },
            headers=h1,
        )
        assert conflict_push.json()["conflicts"][0]["conflict_type"] == "revision_mismatch"

        del_push = await async_client.post(
            "/v1/sync/push",
            json={
                "device_id": d1,
                "operations": [
                    {
                        "operation_id": "op_e2e_del",
                        "entity_type": "transaction",
                        "entity_id": "tx_e2e_1",
                        "operation": "delete",
                        "base_revision": 1,
                        "occurred_at": now_iso,
                    }
                ],
            },
            headers=h1,
        )
        assert del_push.status_code == 200

        # 4. Media upload-intent -> complete -> download-intent -> Device 2 pull
        content_hash = hashlib.sha256(b"e2e-jpeg").hexdigest()
        intent = (
            await async_client.post(
                "/v1/media/upload-intents",
                json={
                    "media_type": "product",
                    "content_type": "image/jpeg",
                    "size_bytes": 42,
                    "content_hash": content_hash,
                },
                headers=h1,
            )
        ).json()
        media_id = intent["media_id"]
        comp = await async_client.post(
            f"/v1/media/{media_id}/complete",
            json={"content_hash": content_hash, "size_bytes": 42},
            headers=h1,
        )
        assert comp.status_code == 200
        dl = await async_client.get(f"/v1/media/{media_id}/download-intent", headers=h2)
        assert dl.status_code == 200

        boot2 = (await async_client.get("/v1/sync/bootstrap", headers=h2)).json()
        assert any(e["entity_id"] == media_id for e in boot2["entities"])
        pull2 = (
            await async_client.get("/v1/sync/pull?cursor=seq_000000000000000000", headers=h2)
        ).json()
        assert any(
            c["entity_id"] == "tx_e2e_1" and c["operation"] == "delete" for c in pull2["changes"]
        )

        # 5. IDOR check from user B
        assert (
            await async_client.get(f"/v1/media/{media_id}/download-intent", headers=user_b_headers)
        ).status_code == 404
        assert device_b != d1

        # 6. Export data
        exp_res = await async_client.get("/v1/me/export", headers=h1)
        assert exp_res.status_code == 200
        assert exp_res.json()["status"] == "ready"
        assert exp_res.json()["download_url"] == "http://s3.local/e2e-export"

        # 7. Delete account -> Device 2 immediately blocked (401)
        del_acc = await async_client.delete("/v1/me", headers=h1)
        assert del_acc.status_code == 200
        assert (await async_client.get("/v1/me", headers=h2)).status_code == 401
        assert (await async_client.get("/v1/devices", headers=h2)).status_code == 401
    finally:
        app.dependency_overrides.pop(get_media_service, None)
        app.dependency_overrides.pop(get_privacy_service, None)
