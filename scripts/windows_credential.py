"""Store the notes admin password using the current Windows user's DPAPI key."""
from __future__ import annotations

import base64
import binascii
import ctypes
from ctypes import wintypes
import os
from pathlib import Path


class CredentialError(Exception):
    pass


class DataBlob(ctypes.Structure):
    _fields_ = [
        ("cbData", wintypes.DWORD),
        ("pbData", ctypes.POINTER(ctypes.c_char)),
    ]


def _crypt(data: bytes, protect: bool) -> bytes:
    if os.name != "nt":
        raise CredentialError("Windows DPAPI is available only on Windows.")
    if not data:
        raise CredentialError("The credential is empty.")
    input_buffer = ctypes.create_string_buffer(data)
    input_blob = DataBlob(len(data), ctypes.cast(input_buffer, ctypes.POINTER(ctypes.c_char)))
    output_blob = DataBlob()
    function = ctypes.windll.crypt32.CryptProtectData if protect else ctypes.windll.crypt32.CryptUnprotectData
    ok = function(
        ctypes.byref(input_blob),
        None,
        None,
        None,
        None,
        1,  # CRYPTPROTECT_UI_FORBIDDEN: never open a system prompt.
        ctypes.byref(output_blob),
    )
    if not ok:
        raise CredentialError("Windows could not protect or unlock the local credential.")
    try:
        return ctypes.string_at(output_blob.pbData, output_blob.cbData)
    finally:
        local_free = ctypes.windll.kernel32.LocalFree
        local_free.argtypes = [ctypes.c_void_p]
        local_free(ctypes.cast(output_blob.pbData, ctypes.c_void_p))


def save_credential(password: str, file_path: str | Path) -> None:
    if not password:
        raise CredentialError("The admin password is empty.")
    encrypted = _crypt(password.encode("utf-8"), protect=True)
    path = Path(file_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(base64.b64encode(encrypted).decode("ascii"), encoding="ascii")


def load_credential(file_path: str | Path) -> str:
    path = Path(file_path)
    if not path.exists():
        return ""
    try:
        encrypted = base64.b64decode(path.read_text(encoding="ascii").strip(), validate=True)
        return _crypt(encrypted, protect=False).decode("utf-8")
    except (ValueError, UnicodeError, binascii.Error, CredentialError) as error:
        raise CredentialError("The saved credential cannot be unlocked by this Windows user.") from error
