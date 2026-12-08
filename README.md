# Al-Research-Assistant

**Al-Research-Assistant** is an autonomous AI research assistant, document intelligence workspace, and collaborative Meet Room platform powered by multi-provider LLM routing (`Gemini`, `Ollama`, `OpenAI`), hybrid BM25 + dense vector retrieval, epistemic verification, and WebRTC voice collaboration.

---

## Project Structure

```text
Al-Research-Assistant/
├── backend/                     # FastAPI AI Research & Meet Server
│   ├── app/
│   │   ├── agent/               # Autonomous research pipeline & planner
│   │   ├── ai/                  # Multi-LLM router, prompts & structured schemas
│   │   ├── api/                 # Research, Rooms, Docs, Collections, Exports, Auth & Admin APIs
│   │   ├── core/                # Strict Bearer JWT auth, RBAC, SSRF guard & sanitizer
│   │   ├── db/                  # Async SQLAlchemy engine & ORM models
│   │   ├── docs/                # PDF/DOCX/PPTX/CSV/XLSX/OCR parsers & chunk RAG
│   │   ├── export/              # PDF, DOCX, Markdown, PPTX, BibTeX & APA exporters
│   │   ├── models/              # Legacy incident compatibility models
│   │   ├── search/              # Hybrid ranker, web search, arXiv/OpenAlex & crawler
│   │   ├── config.py            # Environment settings
│   │   └── main.py              # FastAPI app entry point
│   ├── tests/                   # End-to-end & adversarial chaos test suites
│   ├── .env.example
│   └── requirements.txt
├── frontend-v2/                 # Next.js 14 Research Observatory & Meet UI
│   └── src/
│       ├── app/                 # Auth-gated Observatory (/), shared read-only links (/shared/[slug])
│       ├── components/          # LandingShowcase, AuthModal, ParticleOrb, research panels & MeetRoom
│       ├── context/             # Firebase AuthContext
│       ├── lib/                 # Backend API client & Firebase init
│       ├── shaders/             # WebGL particle accretion disk shaders
│       └── types/               # Research TypeScript definitions
└── extension-v2/                # Companion Chrome extension for web clipping & YouTube summarization
```

---

## Quick Start

### 1. Start Backend (`http://localhost:8000`)

```powershell
cd backend
py -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Start Frontend (`http://localhost:3000`)

```powershell
cd frontend-v2
pnpm dev
```

*(If you run `pnpm build` first, remove `frontend-v2/.next` before starting `pnpm dev`.)*

---

## Verification & Tests

**Backend tests** (requires `backend/.env` configured; tests run end-to-end with Bearer JWT verification, SSRF checks, document RAG, exports & Meet Rooms):

```powershell
cd backend
py tests/test_hardest_chaos.py
py tests/test_research_suite.py
```

**Frontend typecheck, lint & production build:**

```powershell
cd frontend-v2
npx tsc --noEmit
pnpm lint
pnpm build
```
