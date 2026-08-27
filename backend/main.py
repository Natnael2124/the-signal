"""
The Signal – Backend API
FastAPI server that uses Gemini to create helpful problem clarity guides.
"""

import asyncio
import os
import time

from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from google import genai
from google.genai import types

# Define the absolute path to the .env file in the current directory
env_path = Path(__file__).parent / ".env"

# Force load with override
loaded = load_dotenv(dotenv_path=env_path, override=True)

# Debugging logs (Crucial)
print(f"DEBUG: Looking for .env at: {env_path}")
print(f"DEBUG: .env exists: {env_path.exists()}")
print(f"DEBUG: Load status: {loaded}")
print(f"DEBUG: API Key Loaded: {'Yes' if os.getenv('GEMINI_API_KEY') else 'No'}")

# ── Pydantic Models ──


class SummarizeRequest(BaseModel):
    """Request model containing problem text captured from the current page."""
    raw_text: str = Field(..., min_length=10, description="Raw problem text from DOM")



class ProblemSpec(BaseModel):
    """A concise, plain-English guide to understanding a problem statement."""
    goal: str = Field(..., description="A simple sentence explaining exactly what the solver must produce.")
    mental_model: str = Field(..., description="A short plain-English picture of the scenario and task, without solution hints.")
    definitions: list[str] = Field(
        default_factory=list,
        description="Problem-specific terms and rules, each in plain language as 'Term: definition'."
    )
    requirements: list[str] = Field(..., description="The important rules, written in clear everyday language.")
    input_spec: list[str] = Field(
        ..., description='Input in terms of data structures and constraints'
    )
    output_spec: str = Field(
        ..., description='Output in terms of data structures and constraints'
    )
    constraints: list[str] = Field(
        ..., description='Numeric and structural constraints'
    )
    watch_out_for: list[str] = Field(
        default_factory=list,
        description="Up to three easy-to-miss conditions stated explicitly in the problem; never inferred solution advice."
    )



# ── Gemini Configuration ──

SYSTEM_PROMPT = (
    "Role: A sharp, friendly competitive-programming clarity editor.\n"
    "Constraint: DO NOT suggest algorithms, data structures, complexity targets, or solution steps. "
    "Never mention BFS, DFS, DP, Dijkstra, greedy, binary search, or similar techniques.\n\n"
    "Objective: Turn the original statement into a compact clarity guide that is easier to read without changing its meaning. "
    "Keep the smallest amount of story, examples, and everyday language that gives the solver a useful mental picture. "
    "Remove only flavour that has no effect on the task; do not flatten a meaningful scenario into equations.\n\n"
    "WRITING RULES:\n"
    "1. Write for a problem solver who wants to understand the task quickly, not read a formal specification. "
    "Prefer short, ordinary sentences and concrete nouns.\n"
    "2. Keep every condition, exception, input detail, and output requirement that can affect a correct answer. "
    "Use a formula only when words would become ambiguous.\n"
    "3. Preserve story details when they explain what objects represent or why a rule exists. "
    "Remove names, events, and decoration only when they do not help the reader picture the task.\n"
    "4. The 'definitions' field is ONLY for terms or rules invented by this problem. Include terms such as "
    "'Beautiful Array', 'Valid Move', or a custom operation. Do NOT define generic terms such as graph, tree, "
    "array, vertex, permutation, subsequence, GCD, or standard algorithm names. Use [] when there are none.\n"
    "5. When the problem defines a valid state, move, or structure, explain it once in definitions and restate "
    "its practical effect in requirements.\n"
    "6. Use plain text only: no Markdown, HTML, LaTeX, or backslash characters. Use <=, >=, !=, *, and 10^5.\n\n"
    "7. Do not repeat the same fact across fields. Do not add an insight, edge case, or interpretation that is not explicit "
    "in the statement.\n\n"
    "FIELDS:\n"
    "- goal: One short, direct sentence starting with an action, such as 'Find...' or 'Decide whether...'.\n"
    "- mental_model: Exactly 2 or 3 short sentences: a plain-English walkthrough of what the objects represent, what happens to them, "
    "and what the solver is being asked to determine. Keep helpful context from the original story.\n"
    "- definitions: Problem-specific terms in the format 'Term: simple explanation'.\n"
    "- requirements: The rules that matter for a correct answer. Make each item a readable sentence, not a symbolic law.\n"
    "- input_spec: Describe what the solver receives in natural language.\n"
    "- output_spec: Describe exactly what to return or print in natural language.\n"
    "- constraints: Keep only meaningful size limits, bounds, and structural restrictions.\n"
    "- watch_out_for: At most 3 statement-derived details a reader could easily overlook: order of events, strict vs inclusive wording, "
    "special cases, or endpoint behavior. These are reminders of explicit rules only, never solution hints. Use [] when none stand out."
)

