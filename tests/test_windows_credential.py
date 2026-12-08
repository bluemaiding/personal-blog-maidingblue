import tempfile
import unittest
import importlib.util
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "windows_credential.py"
SPEC = importlib.util.spec_from_file_location("windows_credential", MODULE_PATH)
windows_credential = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(windows_credential)
CredentialError = windows_credential.CredentialError
load_credential = windows_credential.load_credential
save_credential = windows_credential.save_credential


class WindowsCredentialTests(unittest.TestCase):
    def test_dpapi_round_trip_stores_only_ciphertext(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "credential.txt"
            save_credential("test-only-password", path)
            self.assertNotIn("test-only-password", path.read_text(encoding="ascii"))
            self.assertEqual(load_credential(path), "test-only-password")

    def test_missing_file_is_empty_and_invalid_blob_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "credential.txt"
            self.assertEqual(load_credential(path), "")
            path.write_text("not-valid-base64", encoding="ascii")
            with self.assertRaises(CredentialError):
                load_credential(path)


if __name__ == "__main__":
    unittest.main()
