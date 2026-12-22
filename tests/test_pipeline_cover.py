import base64
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import importlib.util
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
GATE_PATH = SCRIPTS / "pipeline-gate.py"
COVER_PATH = SCRIPTS / "pipeline-cover.py"


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


gate = load_module("gate_under_test", GATE_PATH)
cover = load_module("cover_under_test", COVER_PATH)

SYNTHETIC_MDX = (
    b'---\n'
    b'title: "Modular Agent Harnesses Explained"\n'
    b'description: "How separating model execution from tool state changes local AI workflows."\n'
    b'date: "2026-12-22"\n'
    b'category: "ai-tools"\n'
    b'tags: ["ai-tools", "agents", "architecture"]\n'
    b'image: "/images/blog/default-blog.webp"\n'
    b'published: true\n'
    b'featured: false\n'
    b'---\n'
    b'SECRET_BODY_PHRASE_SHOULD_NOT_ENTER_IMAGE_PROMPT\n\n'
    b'Fixture claim about modular harnesses.\n\n'
    b'[Subscribe to the newsletter](/subscribe)\n'
)


def make_valid_webp(width=1536, height=864, payload_pad=1200):
    """Build a valid synthetic WebP (VP8X) binary with exact dimensions."""
    flags_and_reserved = b"\x00\x00\x00\x00"
    w_bytes = (width - 1).to_bytes(3, "little")
    h_bytes = (height - 1).to_bytes(3, "little")
    vp8x = b"VP8X" + struct.pack("<I", 10) + flags_and_reserved + w_bytes + h_bytes
    pad = b"\x00" * (payload_pad + (payload_pad % 2))
    vp8_chunk = b"VP8 " + struct.pack("<I", len(pad)) + pad
    body = b"WEBP" + vp8x + vp8_chunk
    return b"RIFF" + struct.pack("<I", len(body)) + body


def make_valid_jpeg(width=1536, height=1024, payload_pad=1200):
    """Build a valid synthetic JPEG (SOF0) binary with exact dimensions."""
    # SOF0 segment: length (11) + precision (8) + height + width + components (1) + comp spec (3)
    sof0_payload = struct.pack(">BHHBBBB", 8, height, width, 1, 1, 0x11, 0)
    sof0 = b"\xff\xc0" + struct.pack(">H", len(sof0_payload) + 2) + sof0_payload
    com_data = b"S" * payload_pad
    com = b"\xff\xfe" + struct.pack(">H", len(com_data) + 2) + com_data
    return b"\xff\xd8" + sof0 + com + b"\xff\xd9"


def make_report(draft=SYNTHETIC_MDX):
    return {
        "sha256": hashlib.sha256(draft).hexdigest(),
        "verdict": "pass",
        "private_input": False,
        "private_output": False,
        "unresolved": [],
        "roles": {"draft": "claude-fable-5-2", "edit_and_source_check": "gemini-4-neon"},
        "neon_model": {"configured_pin": "gemini-4-neon", "cli_reported": "gemini-4-neon"},
        "claims": [
            {
                "claim": "Fixture claim about modular harnesses.",
                "source": "https://example.test/modular-harnesses",
                "evidence": "Synthetic primary-source fixture evidence.",
                "checked": True,
                "status": "verified",
            }
        ],
    }


class MockOpenAIServer:
    """In-process loopback HTTP server mimicking OpenAI /v1/images/generations."""

    def __init__(self, handler_fn):
        self.calls = []
        self._handler_fn = handler_fn
        parent = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get("Content-Length", "0"))
                raw_body = self.rfile.read(length)
                try:
                    parsed = json.loads(raw_body.decode("utf-8"))
                except Exception:
                    parsed = None
                parent.calls.append({
                    "path": self.path,
                    "auth": self.headers.get("Authorization"),
                    "body": parsed,
                })
                status, response_bytes = parent._handler_fn(self.path, parsed)
                if status is None:
                    return
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(response_bytes)))
                self.end_headers()
                self.wfile.write(response_bytes)

            def log_message(self, format, *args):
                pass

        self.server = HTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    @property
    def base_url(self):
        return f"http://127.0.0.1:{self.port}/v1"

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *exc):
        self.server.shutdown()
        self.server.server_close()


