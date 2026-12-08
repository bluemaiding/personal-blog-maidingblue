import importlib.util
import json
import os
import tempfile
import time
import urllib.request
from pathlib import Path
from tkinter import Tk

MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "notes_gui.py"
SPEC = importlib.util.spec_from_file_location("notes_gui", MODULE_PATH)
notes_gui = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(notes_gui)

BASE = os.environ.get("BLOG_URL", "http://127.0.0.1:3000").rstrip("/")
PASSWORD = "local-only-admin"
CONTENT = f"GUI 完整测试 {time.time()}"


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
    with tempfile.TemporaryDirectory() as directory:
        credential_path = Path(directory) / "credential.txt"
        root = Tk()
        app = notes_gui.NotesApp(root, credential_path=credential_path)
        app.server.set(BASE)
        app.password.set(PASSWORD)
        app.noted_on.set("2026-12-06")
        app.noted_time.set("18:30")
        app.mood.set("")
        app.content.insert("1.0", CONTENT)
        deadline = time.time() + 20

        def check_result():
            nonlocal note_id
            if time.time() > deadline:
                root.destroy()
                raise AssertionError("GUI publishing timed out")
            if app.status.get().startswith("已经贴到便签墙"):
                assert "本机凭据保存失败" not in app.status.get()
                raw = credential_path.read_text(encoding="ascii")
                assert PASSWORD not in raw
                assert notes_gui.load_credential(credential_path) == PASSWORD
                with urllib.request.urlopen(f"{BASE}/api/notes?limit=100&offset=0", timeout=20) as response:
                    notes = json.loads(response.read().decode())["notes"]
                published = next(note for note in notes if note["content"] == CONTENT)
                note_id = published["id"]
                assert published["mood"] == ""
                root.destroy()
                return
            root.after(50, check_result)

        root.after(50, app.publish)
        root.after(100, check_result)
        root.mainloop()
        assert note_id
        delete_note(note_id)

        second_root = Tk()
        second_app = notes_gui.NotesApp(second_root, credential_path=credential_path)
        assert second_app.password.get() == PASSWORD
        assert "无需再次输入密码" in second_app.status.get()
        second_app.close()
        print("PASS full GUI publish, empty mood, DPAPI ciphertext and automatic credential reuse")


if __name__ == "__main__":
    main()
