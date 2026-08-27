"""Focused regression tests for the Gemini response boundary."""

import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import main


SAMPLE_SPEC = {
    "goal": "Return the value requested by the statement.",
    "mental_model": "State transformation.",
    "definitions": ["Valid move: a move that meets the stated rule."],
    "requirements": ["Apply only valid moves."],
    "input_spec": ["An integer n."],
    "output_spec": "The requested value.",
    "constraints": ["n >= 1."],
    "watch_out_for": ["The statement's special case applies before the general rule."],
}


class FakeModels:
    def __init__(self) -> None:
        self.kwargs = None

    def generate_content(self, **kwargs):
        self.kwargs = kwargs
        return SimpleNamespace(parsed=SAMPLE_SPEC)


class GeminiBoundaryTests(unittest.TestCase):
    def test_call_uses_structured_output_and_returns_pydantic_model(self) -> None:
        models = FakeModels()
        client = SimpleNamespace(models=models)

        with patch.object(main, "_build_client", return_value=client):
            spec = asyncio.run(main.call_gemini("A minimal problem statement with enough text."))

        self.assertIsInstance(spec, main.ProblemSpec)
        self.assertEqual(spec.definitions, SAMPLE_SPEC["definitions"])
        self.assertEqual(models.kwargs["config"].response_mime_type, "application/json")

    def test_response_requires_a_structured_payload(self) -> None:
        with self.assertRaisesRegex(ValueError, "structured problem specification"):
            main._problem_spec_from_response(SimpleNamespace(parsed=None))

    def test_watch_out_for_is_optional_for_backward_compatibility(self) -> None:
        legacy_spec = {key: value for key, value in SAMPLE_SPEC.items() if key != "watch_out_for"}
        self.assertEqual(main.ProblemSpec.model_validate(legacy_spec).watch_out_for, [])

    def test_legacy_model_prefix_is_normalized(self) -> None:
        self.assertEqual(main._normalize_model_name("models/gemini-2.5-flash"), "gemini-2.5-flash")

    def test_provider_error_messages_are_actionable(self) -> None:
        self.assertIn("API key", main._provider_error_detail(SimpleNamespace(code=403)))
        self.assertIn("quota", main._provider_error_detail(SimpleNamespace(code=429)))

    def test_prompt_preserves_a_helpful_mental_picture_without_hints(self) -> None:
        self.assertIn("Keep the smallest amount of story", main.SYSTEM_PROMPT)
        self.assertIn("DO NOT suggest algorithms", main.SYSTEM_PROMPT)
        self.assertIn("plain-English walkthrough", main.SYSTEM_PROMPT)
        self.assertIn("watch_out_for", main.SYSTEM_PROMPT)


if __name__ == "__main__":
    unittest.main()
