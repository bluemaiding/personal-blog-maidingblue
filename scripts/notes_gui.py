from __future__ import annotations

import json
import os
import re
import sys
import threading
import urllib.error
import urllib.request
import webbrowser
from datetime import datetime
from pathlib import Path
from tkinter import Tk, Text, StringVar
from tkinter import ttk
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
from windows_credential import CredentialError, load_credential, save_credential

SERVERS = (
    "https://blog.bluemaiding.workers.dev",
    "https://website-latest.bluemaiding.workers.dev",
)


class PublishError(Exception):
    pass


def validate_note_form(base_url, password, noted_on, noted_time, mood, content):
    base_url = base_url.strip().rstrip("/")
    parsed = urlparse(base_url)
    local_http = parsed.scheme == "http" and parsed.hostname in {"127.0.0.1", "localhost"}
    if parsed.scheme != "https" and not local_http:
        raise ValueError("服务器地址必须使用 HTTPS。")
    if not parsed.netloc:
        raise ValueError("请填写有效的服务器地址。")
    if not password:
        raise ValueError("请输入管理密码。")
    try:
        noted_on = datetime.strptime(noted_on.strip(), "%Y-%m-%d").date().isoformat()
    except ValueError as error:
        raise ValueError("日期格式应为 YYYY-MM-DD，并且要是有效日期。") from error
    noted_time = noted_time.strip()
    if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", noted_time):
        raise ValueError("时间格式应为 HH:MM，例如 18:30。")
    mood = mood.strip()
    content = content.strip()
    if len(mood) > 12:
        raise ValueError("心情最多 12 个字符。")
    if not content:
        raise ValueError("碎碎念内容不能为空。")
    if len(content) > 500:
        raise ValueError("碎碎念最多 500 个字符。")
    return base_url, {
        "notedOn": noted_on,
        "notedTime": noted_time,
        "mood": mood,
        "content": content,
    }


