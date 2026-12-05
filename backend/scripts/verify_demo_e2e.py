#!/usr/bin/env python3
"""Live E2E verification script against running Docker Backend + PostgreSQL + MinIO.

Tests:
  1. GET /health/ready
  2. Dev login (/v1/auth/dev-token -> /v1/auth/exchange)
  3. Sync push -> bootstrap -> pull round-trip with DecimalString fidelity
  4. Real MinIO 3-step media upload & download-intent round-trip (verifies localhost:9000 host)
  5. Household privacy isolation (only is_shared=true visible to other members)
  6. Cleanup of temporary E2E test records so the demo DB stays clean

Security: Never prints tokens or pre-signed URLs.
"""

from __future__ import annotations

import hashlib
import os
import sys
import uuid
from datetime import UTC, datetime
from urllib.parse import urlparse

import httpx
from ulid import ULID

BASE_URL = os.environ.get("BILLTRACKER_API_URL", "http://localhost:8000").rstrip("/")

# Minimal valid JPEG bytes (SOI + APP0 JFIF + EOI)
SAMPLE_JPEG = (
    b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x01\x00H\x00H\x00\x00"
    b"\xff\xdb\x00C\x00" + b"\x08" * 64 + b"\xff\xd9"
)


def dev_login(client: httpx.Client, sub: str, email: str, device_name: str) -> tuple[str, str, str]:
    r1 = client.post("/v1/auth/dev-token", json={"sub": sub, "email": email})
    assert r1.status_code == 200, f"dev-token failed: {r1.status_code} {r1.text}"
    id_token = r1.json()["id_token"]

    r2 = client.post(
        "/v1/auth/exchange",
        json={
            "provider": "dev_mock",
            "id_token": id_token,
            "device_name": device_name,
            "device_platform": "android",
        },
    )
    assert r2.status_code == 200, f"exchange failed: {r2.status_code} {r2.text}"
    data = r2.json()
    return data["access_token"], data["device_id"], data["user_id"]