class CoverPipelineTests(unittest.TestCase):
    def init_repo_and_run_dir(self, base_dir, draft=SYNTHETIC_MDX, report_override=None):
        repo = base_dir / "repo"
        repo.mkdir()
        run_dir = base_dir / "run"
        run_dir.mkdir(mode=0o700)
        os.chmod(run_dir, 0o700)

        def git(*args):
            return subprocess.check_output(["git", "-C", str(repo), *args])

        git("init", "-q", "-b", "main")
        git("config", "user.email", "test@example.test")
        git("config", "user.name", "Fixture")
        git("commit", "-q", "--allow-empty", "-m", "base")
        git("update-ref", "refs/remotes/origin/main", "HEAD")
        git("checkout", "-q", "-b", "blog/modular-harnesses")

        scripts_dir = repo / "scripts"
        scripts_dir.mkdir()
        shutil.copyfile(GATE_PATH, scripts_dir / "pipeline-gate.py")
        shutil.copyfile(COVER_PATH, scripts_dir / "pipeline-cover.py")

        (run_dir / "candidate.mdx").write_bytes(draft)
        os.chmod(run_dir / "candidate.mdx", 0o600)
        rep = make_report(draft)
        if report_override is not None:
            rep.update(report_override)
        (run_dir / "review.json").write_text(json.dumps(rep, indent=2), encoding="utf-8")
        os.chmod(run_dir / "review.json", 0o600)
        return repo, run_dir, git

    def run_cli(self, repo, script_name, args, env_extra=None):
        env = {k: v for k, v in os.environ.items()
               if not k.startswith("OPENAI") and not k.startswith("BLOG_COVER")}
        if env_extra:
            env.update(env_extra)
        return subprocess.run(
            [sys.executable, str(repo / "scripts" / script_name), *args],
            cwd=repo,
            env=env,
            capture_output=True,
            text=True,
        )

    def test_happy_path_webp_end_to_end_stage_commit_push(self):
        webp_bytes = make_valid_webp(1536, 864)
        fake_secret = "sk-test-synthetic-not-real-secret-value"

        def respond(path, body):
            payload = {
                "created": 1797920000,
                "data": [{"b64_json": base64.b64encode(webp_bytes).decode("ascii")}],
                "usage": {"input_tokens": 140, "output_tokens": 1350, "total_tokens": 1490},
            }
            return 200, json.dumps(payload).encode("utf-8")

        with tempfile.TemporaryDirectory() as folder, MockOpenAIServer(respond) as mock_api:
            repo, run_dir, git = self.init_repo_and_run_dir(Path(folder))
            slug = "modular-harnesses"
            env = {
                "OPENAI_API_KEY": fake_secret,
                "BLOG_COVER_API_BASE": mock_api.base_url,
            }
            gen = self.run_cli(repo, "pipeline-cover.py", ["generate", str(run_dir), slug], env)
            self.assertEqual(gen.returncode, 0, gen.stderr)
            self.assertEqual(len(mock_api.calls), 1)

            req = mock_api.calls[0]
            self.assertEqual(req["path"], "/v1/images/generations")
            self.assertEqual(req["auth"], f"Bearer {fake_secret}")
            self.assertEqual(req["body"]["model"], "gpt-image-2.6-flare")
            self.assertEqual(req["body"]["n"], 1)
            self.assertEqual(req["body"]["size"], "1536x864")
            self.assertEqual(req["body"]["quality"], "medium")
            self.assertEqual(req["body"]["output_format"], "webp")
            self.assertEqual(req["body"]["output_compression"], 82)
            self.assertNotIn("response_format", req["body"])

            # Prompt uses only verified public frontmatter metadata, never body text.
            prompt = req["body"]["prompt"]
            self.assertIn("Modular Agent Harnesses Explained", prompt)
            self.assertIn("separating model execution from tool state", prompt)
            self.assertNotIn("SECRET_BODY_PHRASE_SHOULD_NOT_ENTER_IMAGE_PROMPT", prompt)

            # Status and stdout must be sanitized (no secret, no prompt).
            status_text = (run_dir / "cover-status.json").read_text("utf-8")
            self.assertNotIn(fake_secret, status_text)
            self.assertNotIn(fake_secret, gen.stdout)
            self.assertNotIn("prompt", status_text.lower())
            status = json.loads(status_text)
            self.assertEqual(status["status"], "generated")
            self.assertEqual(status["width"], 1536)
            self.assertEqual(status["height"], 864)
            self.assertEqual(status["usage"]["output_tokens"], 1350)

            # Candidate prose is unchanged; only image and imageAlt changed.
            updated_mdx = (run_dir / "candidate.mdx").read_bytes()
            self.assertIn(b'image: "/images/blog/modular-harnesses.webp"\n', updated_mdx)
            self.assertIn(b'imageAlt: "Editorial cover illustration for Modular Agent Harnesses Explained"\n', updated_mdx)
            orig_body = SYNTHETIC_MDX.split(b"\n---\n", 1)[1]
            new_body = updated_mdx.split(b"\n---\n", 1)[1]
            self.assertEqual(orig_body, new_body)

            # Idempotent retry makes zero additional API calls.
            gen_retry = self.run_cli(repo, "pipeline-cover.py", ["generate", str(run_dir), slug], env)
            self.assertEqual(gen_retry.returncode, 0, gen_retry.stderr)
            self.assertEqual(len(mock_api.calls), 1)
            self.assertEqual(json.loads(gen_retry.stdout)["status"], "reused")

            # Install into checkout (idempotent on retry), stage, commit, and pass push gate.
            inst = self.run_cli(repo, "pipeline-cover.py", ["install", str(run_dir), slug])
            self.assertEqual(inst.returncode, 0, inst.stderr)
            inst_retry = self.run_cli(repo, "pipeline-cover.py", ["install", str(run_dir), slug])
            self.assertEqual(inst_retry.returncode, 0, inst_retry.stderr)
            self.assertEqual((repo / "public/images/blog/modular-harnesses.webp").read_bytes(), webp_bytes)

            stage = self.run_cli(repo, "pipeline-gate.py", ["stage", slug, str(run_dir / "review.json")])
            self.assertEqual(stage.returncode, 0, stage.stderr)
            staged = set(git("diff", "--cached", "--name-only").decode().splitlines())
            self.assertEqual(staged, {
                "content/blog/modular-harnesses.mdx",
                "public/images/blog/modular-harnesses.webp",
            })
            git("commit", "-q", "-m", "Add blog post: Modular Agent Harnesses Explained")
            push = self.run_cli(repo, "pipeline-gate.py", ["push", slug, str(run_dir / "review.json")])
            self.assertEqual(push.returncode, 0, push.stderr)

    def test_configurable_jpeg_model_and_size(self):
        jpeg_bytes = make_valid_jpeg(1536, 1024)

        def respond(path, body):
            payload = {"data": [{"b64_json": base64.b64encode(jpeg_bytes).decode("ascii")}]}
            return 200, json.dumps(payload).encode("utf-8")

        with tempfile.TemporaryDirectory() as folder, MockOpenAIServer(respond) as mock_api:
            repo, run_dir, git = self.init_repo_and_run_dir(Path(folder))
            slug = "modular-harnesses"
            env = {
                "OPENAI_API_KEY": "sk-test-jpeg",
                "BLOG_COVER_API_BASE": mock_api.base_url,
                "BLOG_COVER_IMAGE_MODEL": "gpt-image-2.6-sunburst",
                "BLOG_COVER_IMAGE_SIZE": "1536x1024",
                "BLOG_COVER_IMAGE_QUALITY": "high",
                "BLOG_COVER_IMAGE_FORMAT": "jpeg",
                "BLOG_COVER_IMAGE_COMPRESSION": "85",
            }
            gen = self.run_cli(repo, "pipeline-cover.py", ["generate", str(run_dir), slug], env)
            self.assertEqual(gen.returncode, 0, gen.stderr)
            self.assertEqual(mock_api.calls[0]["body"]["model"], "gpt-image-2.6-sunburst")
            self.assertEqual(mock_api.calls[0]["body"]["output_format"], "jpeg")
            self.assertEqual(mock_api.calls[0]["body"]["size"], "1536x1024")
            inst = self.run_cli(repo, "pipeline-cover.py", ["install", str(run_dir), slug])
            self.assertEqual(inst.returncode, 0, inst.stderr)
            self.assertTrue((repo / "public/images/blog/modular-harnesses.jpg").is_file())
            stage = self.run_cli(repo, "pipeline-gate.py", ["stage", slug, str(run_dir / "review.json")])
            self.assertEqual(stage.returncode, 0, stage.stderr)
            git("commit", "-q", "-m", "Add blog post with jpeg cover")
            push = self.run_cli(repo, "pipeline-gate.py", ["push", slug, str(run_dir / "review.json")])
            self.assertEqual(push.returncode, 0, push.stderr)

    def test_missing_env_and_disabled_fall_back_gracefully_and_publish_text(self):
        cases = [
            ("missing_api_key", {}),
            ("disabled", {"OPENAI_API_KEY": "sk-test", "BLOG_COVER_ENABLED": "false"}),
            ("invalid_config", {"OPENAI_API_KEY": "sk-test", "BLOG_COVER_IMAGE_SIZE": "500x500"}),
        ]
        for expected_reason, env_extra in cases:
            with self.subTest(reason=expected_reason), tempfile.TemporaryDirectory() as folder:
                repo, run_dir, git = self.init_repo_and_run_dir(Path(folder))
                slug = "modular-harnesses"
                gen = self.run_cli(repo, "pipeline-cover.py", ["generate", str(run_dir), slug], env_extra)
                self.assertEqual(gen.returncode, 0, gen.stderr)
                status = json.loads(gen.stdout)
                self.assertEqual(status["status"], "fallback")
                self.assertEqual(status["reason"], expected_reason)
                # Candidate and review remain completely unchanged.
                self.assertEqual((run_dir / "candidate.mdx").read_bytes(), SYNTHETIC_MDX)
                self.assertNotIn("cover", json.loads((run_dir / "review.json").read_text()))

                # Text publication still passes install, stage, commit, push unchanged.
                inst = self.run_cli(repo, "pipeline-cover.py", ["install", str(run_dir), slug])
                self.assertEqual(inst.returncode, 0, inst.stderr)
                stage = self.run_cli(repo, "pipeline-gate.py", ["stage", slug, str(run_dir / "review.json")])
                self.assertEqual(stage.returncode, 0, stage.stderr)
                self.assertEqual(git("diff", "--cached", "--name-only").decode().splitlines(),
                                 ["content/blog/modular-harnesses.mdx"])
                git("commit", "-q", "-m", "Add text-only blog post")
                push = self.run_cli(repo, "pipeline-gate.py", ["push", slug, str(run_dir / "review.json")])
                self.assertEqual(push.returncode, 0, push.stderr)

    def test_provider_failures_never_retry_and_fall_back_safely(self):
        tiny_portrait_webp = make_valid_webp(640, 960)
        scenarios = [
            ("quota_429", 429, b'{"error":{"message":"Quota exceeded for sk-leaked-secret"}}', "quota_exceeded"),
            ("auth_401", 401, b'{"error":{"message":"Incorrect API key"}}', "auth_error"),
            ("server_500", 500, b'{"error":{"message":"Internal error"}}', "api_error"),
            ("bad_json", 200, b"not-json", "invalid_response"),
            ("missing_b64", 200, b'{"data":[{}]}', "invalid_response"),
            ("corrupt_bytes", 200, json.dumps({"data": [{"b64_json": base64.b64encode(b"not-an-image" * 200).decode()}]}).encode(), "invalid_image"),
            ("portrait_image", 200, json.dumps({"data": [{"b64_json": base64.b64encode(tiny_portrait_webp).decode()}]}).encode(), "invalid_image"),
        ]
        for name, http_code, body_bytes, expected_reason in scenarios:
            with self.subTest(case=name), tempfile.TemporaryDirectory() as folder:
                def respond(path, body, c=http_code, b=body_bytes):
                    return c, b

                with MockOpenAIServer(respond) as mock_api:
                    repo, run_dir, git = self.init_repo_and_run_dir(Path(folder))
                    slug = "modular-harnesses"
                    env = {
                        "OPENAI_API_KEY": "sk-test-failure-key",
                        "BLOG_COVER_API_BASE": mock_api.base_url,
                    }
                    gen = self.run_cli(repo, "pipeline-cover.py", ["generate", str(run_dir), slug], env)
                    self.assertEqual(gen.returncode, 0, gen.stderr)
                    self.assertEqual(len(mock_api.calls), 1)
                    status = json.loads(gen.stdout)
                    self.assertEqual(status["status"], "fallback")
                    self.assertEqual(status["reason"], expected_reason)
                    # Never leak provider error bodies or secrets.
                    self.assertNotIn("sk-leaked-secret", gen.stdout)
                    self.assertNotIn("sk-test-failure-key", gen.stdout)
                    self.assertEqual((run_dir / "candidate.mdx").read_bytes(), SYNTHETIC_MDX)

                    # Retry after fallback is idempotent: zero additional API calls.
                    retry = self.run_cli(repo, "pipeline-cover.py", ["generate", str(run_dir), slug], env)
                    self.assertEqual(retry.returncode, 0, retry.stderr)
                    self.assertEqual(len(mock_api.calls), 1)
                    self.assertTrue(json.loads(retry.stdout).get("reused"))

                    # Text publication still succeeds.
                    inst = self.run_cli(repo, "pipeline-cover.py", ["install", str(run_dir), slug])
                    self.assertEqual(inst.returncode, 0, inst.stderr)
                    stage = self.run_cli(repo, "pipeline-gate.py", ["stage", slug, str(run_dir / "review.json")])
                    self.assertEqual(stage.returncode, 0, stage.stderr)
                    git("commit", "-q", "-m", "Add fallback text post")
                    push = self.run_cli(repo, "pipeline-gate.py", ["push", slug, str(run_dir / "review.json")])
                    self.assertEqual(push.returncode, 0, push.stderr)

    def test_timeout_falls_back_cleanly_without_retry(self):
        unblock = threading.Event()

        def slow_respond(path, body):
            unblock.wait(timeout=10)
            return None, b""

        with tempfile.TemporaryDirectory() as folder, MockOpenAIServer(slow_respond) as mock_api:
            try:
                repo, run_dir, _ = self.init_repo_and_run_dir(Path(folder))
                slug = "modular-harnesses"
                env = {
                    "OPENAI_API_KEY": "sk-test-timeout",
                    "BLOG_COVER_API_BASE": mock_api.base_url,
                    "BLOG_COVER_TIMEOUT_SECONDS": "5",
                }
                # Patch timeout lower via direct call to keep tests fast (<1s).
                old_load = cover.load_config
                def fast_config(env=None):
                    cfg, reason = old_load(env=env)
                    if cfg:
                        cfg["timeout"] = 0.25
                    return cfg, reason
                cover.load_config = fast_config
                try:
                    status = cover.generate(run_dir, slug, repo_root=repo, env=env)
                finally:
                    cover.load_config = old_load
                self.assertEqual(status["status"], "fallback")
                self.assertEqual(status["reason"], "timeout")
                self.assertEqual(len(mock_api.calls), 1)
                self.assertEqual((run_dir / "candidate.mdx").read_bytes(), SYNTHETIC_MDX)
            finally:
                unblock.set()

    def test_existing_slug_asset_prevents_overwrite_and_skips_api(self):
        with tempfile.TemporaryDirectory() as folder:
            called = []
            with MockOpenAIServer(lambda p, b: (called.append(1) or 200, b"{}")) as mock_api:
                repo, run_dir, _ = self.init_repo_and_run_dir(Path(folder))
                slug = "modular-harnesses"
                existing = repo / "public/images/blog/modular-harnesses.webp"
                existing.parent.mkdir(parents=True)
                existing.write_bytes(b"existing-asset-bytes")
                env = {
                    "OPENAI_API_KEY": "sk-test-existing",
                    "BLOG_COVER_API_BASE": mock_api.base_url,
                }
                gen = self.run_cli(repo, "pipeline-cover.py", ["generate", str(run_dir), slug], env)
                self.assertEqual(gen.returncode, 0, gen.stderr)
                self.assertEqual(json.loads(gen.stdout)["reason"], "existing_slug_asset")
                self.assertEqual(len(called), 0)
                self.assertEqual(existing.read_bytes(), b"existing-asset-bytes")
                self.assertEqual((run_dir / "candidate.mdx").read_bytes(), SYNTHETIC_MDX)

    def test_failed_editorial_gate_blocks_cover_generation(self):
        bad_reports = [
            {"verdict": "hold"},
            {"private_output": True},
            {"sha256": "0" * 64},
            {"claims": []},
        ]
        for patch_dict in bad_reports:
            with self.subTest(patch=patch_dict), tempfile.TemporaryDirectory() as folder:
                with MockOpenAIServer(lambda p, b: (200, b"{}")) as mock_api:
                    repo, run_dir, _ = self.init_repo_and_run_dir(Path(folder), report_override=patch_dict)
                    env = {
                        "OPENAI_API_KEY": "sk-test-failed-gate",
                        "BLOG_COVER_API_BASE": mock_api.base_url,
                    }
                    gen = self.run_cli(repo, "pipeline-cover.py", ["generate", str(run_dir), "modular-harnesses"], env)
                    self.assertNotEqual(gen.returncode, 0)
                    self.assertEqual(len(mock_api.calls), 0)
                    self.assertFalse((run_dir / "cover-status.json").exists())

    def test_tampering_prose_or_cover_asset_is_rejected_by_gate(self):
        webp_bytes = make_valid_webp(1536, 864)
        payload = {"data": [{"b64_json": base64.b64encode(webp_bytes).decode("ascii")}]}

        with tempfile.TemporaryDirectory() as folder, MockOpenAIServer(lambda p, b: (200, json.dumps(payload).encode())) as mock_api:
            repo, run_dir, git = self.init_repo_and_run_dir(Path(folder))
            slug = "modular-harnesses"
            env = {"OPENAI_API_KEY": "sk-test-tamper", "BLOG_COVER_API_BASE": mock_api.base_url}
            self.assertEqual(self.run_cli(repo, "pipeline-cover.py", ["generate", str(run_dir), slug], env).returncode, 0)
            self.assertEqual(self.run_cli(repo, "pipeline-cover.py", ["install", str(run_dir), slug]).returncode, 0)

            # 1. Tamper with prose AND recompute top-level sha256 — reversible editorial_sha256 MUST fail!
            review_path = run_dir / "review.json"
            original_review = json.loads(review_path.read_text())
            mdx_path = repo / "content/blog/modular-harnesses.mdx"
            original_mdx = mdx_path.read_bytes()
            tampered_mdx = original_mdx.replace(b"modular harnesses.", b"modular harnesses!!")
            mdx_path.write_bytes(tampered_mdx)
            tampered_review = dict(original_review, sha256=hashlib.sha256(tampered_mdx).hexdigest())
            review_path.write_text(json.dumps(tampered_review))
            res = self.run_cli(repo, "pipeline-gate.py", ["stage", slug, str(review_path)])
            self.assertNotEqual(res.returncode, 0)
            self.assertEqual(git("diff", "--cached", "--name-only"), b"")

            # Restore MDX and review; tamper with cover image bytes -> MUST fail!
            mdx_path.write_bytes(original_mdx)
            review_path.write_text(json.dumps(original_review))
            asset_path = repo / "public/images/blog/modular-harnesses.webp"
            asset_path.write_bytes(webp_bytes[:-1] + b"\xff")
            res2 = self.run_cli(repo, "pipeline-gate.py", ["stage", slug, str(review_path)])
            self.assertNotEqual(res2.returncode, 0)
            self.assertEqual(git("diff", "--cached", "--name-only"), b"")

            # Restore cover asset; stage + commit; amend with extra file -> push MUST fail!
            asset_path.write_bytes(webp_bytes)
            self.assertEqual(self.run_cli(repo, "pipeline-gate.py", ["stage", slug, str(review_path)]).returncode, 0)
            git("commit", "-q", "-m", "Add approved post with cover")
            (repo / "extra.txt").write_text("sneaky")
            git("add", "extra.txt")
            git("commit", "-q", "--amend", "--no-edit")
            res3 = self.run_cli(repo, "pipeline-gate.py", ["push", slug, str(review_path)])
            self.assertNotEqual(res3.returncode, 0)


if __name__ == "__main__":
    unittest.main()
