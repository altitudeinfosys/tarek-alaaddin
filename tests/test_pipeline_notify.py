"""Offline tests. No network, token or phone is used."""
import importlib.util
import io
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "pipeline-notify.py"
spec = importlib.util.spec_from_file_location("notify", SCRIPT)
notify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(notify)

BLOG = "https://www.tarekalaaddin.com/blog/synthetic-post"
X = "https://x.com/example/status/123"
LINKEDIN = "https://www.linkedin.com/feed/update/urn:li:share:456"


class Response(io.BytesIO):
    status = 201


class Message(unittest.TestCase):
    def test_all_three_links(self):
        body = notify.message("Synthetic post", BLOG, X, LINKEDIN)
        self.assertEqual(body["title"], "Published: Synthetic post")
        self.assertEqual(body["url"], BLOG)
        self.assertEqual(body["body"], f"Article: {BLOG}\n\nX: {X}\n\nLinkedIn: {LINKEDIN}")
        self.assertEqual(body["dedupe_key"], "pipeline-published:synthetic-post")
        self.assertNotIn("actions", body)

    def test_tracking_parameters_are_removed(self):
        body = notify.message("T", BLOG, X + "?s=20", LINKEDIN + "/?utm_source=share")["body"]
        self.assertNotIn("?", body)

    def test_linkedin_link_forms(self):
        for url in ("https://www.linkedin.com/feed/update/urn:li:activity:1",
                    "https://www.linkedin.com/feed/update/urn:li:ugcPost:1",
                    "https://www.linkedin.com/posts/example_topic-activity-1-abcd"):
            self.assertIn(url, notify.message("T", BLOG, "skipped", url)["body"])

    def test_never_claims_a_post_that_did_not_happen(self):
        body = notify.message("T", BLOG, "skipped", "posted")["body"]
        self.assertIn("X: not posted", body)
        self.assertIn("LinkedIn: posted, link not found", body)

    def test_wrong_links_are_rejected(self):
        for args in (("https://example.com/blog/a", X, LINKEDIN),
                     (BLOG, "https://x.com/compose/post", LINKEDIN),
                     (BLOG, X, "https://www.linkedin.com/feed/"),
                     (BLOG, LINKEDIN, X)):
            with self.assertRaises(ValueError):
                notify.message("T", *args)

    def test_long_title_fits_the_limit(self):
        self.assertLessEqual(len(notify.message("a" * 400, BLOG, X, LINKEDIN)["title"]), 200)


class Sending(unittest.TestCase):
    def run_main(self, opened, env=None, token_file=None):
        argv = ["--title", "T", "--blog", BLOG, "--x", X, "--linkedin", LINKEDIN]
        missing = Path(tempfile.gettempdir()) / "no-such-ackpush-token"
        with patch.dict(os.environ, env or {}, clear=True), \
             patch.object(notify, "TOKEN_FILE", token_file or missing), \
             patch.object(notify.OPENER, "open", side_effect=opened) as call, \
             patch("sys.stdout", new_callable=io.StringIO) as out, \
             patch("sys.stderr", new_callable=io.StringIO) as err:
            code = notify.main(argv)
        return code, call, out.getvalue() + err.getvalue()

    def test_sends_once_with_the_token(self):
        code, call, text = self.run_main([Response(b'{"id":"m1"}')], {"ACKPUSH_API_TOKEN": "secret"})
        self.assertEqual(code, 0)
        request = call.call_args[0][0]
        self.assertEqual(request.get_header("Authorization"), "Bearer secret")
        self.assertEqual(json.loads(request.data)["url"], BLOG)
        self.assertEqual(call.call_count, 1)
        self.assertNotIn("secret", text)

    def test_reads_the_private_token_file(self):
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "token"
            file.write_text("from-file\n")
            code, call, _ = self.run_main([Response(b"{}")], token_file=file)
        self.assertEqual(code, 0)
        self.assertEqual(call.call_args[0][0].get_header("Authorization"), "Bearer from-file")

    def test_unexpected_success_status_is_not_reported_as_sent(self):
        redirected = Response(b"<html>")
        redirected.status = 200
        code, _, text = self.run_main([redirected], {"ACKPUSH_API_TOKEN": "secret"})
        self.assertEqual(code, 1)
        self.assertNotIn("Notification sent", text)

    def test_missing_token_fails_without_sending(self):
        code, call, _ = self.run_main([])
        self.assertEqual(code, 1)
        call.assert_not_called()

    def test_malformed_token_is_never_sent_or_printed(self):
        code, call, text = self.run_main([], {"ACKPUSH_API_TOKEN": "secret\nsecond"})
        self.assertEqual(code, 1)
        call.assert_not_called()
        self.assertNotIn("secret", text)

    def test_library_error_text_is_not_printed(self):
        code, _, text = self.run_main([ValueError("Bearer secret")], {"ACKPUSH_API_TOKEN": "secret"})
        self.assertEqual(code, 1)
        self.assertNotIn("secret", text)

    def test_redirect_is_refused(self):
        seen = []

        class Redirect(BaseHTTPRequestHandler):
            def do_POST(self):
                seen.append(self.path)
                self.send_response(302)
                self.send_header("Location", "/elsewhere")
                self.end_headers()

            def do_GET(self):
                seen.append(self.path)
                self.send_response(201)
                self.end_headers()

            def log_message(self, *args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Redirect)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with patch.dict(os.environ, {"ACKPUSH_API_TOKEN": "secret"}, clear=True), \
                 patch.object(notify, "API", f"http://127.0.0.1:{server.server_port}/v1"), \
                 patch("sys.stderr", new_callable=io.StringIO):
                code = notify.main(["--title", "T", "--blog", BLOG, "--x", X, "--linkedin", LINKEDIN])
        finally:
            server.shutdown()
            server.server_close()
        self.assertEqual(code, 1)
        self.assertEqual(seen, ["/v1"])

    def test_failures_are_reported_without_a_retry_or_the_token(self):
        for error in (URLError("secret"), TimeoutError(),
                      HTTPError("u", 429, "secret", {}, io.BytesIO(b"secret"))):
            code, call, text = self.run_main([error], {"ACKPUSH_API_TOKEN": "secret"})
            self.assertEqual(code, 1)
            self.assertEqual(call.call_count, 1)
            self.assertNotIn("secret", text)


if __name__ == "__main__":
    unittest.main()
