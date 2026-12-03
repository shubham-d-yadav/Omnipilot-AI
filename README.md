<div align="center">
  <img src="frontend/public/brand-logo.svg" alt="OmniPilot AI Logo" width="112" />
  <h1>OmniPilot AI</h1>
  <p><strong>One voice. Multiple specialist agents. Verified enterprise actions.</strong></p>
  <p>
    <a href="https://omnipilot-voice.vercel.app"><strong>Live Web Console (Vercel)</strong></a>
    &nbsp;|&nbsp;
    <a href="https://omnipilot-ai.onrender.com/api/health"><strong>Live Backend API (Render)</strong></a>
  </p>
</div>

OmniPilot AI is a real-time, voice-driven multi-agent enterprise automation platform built with **Next.js (TypeScript / Tailwind CSS / Three.js)**, **FastAPI (Python)**, **Google Agent Development Kit (ADK)**, **Gemini / Gemini Live API**, and **Google Cloud Firestore** (with local SQLite persistence fallback when Firestore credentials are not configured).

---

## Problem Statement Alignment & Submission Brief

### 1. Target User & Setting
- **Primary Users**: Construction Site Engineers, HSE Safety Supervisors, and Logistics/Gate Dispatchers working hands-free in noisy, high-tempo environments (active construction blocks, crane pads, warehouses, and receiving gates).
- **Language Reality**: Field teams naturally speak regional/code-switched speech (**Hinglish**, **Hindi**, **Tanglish**, **Indian English `en-IN`**) with mid-sentence corrections and background machinery noise.

### 2. Operational Friction
Field incidents and delivery exceptions currently rely on disconnected WhatsApp voice notes, phone calls, paper logs, and manual multi-app ticketing. Creating an incident, checking staff availability, assigning a corrective task, notifying the site manager, and maintaining an audit trail takes **10-15 minutes per event** and leads to missed handoffs or duplicate tickets.

### 3. Action Execution Path
1. **Speak**: Employee speaks in Hinglish, Tanglish, or English via `/voice` (Gemini Live API 16kHz PCM WebSocket `/ws/voice/live`, or browser SpeechRecognition + text fallback `/api/voice/process`).
2. **Noise & Exception Guard**: Audio confidence (`asr_confidence < 0.65`) or missing details (e.g. location) pause execution and ask for confirmation/clarification before touching any database records.
3. **Self-Correction & Classification**: Mid-sentence corrections (`"Block A... sorry Block D"`) resolve cleanly; the **Supervisor Agent** routes to **SiteGuard** (safety/HSE) or **RouteSync** (shipment delays).
4. **Human-in-the-Loop Policy**: Critical incidents, personnel assignments, and escalations pause in `Awaiting Approval` until a `supervisor` or `admin` approves (or can be undone via `POST /api/executions/{id}/undo`).
5. **Verified Persistence & Read-Back**: `VerificationService` reads back every created incident, task, and notification from the database, records `latency_ms` and immutable audit logs, updates the live dashboard via `/ws/events`, and speaks the verified result back.
6. **Multi-Channel Output (Bonus)**: `POST /api/executions/{id}/brief` transforms verified executions into an **English Executive HSE Summary**, a **Hinglish Field Dispatch**, and a **Radio/WhatsApp Alert**.

### 4. Commercial Viability & Unit Economics
- **Time Saved**: Replaces ~12 minutes of manual multi-system entry with a sub-second / ~15-second voice workflow (tracked live on the Overview ROI strip as `estimated_minutes_saved`).
- **Error & Duplicate Reduction**: Directory-verified personnel assignment, content + idempotency-key deduplication, and low-confidence audio gating prevent ghost assignments and duplicate tickets.
- **Unit Economics at Scale**: At Gemini Flash / Live pricing, each multi-step voice transaction costs fractions of a cent while automating ₹150-₹400 worth of supervisor/coordinator manual effort per incident or dispatch.

---

## Architecture Overview

1. **Voice Command Centre (`/voice`)**
   - Supports bidirectional **Gemini Live API** audio streaming (`WS /ws/voice/live`, 16kHz PCM input -> 24kHz PCM output + live tool calls).
   - Automatically switches to a clearly labeled **Browser Speech Recognition / Text + SpeechSynthesis fallback** (`POST /api/voice/process`) when Gemini credentials are unset.
   - Circular reactive `VoiceOrb` driven by real Web Audio API `AnalyserNode` microphone energy across 7 operational states (`idle`, `listening`, `processing`, `agent_execution`, `speaking`, `completed`, `error`).