def main() -> int:
    with httpx.Client(base_url=BASE_URL, timeout=20.0) as client, httpx.Client(timeout=20.0) as raw:
        # 1. Health readiness
        h = client.get("/health/ready")
        assert h.status_code == 200, h.text
        assert h.json().get("status") == "ready", h.text
        print("[1/5] GET /health/ready -> 200 OK (DB + MinIO ready)")

        # 2. Dev auth
        tok_a, dev_a, uid_a = dev_login(
            client, "dev_user_alice", "alice@billtracker.local", "E2E Verify Alice"
        )
        headers_a = {"Authorization": f"Bearer {tok_a}"}
        print(f"[2/5] Dev auth Alice OK (user_id={uid_a})")

        # Capture current cursor before pushing test tx
        boot0 = client.get("/v1/sync/bootstrap?page=0&page_size=100", headers=headers_a)
        assert boot0.status_code == 200, boot0.text
        cursor_before = boot0.json()["bootstrap_cursor"]

        # 3. Sync push -> pull -> bootstrap (DecimalString precision)
        tx_id = str(ULID())
        op_id = str(ULID())
        now_iso = datetime.now(UTC).isoformat()
        expected_amount = "123456.7800"

        push_res = client.post(
            "/v1/sync/push",
            json={
                "device_id": dev_a,
                "operations": [
                    {
                        "operation_id": op_id,
                        "entity_type": "transaction",
                        "entity_id": tx_id,
                        "operation": "upsert",
                        "base_revision": 0,
                        "occurred_at": now_iso,
                        "payload": {
                            "type": "expense",
                            "amount": expected_amount,
                            "currency": "VND",
                            "category_id": "food_drinks",
                            "merchant": "E2E Smoke Cafe",
                            "occurred_at": now_iso,
                            "note": "E2E temporary record",
                            "payment_method": "cash",
                            "source": "manual",
                            "status": "confirmed",
                            "is_shared": False,
                            "created_at": now_iso,
                            "updated_at": now_iso,
                        },
                    }
                ],
            },
            headers=headers_a,
        )
        assert push_res.status_code == 200, push_res.text
        assert len(push_res.json()["acknowledged"]) == 1, push_res.json()

        pull_res = client.get(f"/v1/sync/pull?cursor={cursor_before}&limit=200", headers=headers_a)
        assert pull_res.status_code == 200, pull_res.text
        pulled = [
            c
            for c in pull_res.json()["changes"]
            if c["entity_type"] == "transaction" and c["entity_id"] == tx_id
        ]
        assert len(pulled) == 1, pull_res.json()
        assert pulled[0]["payload"]["amount"] == expected_amount, pulled[0]

        # Verify bootstrap also returns the transaction with exact DecimalString
        found_boot = False
        page = 0
        while True:
            b = client.get(f"/v1/sync/bootstrap?page={page}&page_size=100", headers=headers_a)
            assert b.status_code == 200, b.text
            body = b.json()
            for e in body["entities"]:
                if e["entity_type"] == "transaction" and e["entity_id"] == tx_id:
                    assert e["payload"]["amount"] == expected_amount, e
                    found_boot = True
            page += 1
            if page >= max(1, body["total_pages"]):
                break
        assert found_boot, "Pushed transaction not found in /v1/sync/bootstrap"
        print("[3/5] Sync push -> pull -> bootstrap DecimalString round-trip OK")

        # 4. Real MinIO 3-step media upload & download round-trip
        content_hash = hashlib.sha256(SAMPLE_JPEG).hexdigest()
        intent_res = client.post(
            "/v1/media/upload-intents",
            json={
                "transaction_id": tx_id,
                "media_type": "compressed",
                "content_type": "image/jpeg",
                "size_bytes": len(SAMPLE_JPEG),
                "content_hash": content_hash,
                "width": 64,
                "height": 64,
                "captured_at": now_iso,
            },
            headers=headers_a,
        )
        assert intent_res.status_code == 200, intent_res.text
        intent_data = intent_res.json()
        media_id = intent_data["media_id"]
        upload_url = intent_data["upload_url"]
        upload_netloc = urlparse(upload_url).netloc
        assert upload_netloc, "Missing host in pre-signed upload URL"
        assert upload_netloc != "minio:9000", f"Unexpected internal MinIO host: {upload_netloc}"

        put_res = raw.put(
            upload_url,
            content=SAMPLE_JPEG,
            headers={"Content-Type": "image/jpeg"},
        )
        assert put_res.status_code in (200, 204), f"MinIO PUT failed: {put_res.status_code}"

        comp_res = client.post(
            f"/v1/media/{media_id}/complete",
            json={"content_hash": content_hash, "size_bytes": len(SAMPLE_JPEG)},
            headers=headers_a,
        )
        assert comp_res.status_code == 200, comp_res.text
        assert comp_res.json()["state"] == "ready"

        dl_intent = client.get(f"/v1/media/{media_id}/download-intent", headers=headers_a)
        assert dl_intent.status_code == 200, dl_intent.text
        dl_url = dl_intent.json()["download_url"]
        dl_netloc = urlparse(dl_url).netloc
        assert (
            dl_netloc == upload_netloc
        ), f"Pre-signed download host mismatch: {dl_netloc} vs {upload_netloc}"

        dl_bytes = raw.get(dl_url)
        assert dl_bytes.status_code == 200, f"MinIO GET failed: {dl_bytes.status_code}"
        assert (
            dl_bytes.content == SAMPLE_JPEG
        ), f"Byte mismatch: got {len(dl_bytes.content)} vs {len(SAMPLE_JPEG)}"
        print(
            f"[4/5] MinIO 3-step media upload & download verified "
            f"({len(SAMPLE_JPEG)} bytes, host={upload_netloc})"
        )

        # 5. Household privacy check (is_shared=true vs is_shared=false)
        tok_b, dev_b, uid_b = dev_login(
            client, "dev_user_bob", "bob@billtracker.local", "E2E Verify Bob"
        )
        headers_b = {"Authorization": f"Bearer {tok_b}"}

        hh_res = client.post(
            "/v1/households",
            json={"name": f"E2E Household {uuid.uuid4().hex[:6]}"},
            headers=headers_a,
        )
        assert hh_res.status_code in (200, 201), hh_res.text
        hh_id = hh_res.json()["id"]

        inv_res = client.post(
            f"/v1/households/{hh_id}/invites",
            json={"ttl_hours": 24},
            headers=headers_a,
        )
        assert inv_res.status_code in (200, 201), inv_res.text
        inv_code = inv_res.json()["code"]

        acc_res = client.post(
            "/v1/households/invites/accept",
            json={"code": inv_code},
            headers=headers_b,
        )
        assert acc_res.status_code == 200, acc_res.text

        tx_shared = str(ULID())
        tx_private = str(ULID())
        hh_push = client.post(
            "/v1/sync/push",
            json={
                "device_id": dev_a,
                "operations": [
                    {
                        "operation_id": str(ULID()),
                        "entity_type": "transaction",
                        "entity_id": tx_shared,
                        "operation": "upsert",
                        "base_revision": 0,
                        "occurred_at": now_iso,
                        "payload": {
                            "type": "expense",
                            "amount": "95000.0000",
                            "currency": "VND",
                            "category_id": "food_drinks",
                            "merchant": "Shared Dinner",
                            "occurred_at": now_iso,
                            "source": "manual",
                            "status": "confirmed",
                            "is_shared": True,
                            "household_id": hh_id,
                            "created_at": now_iso,
                            "updated_at": now_iso,
                        },
                    },
                    {
                        "operation_id": str(ULID()),
                        "entity_type": "transaction",
                        "entity_id": tx_private,
                        "operation": "upsert",
                        "base_revision": 0,
                        "occurred_at": now_iso,
                        "payload": {
                            "type": "expense",
                            "amount": "500000.0000",
                            "currency": "VND",
                            "category_id": "shopping",
                            "merchant": "Private Gift",
                            "occurred_at": now_iso,
                            "source": "manual",
                            "status": "confirmed",
                            "is_shared": False,
                            "household_id": hh_id,
                            "created_at": now_iso,
                            "updated_at": now_iso,
                        },
                    },
                ],
            },
            headers=headers_a,
        )
        assert hh_push.status_code == 200, hh_push.text

        hh_txs = client.get(f"/v1/households/{hh_id}/transactions", headers=headers_b)
        assert hh_txs.status_code == 200, hh_txs.text
        visible_ids = {t["id"] for t in hh_txs.json()}
        assert tx_shared in visible_ids, f"Shared tx missing: {visible_ids}"
        assert tx_private not in visible_ids, f"Private tx leaked! {visible_ids}"
        print(
            "[5/5] Household privacy isolation OK "
            "(is_shared=true visible, is_shared=false hidden)"
        )

        # Cleanup temporary E2E test records
        del_media = client.delete(f"/v1/media/{media_id}", headers=headers_a)
        assert del_media.status_code == 204, del_media.text

        tombstone_push = client.post(
            "/v1/sync/push",
            json={
                "device_id": dev_a,
                "operations": [
                    {
                        "operation_id": str(ULID()),
                        "entity_type": "transaction",
                        "entity_id": tid,
                        "operation": "delete",
                        "base_revision": 1,
                        "occurred_at": datetime.now(UTC).isoformat(),
                        "payload": None,
                    }
                    for tid in (tx_id, tx_shared, tx_private)
                ],
            },
            headers=headers_a,
        )
        assert tombstone_push.status_code == 200, tombstone_push.text

        # Leave household & revoke temporary E2E devices
        client.delete(f"/v1/households/{hh_id}/members/{uid_b}", headers=headers_a)
        client.delete(f"/v1/devices/{dev_a}", headers=headers_a)
        client.delete(f"/v1/devices/{dev_b}", headers=headers_b)
        print("Cleanup complete: temporary E2E media, transactions, and devices cleaned up.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
