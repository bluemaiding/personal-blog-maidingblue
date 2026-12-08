import importlib.util
import io
import json
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import MagicMock, patch

MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "notes_gui.py"
SPEC = importlib.util.spec_from_file_location("notes_gui", MODULE_PATH)
notes_gui = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(notes_gui)

VALID = {
    "notedOn": "2026-12-06",
    "notedTime": "18:30",
    "mood": "平静",
    "content": "今天也值得记录。",
}


class ValidationTests(unittest.TestCase):
    def test_valid_form(self):
        base, payload = notes_gui.validate_note_form(
            notes_gui.SERVERS[0], "test-only-password", "2026-12-06", "18:30", " 平静 ", " 今天也值得记录。 ",
        )
        self.assertEqual(base, notes_gui.SERVERS[0])
        self.assertEqual(payload, VALID)

    def test_empty_mood_is_allowed(self):
        _, payload = notes_gui.validate_note_form(
            notes_gui.SERVERS[0], "test-only-password", "2026-12-06", "18:30", "", "内容",
        )
        self.assertEqual(payload["mood"], "")

    def test_invalid_inputs(self):
        cases = [
            ("2026-02-30", "18:30", "平静", "内容"),
            ("2026-12-06", "25:00", "平静", "内容"),
            ("2026-12-06", "18:30", "平静", ""),
        ]
        for values in cases:
            with self.subTest(values=values), self.assertRaises(ValueError):
                notes_gui.validate_note_form(notes_gui.SERVERS[0], "test-only-password", *values)
        with self.assertRaises(ValueError):
            notes_gui.validate_note_form(notes_gui.SERVERS[0], "", "2026-12-06", "18:30", "平静", "内容")
        with self.assertRaises(ValueError):
            notes_gui.validate_note_form("http://public.example.com", "test-only-password", "2026-12-06", "18:30", "平静", "内容")


class PublishTests(unittest.TestCase):
    @patch("urllib.request.urlopen")
    def test_publish_request(self, urlopen):
        response = MagicMock()
        response.__enter__.return_value = response
        response.read.return_value = json.dumps({"note": {"id": "test-id"}}).encode()
        urlopen.return_value = response
        result = notes_gui.publish_note(notes_gui.SERVERS[0], "test-only-password", VALID)
        self.assertEqual(result["note"]["id"], "test-id")
        request = urlopen.call_args.args[0]
        self.assertEqual(request.full_url, notes_gui.SERVERS[0] + "/api/admin/notes")
        self.assertEqual(request.get_header("Authorization"), "Bearer test-only-password")
        self.assertEqual(json.loads(request.data.decode()), VALID)

    def test_http_error_is_readable_without_password(self):
        body = io.BytesIO(json.dumps({"error": "管理密码不正确。"}).encode())
        error = urllib.error.HTTPError(notes_gui.SERVERS[0], 401, "Unauthorized", {}, body)
        with patch("urllib.request.urlopen", side_effect=error):
            with self.assertRaises(notes_gui.PublishError) as caught:
                notes_gui.publish_note(notes_gui.SERVERS[0], "test-only-password", VALID)
        self.assertIn("管理密码不正确", str(caught.exception))
        self.assertNotIn("test-only-password", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
