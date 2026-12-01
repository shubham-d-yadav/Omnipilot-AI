from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Force isolated test SQLite DB and offline deterministic mode for repeatable unit/integration tests
_TMP_DIR = tempfile.mkdtemp(prefix="omnipilot_test_")
os.environ["DATA_BACKEND"] = "sqlite"
os.environ["SQLITE_PATH"] = str(Path(_TMP_DIR) / "test_omnipilot.db")
os.environ["GEMINI_API_KEY"] = ""
os.environ["GOOGLE_API_KEY"] = ""

from app.api.deps import get_orchestrator, get_repo  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402
from app.repositories import RepositoryError, get_repository  # noqa: E402


@pytest.fixture(autouse=True)
def reset_caches(tmp_path: Path):
    get_settings.cache_clear()
    get_repository.cache_clear()
    get_orchestrator.cache_clear()
    os.environ["SQLITE_PATH"] = str(tmp_path / "omnipilot_test.db")
    get_settings.cache_clear()
    get_repository.cache_clear()
    get_orchestrator.cache_clear()
    yield
    app.dependency_overrides.clear()


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def test_health_endpoint(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["database"]["connected"] is True
    assert body["database"]["mode"] == "local_sqlite"
    assert body["ai"]["mode"] == "offline_rule_fallback"


def test_incident_crud_and_validation(client: TestClient):
    # Create valid incident assigned to verified directory person
    create_res = client.post(
        "/api/incidents",
        json={
            "title": "Loose guardrail on Floor 3",
            "description": "Scaffolding guardrail bolt missing near east stairwell.",
            "location": "Block A, 3rd Floor",
            "building_block": "Block A",
            "floor": "3rd Floor",
            "hazard_category": "Fall Hazard",
            "severity": "High",
            "assigned_person_id": "PER-STRUCT-01",
        },
    )
    assert create_res.status_code == 201
    created_body = create_res.json()
    assert created_body["verified"] is True
    inc = created_body["incident"]
    assert inc["incident_id"].startswith("INC-")
    assert inc["assigned_person"] == "Ananya Iyer"
    assert inc["verification_status"] == "Verified"
    assert inc["status"] == "Assigned"

    # Retrieve
    get_res = client.get(f"/api/incidents/{inc['incident_id']}")
    assert get_res.status_code == 200
    assert get_res.json()["title"] == "Loose guardrail on Floor 3"

    # Update
    patch_res = client.patch(
        f"/api/incidents/{inc['incident_id']}",
        json={"status": "In Progress", "corrective_action": "Tightened coupler clamps"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "In Progress"
    assert patch_res.json()["verification_status"] == "Verified"

    # Invalid personnel ID rejected
    bad_person = client.post(
        "/api/incidents",
        json={
            "title": "Test hazard",
            "description": "Valid description text",
            "location": "Block B",
            "assigned_person_id": "PER-DOES-NOT-EXIST",
        },
    )
    assert bad_person.status_code == 400

    # Invalid payload rejected by Pydantic
    bad_payload = client.post("/api/incidents", json={"title": "Hi", "description": "x", "location": "a"})
    assert bad_payload.status_code == 422


def test_task_creation_and_assignment(client: TestClient):
    inc_res = client.post(
        "/api/incidents",
        json={
            "title": "Oil leak near generator",
            "description": "Minor diesel seepage at West Yard generator pad.",
            "location": "West Yard",
            "severity": "Medium",
        },
    )
    inc_id = inc_res.json()["incident"]["incident_id"]

    task_res = client.post(
        "/api/tasks",
        json={
            "incident_id": inc_id,
            "title": "Contain diesel spill and inspect gasket",
            "priority": "Medium",
            "assigned_person_id": "PER-MECH-01",
        },
    )
    assert task_res.status_code == 201
    t_body = task_res.json()
    assert t_body["verified"] is True
    assert t_body["task"]["assigned_person"] == "Karan Verma"
    assert t_body["task"]["status"] == "Assigned"

    patch_res = client.patch(f"/api/tasks/{t_body['task']['task_id']}", json={"status": "Completed"})
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "Completed"


def test_end_to_end_siteguard_voice_approval_and_verification(client: TestClient):
    # Step 1: Send the hackathon benchmark instruction
    voice_res = client.post(
        "/api/voice/process",
        json={
            "transcript": "Block C, second floor. Exposed electrical cables near the staircase. Register a critical safety incident and assign an electrician.",
            "idempotency_key": "e2e-electrical-001",
        },
    )
    assert voice_res.status_code == 200
    body = voice_res.json()
    exe = body["execution"]
    assert exe["selected_agent"] == "siteguard"
    assert exe["urgency"] == "Critical"
    assert exe["status"] == "Awaiting Approval"
    assert body["needs_approval"] is True
    assert len(exe["plan"]) >= 2

    # Step 2: Idempotency check — repeating same key returns same execution without duplicating
    repeat_res = client.post(
        "/api/voice/process",
        json={
            "transcript": "Block C, second floor. Exposed electrical cables near the staircase. Register a critical safety incident and assign an electrician.",
            "idempotency_key": "e2e-electrical-001",
        },
    )
    assert repeat_res.status_code == 200
    assert repeat_res.json()["execution"]["execution_id"] == exe["execution_id"]

    # Step 3: RBAC check — operator cannot approve
    op_approve = client.post(
        f"/api/executions/{exe['execution_id']}/approve",
        headers={"X-User-Role": "operator"},
        json={"reason": "Trying to bypass"},
    )
    assert op_approve.status_code == 403

    # Step 4: Supervisor approves execution
    sup_approve = client.post(
        f"/api/executions/{exe['execution_id']}/approve",
        headers={"X-User-Role": "supervisor", "X-User-Name": "Arjun Mehta"},
        json={"reason": "Verified electrical crew on standby"},
    )
    assert sup_approve.status_code == 200
    done = sup_approve.json()
    assert done["status"] == "Succeeded"
    assert done["verified"] is True
    assert done["created_incident_id"].startswith("INC-")
    assert len(done["created_task_ids"]) == 1
    assert len(done["notification_ids"]) == 1

    # Step 5: Verify dashboard analytics & activity logs reflect execution
    analytics = client.get("/api/analytics/overview").json()
    assert analytics["total_incidents"] == 1
    assert analytics["critical_incidents"] == 1
    assert analytics["active_tasks"] == 1
    assert analytics["agent_execution_success_rate"] == 100.0

    logs = client.get("/api/activity").json()["items"]
    actions = {item["action"] for item in logs}
    assert "Voice Instruction Received" in actions
    assert "Supervisor Classification Completed" in actions
    assert "Incident Created" in actions
    assert "Task Assigned" in actions
    assert "Verification Completed (Incident)" in actions
    assert "Notification Dispatched" in actions

    # Step 6: Verify notification explicitly marks simulated status (never claims delivered without webhook)
    notifs = client.get("/api/notifications").json()
    assert notifs[0]["delivery_status"] == "simulated_no_provider"


def test_execution_rejection_prevents_writes(client: TestClient):
    res = client.post(
        "/api/voice/process",
        json={
            "transcript": "Block D, first floor. Critical exposed wiring near elevator shaft. Assign an electrician.",
        },
    )
    exe_id = res.json()["execution"]["execution_id"]
    rej = client.post(
        f"/api/executions/{exe_id}/reject",
        headers={"X-User-Role": "supervisor"},
        json={"reason": "Duplicate verbal report"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "Rejected"
    assert client.get("/api/incidents").json()["total"] == 0


def test_missing_location_asks_clarification(client: TestClient):
    res = client.post(
        "/api/voice/process",
        json={"transcript": "There are exposed electrical cables, please fix it."},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["needs_clarification"] is True
    assert "location" in body["execution"]["missing_fields"]
    assert client.get("/api/incidents").json()["total"] == 0


def test_routesync_and_planned_agents(client: TestClient):
    # RouteSync workflow
    r_res = client.post(
        "/api/voice/process",
        json={
            "transcript": "Shipment SHP-9021 is delayed by 2 hours at Gate 3 receiving bay.",
            "auto_approve": True,
        },
    )
    assert r_res.status_code == 200
    r_exe = r_res.json()["execution"]
    assert r_exe["selected_agent"] == "routesync"
    assert r_exe["status"] == "Succeeded"
    assert r_exe["verified"] is True

    # Planned-only agent honesty check
    p_res = client.post(
        "/api/voice/process",
        json={"transcript": "Coordinate a hospital bed turnover in Ward 4."},
    )
    assert p_res.status_code == 200
    assert "Planned" in p_res.json()["spoken_response"]


def test_demo_isolation_and_reset(client: TestClient):
    # Seed demo scope
    reset = client.post("/api/demo/reset", headers={"X-Workspace-Scope": "demo"})
    assert reset.status_code == 200
    assert reset.json()["seeded"]["incidents"] == 4

    # Live scope must still be empty
    live_incidents = client.get("/api/incidents", headers={"X-Workspace-Scope": "live"}).json()
    demo_incidents = client.get("/api/incidents", headers={"X-Workspace-Scope": "demo"}).json()
    assert live_incidents["total"] == 0
    assert demo_incidents["total"] == 4


def test_database_failure_returns_503(client: TestClient):
    class BrokenRepo:
        backend_mode = "firestore"
        def health_check(self):
            return False, "Simulated Firestore outage"
        def list_personnel(self, org_id, specialty=None):
            return []
        def list_agents(self, org_id):
            return []
        def upsert_personnel(self, person):
            return person
        def upsert_agent(self, org_id, agent):
            return agent
        def list_incidents(self, *args, **kwargs):
            raise RepositoryError("Firestore unavailable")

    app.dependency_overrides[get_repo] = lambda: BrokenRepo()
    res = client.get("/api/incidents")
    assert res.status_code == 503
    assert res.json()["error"] == "database_unavailable"


def test_websocket_events_and_voice_live_fallback(client: TestClient):
    with client.websocket_connect("/ws/events?scope=live") as ws:
        ready = ws.receive_json()
        assert ready["type"] == "connection.ready"
        assert ready["scope"] == "live"
        ws.send_text("ping")
        assert ws.receive_json()["type"] == "pong"

    with client.websocket_connect("/ws/voice/live?scope=live") as vws:
        msg = vws.receive_json()
        assert msg["type"] == "fallback_required"
        assert msg["mode"] == "speech_and_text_fallback"


def test_hinglish_tanglish_correction_noise_undo_and_brief(client: TestClient):
    # 1. Hinglish code-switched safety report
    h_res = client.post(
        "/api/voice/process",
        json={
            "transcript": "Bhai Block C doosri manzil par bijli ki nangi taar seedhi ke paas hai, critical safety incident register karo aur electrician bhejo.",
            "auto_approve": True,
        },
    )
    assert h_res.status_code == 200
    h_exe = h_res.json()["execution"]
    assert h_exe["detected_language"] == "Hinglish"
    assert h_exe["selected_agent"] == "siteguard"
    assert h_exe["urgency"] == "Critical"
    assert h_exe["latency_ms"] >= 1
    assert h_exe["status"] == "Succeeded"
    assert h_exe["created_incident_id"].startswith("INC-")

    # 2. Multi-channel brief (Bonus extension)
    brief_res = client.post(f"/api/executions/{h_exe['execution_id']}/brief")
    assert brief_res.status_code == 200
    brief = brief_res.json()
    assert "Block C" in brief["executive_brief_en"]
    assert "ji" in brief["field_dispatch_hinglish"]
    assert "SITE ALERT" in brief["radio_alert"]

    # 3. Tanglish code-switched report
    t_res = client.post(
        "/api/voice/process",
        json={
            "transcript": "Block B third floor pakkathula electrical wire expose aayirukku, urgent electrician assign pannunga.",
            "auto_approve": True,
        },
    )
    assert t_res.status_code == 200
    t_exe = t_res.json()["execution"]
    assert t_exe["detected_language"] == "Tanglish"
    assert t_exe["selected_agent"] == "siteguard"
    assert t_exe["status"] == "Succeeded"

    # 4. Mid-sentence spoken self-correction
    c_res = client.post(
        "/api/voice/process",
        json={
            "transcript": "Block A first floor... sorry make that Block D fourth floor. Exposed electrical cables near staircase. Assign electrician.",
            "auto_approve": True,
        },
    )
    assert c_res.status_code == 200
    c_exe = c_res.json()["execution"]
    inc = client.get(f"/api/incidents/{c_exe['created_incident_id']}").json()
    assert "Block D" in inc["location"]
    assert "Fourth Floor" in inc["location"]

    # 5. Low-confidence noisy audio exception
    n_res = client.post(
        "/api/voice/process",
        json={
            "transcript": "Block C exposed wire...",
            "asr_confidence": 0.42,
            "noise_level_db": 84.0,
        },
    )
    assert n_res.status_code == 200
    assert n_res.json()["needs_clarification"] is True
    assert "Background noise" in n_res.json()["spoken_response"]

    # 6. Transaction Undo
    u_res = client.post(
        f"/api/executions/{c_exe['execution_id']}/undo",
        json={"reason": "False alarm confirmed by supervisor"},
    )
    assert u_res.status_code == 200
    assert u_res.json()["undone"] is True
    reverted_inc = client.get(f"/api/incidents/{c_exe['created_incident_id']}").json()
    assert reverted_inc["status"] == "Rejected"

    # 7. Analytics ROI & language coverage check
    an = client.get("/api/analytics/overview").json()
    assert an["transactions_completed"] >= 2
    assert an["estimated_minutes_saved"] >= 24
    assert an["avg_latency_ms"] >= 1
    assert an["exceptions_caught"] >= 2
    assert "Hinglish" in an["languages_detected"]
    assert "Tanglish" in an["languages_detected"]


