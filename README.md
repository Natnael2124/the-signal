# ? The Signal

**Zero-hint clarity guides for competitive programming.**  
Turn LeetCode & Codeforces problem statements into concise, readable guides — just the task, the rules, and the limits. No algorithms, no spoilers.

---

## ?? Quick Install for Users (No Coding — 30 Seconds)

1. **Download** the latest `TheSignal-v1.0.0.zip` from [GitHub Releases](https://github.com/Natnael2124/the-signal/releases).
2. **Unzip** the file — you’ll get an `extension/` folder.
3. Open `chrome://extensions` (or `brave://extensions` / `edge://extensions`).
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked** ? select the extracted `extension/` folder.
6. Done! The **De-Fluff** button appears on LeetCode & Codeforces problem pages.

> The extension ships pre-configured to call a local backend at `http://localhost:8000`.  
> See **Backend Setup** below to run the API, or deploy it and update the URL in `extension/background.js`.

---

## ?? Backend Setup for Self-Hosters / Developers

### Prerequisites
- Python 3.10+
- A [Google Gemini API key](https://aistudio.google.com/apikey)

### Local Development
```bash
# 1. Clone & enter the backend
git clone https://github.com/Natnael2124/the-signal.git
cd the-signal/backend

# 2. Create & activate a virtual environment
python -m venv .venv
# Windows PowerShell:
. .venv/Scripts/Activate.ps1
# macOS/Linux:
source .venv/bin/activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Configure your API key
cp .env.example .env
# Edit .env and replace your_key_here with your actual GEMINI_API_KEY

# 5. Run the server
uvicorn main:api_app --reload
```
Verify at `http://localhost:8000/health` ? `{"status":"ok"}`.

### Pointing the Extension at Your Backend
- **Local**: Default (`http://localhost:8000/summarize`) works out of the box.
- **Deployed**: Edit `extension/background.js`, change `BACKEND_URL` to your HTTPS endpoint (e.g., `https://your-api.fly.dev/summarize`), then reload the extension.

### Running Tests
```bash
cd backend
python -m pytest test_main.py -v
```

---

## ?? Core Philosophy

| Principle | What It Means |
|-----------|---------------|
| **Strict extraction only** | Goal, inputs, outputs, mathematical bounds — nothing else. |
| **Zero clues, zero hints, zero spoilers** | No algorithm names (BFS, DP, greedy…), no complexity targets, no solution steps. |
| **Keep helpful context** | Story details that explain *what objects represent* or *why a rule exists* stay. Decorative fluff goes. |
| **Explicit over inferred** | `watch_out_for` surfaces only details *stated in the problem* (strict vs. inclusive bounds, order of events, special cases). Never inferred edge cases. |

---

## ? Key Features

- **Background Service Worker** — bypasses site CSPs for reliable API calls.
- **Schema-constrained Gemini responses** — Pydantic-validated `ProblemSpec`, no fragile JSON parsing.
- **Smart caching** — keyed by URL + statement hash, 30-day TTL, bounded storage (120 entries).
- **SPA-aware navigation** — detects problem changes on LeetCode/Codeforces without full reloads.
- **Refresh button** — force a fresh guide anytime.
- **Definitions section** — problem-specific terms only (e.g., "Beautiful Array"), never generic CS terms.

---

## ?? Tech Stack

- **Backend**: Python, FastAPI, Pydantic, Google Gemini SDK
- **Frontend**: Vanilla JS, CSS, Chrome Extension Manifest V3
- **Packaging**: `package_extension.py` ? `dist/TheSignal-v{version}.zip`
- **CI/CD**: GitHub Actions (`.github/workflows/release.yml`) auto-builds ZIP on tag push

---

## ?? Troubleshooting

| Symptom | Fix |
|---------|-----|
| "Cannot reach the local backend" | Start Uvicorn in `backend/` (see Backend Setup). Keep that terminal open. |
| "Gemini rejected the API key" | Generate a new key in [Google AI Studio](https://aistudio.google.com/apikey), update `backend/.env`, restart Uvicorn. |
| "Gemini quota reached" | Check project quota/billing in Google Cloud Console; retry later. |
| Extension shows stale data | Click the **? Refresh** button in the panel, or reload the extension at `chrome://extensions`. |
| Problem text not detected | Ensure you’re on a LeetCode `/problems/*` or Codeforces `/problemset/problem/*` page. |

---

## ?? License

MIT — see [LICENSE](LICENSE) (or add one).

---

**Star the repo** if The Signal helps you read problems faster.  
**Issues & PRs welcome** — especially for new platform extractors or prompt improvements.
