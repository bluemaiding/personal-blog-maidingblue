import importlib.util
import json
import os
import urllib.request
from datetime import datetime
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "notes_gui.py"
SPEC = importlib.util.spec_from_file_location("notes_gui", MODULE_PATH)
notes_gui = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(notes_gui)

BASE = os.environ.get("BLOG_URL", "http://127.0.0.1:3000").rstrip("/")
PASSWORD = os.environ.get("TEST_ADMIN_TOKEN", "local-only-admin")
MARKER = f"GUI API 测试 {datetime.now().timestamp()}"


def delete_note(note_id):
    request = urllib.request.Request(
        f"{BASE}/api/admin/notes/{note_id}",
        method="DELETE",
        headers={"Authorization": f"Bearer {PASSWORD}", "Origin": BASE},
    )
    with urllib.request.urlopen(request, timeout=20):
        pass


def main():
    note_id = None
    try:
        base, payload = notes_gui.validate_note_form(
            BASE, PASSWORD, "2026-12-06", "18:30", "", MARKER,
        )
        result = notes_gui.publish_note(base, PASSWORD, payload)
        note_id = result["note"]["id"]
        with urllib.request.urlopen(f"{BASE}/api/notes?limit=100&offset=0", timeout=20) as response:
            notes = json.loads(response.read().decode())["notes"]
        published = next(note for note in notes if note["id"] == note_id)
        assert published["content"] == MARKER
        assert published["notedTime"] == "18:30"
        assert published["mood"] == ""
        print("PASS GUI publisher accepts an empty mood with date, time and content")
    finally:
        if note_id:
            delete_note(note_id)
            print("PASS GUI API test note cleaned up")


if __name__ == "__main__":
    main()