def _get_api_key() -> str:
    """Retrieve the Gemini API key from environment."""
    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key or api_key == "your_key_here" or api_key == "your_gemini_api_key_here":
        raise RuntimeError(
            "GEMINI_API_KEY is not set. "
            "Copy .env.example to .env and add your key."
        )
    return api_key


def _build_client() -> genai.Client:
    """Build a Gemini Client with the API key from environment."""
    return genai.Client(api_key=_get_api_key(), http_options={"api_version": "v1beta"})


def _normalize_model_name(model_name: str) -> str:
    """Accept the old `models/...` form while using the SDK's canonical ID."""
    return model_name.strip().removeprefix("models/")


def _problem_spec_from_response(response: object) -> ProblemSpec:
    """Validate Gemini's schema-constrained response without reparsing model text."""
    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, ProblemSpec):
        return parsed
    if isinstance(parsed, dict):
        return ProblemSpec.model_validate(parsed)
    raise ValueError("Gemini returned no structured problem specification.")


async def call_gemini(raw_text: str) -> ProblemSpec:
    """Send raw problem text to Gemini and return a validated ProblemSpec."""
    client = _build_client()
    model_name = _normalize_model_name(os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))

    prompt = (
        f"Extract the problem spec from the following text:\n\n"
        f"{raw_text}"
    )

    start_time = time.time()
    response = await asyncio.to_thread(
        client.models.generate_content,
        model=model_name,
        contents=prompt,
        config=types.GenerateContentConfig(
            temperature=0.0,
            top_p=1.0,
            response_mime_type="application/json",
            response_schema=ProblemSpec,
            system_instruction=SYSTEM_PROMPT,
            safety_settings=[
                types.SafetySetting(category="HARM_CATEGORY_HATE_SPEECH", threshold="OFF"),
                types.SafetySetting(category="HARM_CATEGORY_HARASSMENT", threshold="OFF"),
                types.SafetySetting(category="HARM_CATEGORY_DANGEROUS_CONTENT", threshold="OFF"),
                types.SafetySetting(category="HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold="OFF"),
            ],
        ),
    )
    elapsed = time.time() - start_time
    print(f"Gemini latency: {elapsed:.2f}s")

    return _problem_spec_from_response(response)


def _provider_error_detail(exc: Exception) -> str:
    """Turn provider failures into concise, actionable errors for the extension."""
    status = getattr(exc, "code", None)
    if status in {401, 403}:
        return "Gemini rejected the configured API key. Check or replace GEMINI_API_KEY in backend/.env."
    if status == 404:
        return "The configured Gemini model is unavailable. Set GEMINI_MODEL to gemini-2.5-flash in backend/.env."
    if status == 429:
        return "Gemini rate limit or quota reached. Check the API project and try again later."
    return "Gemini could not produce a valid problem specification. Try the refresh button once."



# ── FastAPI App ──


def create_app() -> FastAPI:
    """Factory function to create and configure the FastAPI application."""

    app = FastAPI(
        title="The Signal",
        description="Hint-free problem clarity guide for competitive programming",
        version="3.0.0",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["POST", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.post("/summarize", response_model=ProblemSpec)
    async def summarize(request: SummarizeRequest) -> ProblemSpec:
        """Create a concise, hint-free clarity guide from raw problem text."""
        try:
            spec = await call_gemini(request.raw_text)
            return spec
        except ValueError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        except Exception as exc:
            print(f"[The Signal] Gemini error: {type(exc).__name__} (status={getattr(exc, 'code', 'unknown')})")
            raise HTTPException(
                status_code=502,
                detail=_provider_error_detail(exc),
            ) from exc

    @app.get("/health")
    async def health() -> dict:
        return {"status": "ok", "service": "the-signal"}

    return app

api_app = create_app()