def publish_note(base_url, password, payload, timeout=20):
    request = urllib.request.Request(
        base_url.rstrip("/") + "/api/admin/notes",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {password}",
            "Origin": base_url.rstrip("/"),
            "User-Agent": "BluemaidingNotesGUI/1.0",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        try:
            detail = json.loads(error.read().decode("utf-8"))
            message = detail.get("error") or f"服务器返回 HTTP {error.code}"
        except (ValueError, UnicodeDecodeError):
            message = f"服务器返回 HTTP {error.code}"
        raise PublishError(message) from error
    except urllib.error.URLError as error:
        raise PublishError(f"无法连接博客服务器：{error.reason}") from error
    except TimeoutError as error:
        raise PublishError("发布超时，请检查网络后重试。") from error


class NotesApp:
    BG = "#e5efdb"
    PAPER = "#fffdf7"
    INK = "#234f78"
    MUTED = "#4c6a83"
    BLUE = "#2e6394"
    APRICOT = "#f8dcc3"

    def __init__(self, root, credential_path=None):
        self.root = root
        root.title("碎碎念 · 便签投递")
        root.configure(bg=self.BG)
        root.minsize(570, 720)
        self.server = StringVar(value=os.environ.get("BLOG_NOTES_URL", SERVERS[0]))
        self.password = StringVar()
        self.credential_path = Path(credential_path) if credential_path else Path(__file__).resolve().parents[1] / ".publisher-state" / "notes-admin-credential.txt"
        initial_status = "写好后点击“贴到便签墙”，内容会立即公开。"
        try:
            saved_password = load_credential(self.credential_path)
            if saved_password:
                self.password.set(saved_password)
                initial_status = "已使用本机保存的管理凭据，无需再次输入密码。"
        except CredentialError as error:
            initial_status = str(error)
        self.noted_on = StringVar(value=datetime.now().strftime("%Y-%m-%d"))
        self.noted_time = StringVar(value=datetime.now().strftime("%H:%M"))
        self.mood = StringVar()
        self.status = StringVar(value=initial_status)
        self.configure_styles()
        self.build_ui()
        self.center_window()
        root.protocol("WM_DELETE_WINDOW", self.close)

    def configure_styles(self):
        style = ttk.Style(self.root)
        style.theme_use("clam")
        style.configure("TFrame", background=self.BG)
        style.configure("Card.TFrame", background=self.PAPER)
        style.configure("TLabel", background=self.BG, foreground=self.INK, font=("Microsoft YaHei UI", 10))
        style.configure("Card.TLabel", background=self.PAPER, foreground=self.INK, font=("Microsoft YaHei UI", 10))
        style.configure("Hint.Card.TLabel", background=self.PAPER, foreground=self.MUTED, font=("Microsoft YaHei UI", 9))
        style.configure("Title.TLabel", background=self.BG, foreground=self.INK, font=("Microsoft YaHei UI", 22, "bold"))
        style.configure("Subtitle.TLabel", background=self.BG, foreground=self.MUTED, font=("Microsoft YaHei UI", 10))
        style.configure("TEntry", padding=7, fieldbackground="#f4f7ef", foreground=self.INK)
        style.configure("TCombobox", padding=6, fieldbackground="#f4f7ef", foreground=self.INK)
        style.configure("Accent.TButton", padding=(16, 10), background=self.BLUE, foreground="white", font=("Microsoft YaHei UI", 10, "bold"))
        style.map("Accent.TButton", background=[("active", "#194b77")])
        style.configure("Plain.TButton", padding=(12, 9), background=self.APRICOT, foreground=self.INK)
        style.configure("Status.TLabel", background=self.BG, foreground=self.MUTED, font=("Microsoft YaHei UI", 9))

    def build_ui(self):
        outer = ttk.Frame(self.root, padding=(24, 18))
        outer.pack(fill="both", expand=True)
        ttk.Label(outer, text="碎碎念", style="Title.TLabel").pack(anchor="w")
        ttk.Label(outer, text="把这一刻贴到你的线上便签墙。", style="Subtitle.TLabel").pack(anchor="w", pady=(5, 12))

        card = ttk.Frame(outer, style="Card.TFrame", padding=18)
        card.pack(fill="both", expand=True)
        ttk.Label(card, text="服务器", style="Card.TLabel").pack(anchor="w")
        ttk.Combobox(card, textvariable=self.server, values=SERVERS).pack(fill="x", pady=(6, 9))
        ttk.Label(card, text="管理密码（首次输入一次，之后由本机自动使用）", style="Card.TLabel").pack(anchor="w")
        password_entry = ttk.Entry(card, textvariable=self.password, show="•")
        password_entry.pack(fill="x", pady=(6, 9))

        row = ttk.Frame(card, style="Card.TFrame")
        row.pack(fill="x")
        date_box = ttk.Frame(row, style="Card.TFrame")
        date_box.pack(side="left", fill="x", expand=True)
        ttk.Label(date_box, text="日期", style="Card.TLabel").pack(anchor="w")
        ttk.Entry(date_box, textvariable=self.noted_on, width=14).pack(fill="x", pady=(6, 0), padx=(0, 8))
        time_box = ttk.Frame(row, style="Card.TFrame")
        time_box.pack(side="left", fill="x", expand=True)
        ttk.Label(time_box, text="时间", style="Card.TLabel").pack(anchor="w")
        ttk.Entry(time_box, textvariable=self.noted_time, width=10).pack(fill="x", pady=(6, 0), padx=(0, 8))
        ttk.Button(row, text="现在", style="Plain.TButton", command=self.set_now).pack(side="left", pady=(22, 0))

        ttk.Label(card, text="心情（选填）", style="Card.TLabel").pack(anchor="w", pady=(10, 0))
        ttk.Combobox(card, textvariable=self.mood, values=("平静", "开心", "疲惫", "兴奋", "低落", "若有所思")).pack(fill="x", pady=(6, 9))
        heading = ttk.Frame(card, style="Card.TFrame")
        heading.pack(fill="x")
        ttk.Label(heading, text="碎碎念内容", style="Card.TLabel").pack(side="left")
        self.counter = ttk.Label(heading, text="0 / 500", style="Hint.Card.TLabel")
        self.counter.pack(side="right")
        self.content = Text(card, height=7, wrap="word", undo=True, bg="#f4f7ef", fg=self.INK,
                            insertbackground=self.INK, relief="solid", bd=1, padx=10, pady=10,
                            font=("Microsoft YaHei UI", 11))
        self.content.pack(fill="both", expand=True, pady=(6, 6))
        self.content.bind("<<Modified>>", self.update_counter)
        ttk.Label(card, text="发布后任何人都能看到，请勿填写密码或隐私信息。", style="Hint.Card.TLabel").pack(anchor="w")

        buttons = ttk.Frame(outer)
        buttons.pack(fill="x", pady=(12, 6))
        self.publish_button = ttk.Button(buttons, text="贴到便签墙", style="Accent.TButton", command=self.publish)
        self.publish_button.pack(side="left")
        ttk.Button(buttons, text="打开便签墙", style="Plain.TButton", command=self.open_wall).pack(side="left", padx=(10, 0))
        ttk.Label(outer, textvariable=self.status, style="Status.TLabel", wraplength=520).pack(fill="x", pady=(4, 0))
        password_entry.focus_set()

    def center_window(self):
        self.root.update_idletasks()
        width, height = 620, 760
        x = max(0, (self.root.winfo_screenwidth() - width) // 2)
        y = max(0, (self.root.winfo_screenheight() - height) // 2)
        self.root.geometry(f"{width}x{height}+{x}+{y}")

    def update_counter(self, _event=None):
        if self.content.edit_modified():
            self.counter.configure(text=f"{len(self.content.get('1.0', 'end-1c'))} / 500")
            self.content.edit_modified(False)

    def set_now(self):
        now = datetime.now()
        self.noted_on.set(now.strftime("%Y-%m-%d"))
        self.noted_time.set(now.strftime("%H:%M"))

    def open_wall(self):
        base = self.server.get().strip().rstrip("/")
        if base:
            webbrowser.open(base + "/notes.html")

    def publish(self):
        try:
            base, payload = validate_note_form(
                self.server.get(), self.password.get(), self.noted_on.get(), self.noted_time.get(),
                self.mood.get(), self.content.get("1.0", "end-1c"),
            )
        except ValueError as error:
            self.status.set(str(error))
            return
        self.publish_button.state(["disabled"])
        self.status.set("正在发布到线上便签墙…")
        password = self.password.get()

        def worker():
            try:
                publish_note(base, password, payload)
            except PublishError as error:
                self.root.after(0, lambda: self.finish(False, str(error)))
            except Exception:
                self.root.after(0, lambda: self.finish(False, "发布失败，请检查网络和服务器地址后重试。"))
            else:
                warning = ""
                try:
                    save_credential(password, self.credential_path)
                except CredentialError:
                    warning = " 但本机凭据保存失败，下次请重新输入密码。"
                self.root.after(0, lambda: self.finish(True, "已经贴到便签墙，线上页面现在就能看到。" + warning))

        threading.Thread(target=worker, daemon=True).start()

    def finish(self, success, message):
        self.publish_button.state(["!disabled"])
        self.status.set(message)
        if success:
            self.content.delete("1.0", "end")
            self.counter.configure(text="0 / 500")
            self.mood.set("")
            self.set_now()

    def close(self):
        self.password.set("")
        self.root.destroy()


def main():
    root = Tk()
    NotesApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()
