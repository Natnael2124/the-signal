"""
The Signal – Backend API
FastAPI server that uses Gemini to extract strict problem specs.
"""

import asyncio
import json
import os
import re
import sys
import tempfile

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
    """Request model for the text summarization endpoint."""
    raw_text: str = Field(..., min_length=10, description="Raw problem text from DOM")


class ProblemSpec(BaseModel):
    """Response model containing the fully extracted problem specification."""
    goal: str = Field(..., description="Explain the objective using a first-principles approach")
    mental_model: str = Field(..., description='Identify the core abstraction')
    requirements: list[str] = Field(..., description="List the logical 'rules' of the problem that must be satisfied, not the steps to solve it")
    input_spec: list[str] = Field(
        ..., description='Describe Input in terms of data structures and constraints'
    )
    output_spec: str = Field(
        ..., description='Describe Output in terms of data structures and constraints'
    )
    constraints: list[str] = Field(
        ..., description='Describe constraints'
    )


class ExecuteRequest(BaseModel):
    """Request model for the code execution endpoint."""
    code: str = Field(..., description="Python source code to execute")
    input_data: str = Field("", description="Standard input for the executed code")


class ExecuteResponse(BaseModel):
    """Response model for the code execution endpoint."""
    stdout: str = Field(..., description="Standard output from execution")
    stderr: str = Field(..., description="Standard error from execution")
    exit_code: int = Field(..., description="Exit code of the process")
    timeout: bool = Field(False, description="True if the process exceeded the time limit")


# ── Gemini Configuration ──

SYSTEM_PROMPT = (
    "Role: Technical Problem Translator.\n"
    "Constraint: DO NOT suggest specific algorithms (no mentions of BFS, DFS, DP, or Dijkstra).\n"
    "Objective: Translate the story-based problem into a formal mathematical and technical specification.\n"
    "Goal: Explain the objective using a first-principles approach (What is the system trying to achieve?).\n"
    "Mental Model: Define the problem type (e.g., 'Optimization on a Grid' or 'Sequence Transformation') without giving away the solution method.\n"
    "Problem Constraints & Requirements: List the logical 'rules' of the problem that must be satisfied, not the steps to solve it.\n"
    "Input/Output: Describe these in terms of their data structures and constraints (e.g., \"A 1D array of integers where $N \\leq 10^5$\").\n"
    "Format: Ensure the output uses Markdown for the Problem Constraints & Requirements to make them highly readable in the sidebar."
)

JSON_SCHEMA_INSTRUCTION = (
    "\n\nRespond ONLY with a valid JSON object matching this exact schema — no markdown block around the json, "
    "no explanation:\n"
    "{\n"
    '  "goal": "<string>",\n'
    '  "mental_model": "<string>",\n'
    '  "requirements": ["<markdown string>", ...],\n'
    '  "input_spec": ["<string>", ...],\n'
    '  "output_spec": "<string>",\n'
    '  "constraints": ["<string>", ...]\n'
    "}"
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
    return genai.Client(api_key=_get_api_key(), http_options={'api_version': 'v1beta'})


def _extract_json_from_response(text: str) -> dict:
    """Parse JSON from model response, handling possible markdown fences."""
    cleaned = text.replace('```json', '').replace('```', '').strip()

    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if match:
        cleaned = match.group(0)

    return json.loads(cleaned)


async def call_gemini(raw_text: str) -> ProblemSpec:
    """Send raw problem text to Gemini and return a validated ProblemSpec."""
    client = _build_client()
    model_name = os.getenv("GEMINI_MODEL", "models/gemini-2.5-flash")

    prompt = (
        f"Extract the problem spec from the following text:\n\n"
        f"{raw_text}{JSON_SCHEMA_INSTRUCTION}"
    )

    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=types.GenerateContentConfig(
            temperature=0.0,
            top_p=1.0,
            system_instruction=SYSTEM_PROMPT,
            safety_settings=[
                types.SafetySetting(category="HARM_CATEGORY_HATE_SPEECH", threshold="OFF"),
                types.SafetySetting(category="HARM_CATEGORY_HARASSMENT", threshold="OFF"),
                types.SafetySetting(category="HARM_CATEGORY_DANGEROUS_CONTENT", threshold="OFF"),
                types.SafetySetting(category="HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold="OFF"),
            ]
        ),
    )

    if not response.text:
        raise ValueError("Gemini returned an empty response.")

    parsed = _extract_json_from_response(response.text)
    return ProblemSpec(**parsed)


async def execute_python_code(code: str, input_data: str, timeout_seconds: float = 5.0) -> dict:
    """Executes Python code in a separate process."""
    with tempfile.NamedTemporaryFile(mode='w', suffix='.py', delete=False, encoding='utf-8') as f:
        f.write(code)
        temp_path = f.name
    
    try:
        process = await asyncio.create_subprocess_exec(
            sys.executable, temp_path,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE
        )
        
        try:
            stdout_bytes, stderr_bytes = await asyncio.wait_for(
                process.communicate(input=input_data.encode('utf-8')),
                timeout=timeout_seconds
            )
            return {
                "stdout": stdout_bytes.decode('utf-8', errors='replace'),
                "stderr": stderr_bytes.decode('utf-8', errors='replace'),
                "exit_code": process.returncode,
                "timeout": False
            }
        except asyncio.TimeoutError:
            process.kill()
            return {
                "stdout": "",
                "stderr": "Execution timed out.",
                "exit_code": -1,
                "timeout": True
            }
    finally:
        try:
            os.remove(temp_path)
        except OSError:
            pass


# ── FastAPI App ──


def create_app() -> FastAPI:
    """Factory function to create and configure the FastAPI application."""

    app = FastAPI(
        title="The Signal",
        description="Strict problem spec extractor for competitive programming",
        version="1.0.0",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["POST", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.post("/summarize", response_model=ProblemSpec)
    async def summarize(request: SummarizeRequest) -> ProblemSpec:
        """Extract a strict problem spec from raw problem text."""
        try:
            spec = await call_gemini(request.raw_text)
            return spec
        except json.JSONDecodeError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Failed to parse model output as JSON: {exc}",
            ) from exc
        except ValueError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Unexpected error: {exc}",
            ) from exc

    @app.post("/execute", response_model=ExecuteResponse)
    async def execute_code(request: ExecuteRequest) -> ExecuteResponse:
        """Execute Python code locally and return the output."""
        try:
            result = await execute_python_code(request.code, request.input_data)
            return ExecuteResponse(**result)
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Execution error: {exc}",
            ) from exc

    @app.get("/health")
    async def health() -> dict:
        return {"status": "ok", "service": "the-signal"}

    return app

api_app = create_app()