2. **Multi-Agent Orchestration (`backend/app/agents/`)**
   - **Supervisor Agent** (`supervisor.py`): Interprets instructions, classifies intent and urgency, detects missing parameters, delegates to specialists, enforces human-in-the-loop approval policy, and triggers verification.
   - **SiteGuard** (`siteguard.py`): Construction-site safety & HSE specialist (hazards, severity, verified personnel assignment, corrective tasks, critical escalations).
   - **RouteSync** (`routesync.py`): Logistics & delivery exception specialist (shipment ID extraction, delay intake, fleet reassignment tasks).
   - **Planned Extensions**: `MediFlow`, `StockPilot`, `ClaimFlow`, `OpsPilot`, and `LexaVoice` are explicitly labeled `Planned` and disabled from live execution.

3. **Execution Verification Engine (`backend/app/services/verification_service.py`)**
   - Every consequential write (incidents, tasks, notifications) is read back directly from the persistence layer after creation/update to verify record existence, org isolation, and field integrity before reporting success.

4. **Human-in-the-Loop Governance & RBAC**
   - Critical incidents, personnel assignments, and manager notifications respect configurable approval policies (`Awaiting Approval` -> Supervisor/Admin `Approve` or `Reject`).
   - Role-based enforcement (`supervisor`, `admin`, `operator`, `auditor`) in demo auth mode.
   - Notifications without a configured `NOTIFICATION_WEBHOOK_URL` are explicitly recorded as `simulated_no_provider`.

5. **Database & Scope Isolation**
   - **Cloud Firestore** (`FirestoreRepository`) using org-isolated subcollections (`organisations/{org_id}/...`), server timestamps, and `@firestore.transactional` idempotency. Security rules in `firestore.rules` and indexes in `firestore.indexes.json`.
   - **Local SQLite** (`LocalSQLiteRepository`) fallback when `DATA_BACKEND=auto` and no GCP/Firestore credentials are present, explicitly reported in `/api/health` and Settings.
   - Strict separation between `live` and `demo` workspace scopes.

---

## Required External Credentials

Copy `.env.example` to `backend/.env` (never commit secrets):

- `GEMINI_API_KEY`: Required for live Google ADK LLM orchestration and Gemini Live bidirectional voice. Without it, the backend runs in `offline_rule_fallback` mode and surfaces that status in the UI.
- `GOOGLE_CLOUD_PROJECT` & `GOOGLE_APPLICATION_CREDENTIALS` (or `FIRESTORE_EMULATOR_HOST`): Required for Google Cloud Firestore. Without them and with `DATA_BACKEND=auto`, the backend uses persistent local SQLite and reports `local_sqlite` in `/api/health`.
- `NOTIFICATION_WEBHOOK_URL` (optional): Webhook endpoint for external alert delivery.

---

## Local Setup & Running

### 1. Backend (FastAPI + Python 3.12)

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

API docs available at `http://localhost:8000/docs`.

### 2. Frontend (Next.js)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

### 3. Running Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

```powershell
cd frontend
npm run build
```

---

## API Endpoints Summary

- `GET /api/health` - Backend, database mode, AI mode, and notification provider status
- `GET /api/incidents`, `POST /api/incidents`, `GET /api/incidents/{id}`, `PATCH /api/incidents/{id}`
- `GET /api/tasks`, `POST /api/tasks`, `PATCH /api/tasks/{id}`
- `GET /api/agents`, `GET /api/personnel`
- `GET /api/analytics/overview`
- `GET /api/activity`, `GET /api/notifications`
- `GET /api/executions`, `GET /api/executions/{id}`, `POST /api/executions/{id}/approve`, `POST /api/executions/{id}/reject`
- `POST /api/voice/process`
- `GET /api/settings`, `PATCH /api/settings`, `POST /api/demo/reset`
- `WS /ws/events` - Real-time dashboard and execution updates
- `WS /ws/voice/live` - Bidirectional Gemini Live voice proxy

---

## Production Deployment (Vercel + Render)

- **Frontend (Vercel)**: Import repository with **Root Directory** = `frontend` and set `NEXT_PUBLIC_API_BASE_URL=https://omnipilot-ai.onrender.com` and `NEXT_PUBLIC_WS_BASE_URL=wss://omnipilot-ai.onrender.com` -> Live at `https://omnipilot-voice.vercel.app`.
- **Backend (Render)**: Deploy via [render.yaml](render.yaml) (Docker web service on `backend/`, health check `/api/health`, automatic `*.vercel.app` CORS regex) -> Live at `https://omnipilot-ai.onrender.com`.

---

## Docker & Cloud Run Deployment

1. Build & run locally with Docker Compose:
   ```bash
   docker compose up --build
   ```
2. Deploy backend to Google Cloud Run:
   ```bash
   gcloud run deploy omnipilot-backend \
     --source ./backend \
     --region us-central1 \
     --allow-unauthenticated \
     --set-env-vars DATA_BACKEND=firestore,GOOGLE_CLOUD_PROJECT=YOUR_PROJECT_ID
   ```
3. Deploy Firestore security rules & indexes:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
