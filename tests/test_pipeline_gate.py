import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

GATE = Path(__file__).resolve().parents[1] / "scripts" / "pipeline-gate.py"
spec = importlib.util.spec_from_file_location("gate", GATE)
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

DRAFT = b"---\ntitle: Fixture\npublished: true\nfeatured: false\n---\n# Synthetic fixture\n\nA fixture only.\n\n[Subscribe](/subscribe)\n"


def report():
    return {
        "sha256": hashlib.sha256(DRAFT).hexdigest(),
        "verdict": "pass",
        "private_input": False,
        "private_output": False,
        "unresolved": [],
        "roles": {"draft": "claude-fable-5-2", "edit_and_source_check": "gemini-4-neon"},
        "neon_model": {"configured_pin": "gemini-4-neon", "cli_reported": None},
        "claims": [
            {"claim": "Fixture", "source": "https://example.test/fixture",
             "evidence": "Synthetic evidence for the fixture", "checked": True, "status": "verified"}
        ],
    }


class PublicationGates(unittest.TestCase):
    def init_repo(self, root):
        def git(*args):
            return subprocess.check_output(["git", "-C", str(root), *args])
        git("init", "-q", "-b", "main")
        git("config", "user.email", "test@example.test")
        git("config", "user.name", "Fixture")
        git("commit", "-q", "--allow-empty", "-m", "base")
        git("update-ref", "refs/remotes/origin/main", "HEAD")
        git("checkout", "-q", "-b", "blog/fixture")
        script = root / "scripts" / GATE.name
        script.parent.mkdir()
        shutil.copyfile(GATE, script)
        draft = root / "content/blog/fixture.mdx"
        draft.parent.mkdir(parents=True)
        draft.write_bytes(DRAFT)
        return git, script, draft

    def test_missing_failed_critical_private_and_stale_reports_never_stage(self):
        cases = [
            None,
            {"verdict": "fail"},
            {"unresolved": ["CRITICAL: unsupported"]},
            {"private_input": True},
            {"private_output": None},
            {"sha256": "0" * 64},
            {"claims": []},
            {"roles": {"draft": "unknown", "edit_and_source_check": "gemini-4-neon"}},
        ]
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            git, script, _ = self.init_repo(root)
            artifact = root / "review.json"
            for patch in cases:
                with self.subTest(patch=patch):
                    if patch is not None:
                        artifact.write_text(json.dumps(report() | patch))
                    result = subprocess.run([sys.executable, str(script), "stage", "fixture", str(artifact)],
                                            capture_output=True)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(git("diff", "--cached", "--name-only"), b"")

    def test_only_the_approved_commit_passes_push_gate(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            git, script, draft = self.init_repo(root)
            artifact = root / "review.json"
            artifact.write_text(json.dumps(report()))
            def check(step):
                return subprocess.run([sys.executable, str(script), step, "fixture", str(artifact)],
                                      capture_output=True).returncode
            self.assertEqual(check("stage"), 0)
            git("commit", "-q", "-m", "draft")
            self.assertEqual(check("push"), 0)
            draft.write_bytes(DRAFT + b"unapproved change\n")
            git("add", "--", "content/blog/fixture.mdx")
            git("commit", "-q", "--amend", "--no-edit")
            self.assertNotEqual(check("push"), 0)

    def test_failed_claim_rejected(self):
        artifact = copy.deepcopy(report())
        artifact["claims"][0]["checked"] = False
        with self.assertRaises(ValueError):
            gate.validate(DRAFT, artifact)

    def test_only_real_article_marker_matches(self):
        digest = report()["sha256"]
        self.assertTrue(gate.matches_article(f'<article data-editorial-sha256="{digest}">', digest))
        for html in (
            "<article>404</article>",
            f'<p data-editorial-sha256="{digest}">Wrong element</p>',
            f'<!-- <article data-editorial-sha256="{digest}"> -->',
            '<article data-editorial-sha256="old">',
        ):
            self.assertFalse(gate.matches_article(html, digest))


    def test_verifier_identifies_itself_and_never_retries_denial(self):
        url = "https://www.tarekalaaddin.com/blog/fixture"
        denied = gate.HTTPError(url, 403, "Denied", None, None)
        with patch.object(gate, "build_opener") as build:
            opener = build.return_value
            opener.open.side_effect = denied
            with self.assertRaisesRegex(ValueError, "declined"):
                gate.verify_live(url, report()["sha256"])
            opener.open.assert_called_once()
            req = opener.open.call_args.args[0]
            self.assertEqual(req.get_header("User-agent"), "TarekAlaaddin-PublicationVerifier/1.0")
            self.assertEqual(req.get_header("Accept"), "text/html")


class EditorialRunner(unittest.TestCase):
    def test_two_lanes_publish_only_an_exact_well_formed_supported_candidate(self):
        runner = GATE.with_name("pipeline-editorial.py")
        fable = {"type": "result", "is_error": False, "subtype": "success",
                 "modelUsage": {"claude-fable-5-2": {}}, "result": DRAFT.decode()}
        base = {**report(), "mdx": DRAFT.decode()}
        scenarios = [
            ("pass", {}, 0),
            ("reported model", {}, 0),
            ("contradictory model", {}, 1),
            ("hold", {"verdict": "hold", "mdx": None, "unresolved": ["No supported angle"]}, 3),
            ("empty hold", {"verdict": "hold", "mdx": None}, 1),
            ("private", {"private_output": True}, 1),
            ("malformed", {"mdx": False}, 1),
            ("metadata", {"mdx": DRAFT.decode().replace("featured: false", "featured: true")}, 1),
            ("conflict", {"unresolved": ["Two sources conflict"]}, 1),
            ("not exact", {"mdx": DRAFT.decode().replace("Fixture", "fixture")}, 1),
            ("not researched", {"claims": [{**base["claims"][0], "source": "https://unapproved.test/a"}]}, 1),
        ]
        for name, changes, expected in scenarios:
            with self.subTest(name=name), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                binary = root / "bin"
                binary.mkdir()
                brief = root / "public-brief.txt"
                brief.write_text("Synthetic public-only fixture: https://example.test/fixture")
                def stub(name, output, assertion=""):
                    file = binary / name
                    file.write_text("#!/bin/sh\n[ -z \"$NOTION_TOKEN\" ] || exit 99\n"
                                    + "echo " + name + " >> calls\n" + assertion
                                    + "\nprintf '%s' " + shlex.quote(output) + "\n")
                    file.chmod(0o700)
                stub("claude", json.dumps(fable),
                     'seen=; while IFS= read -r line; do case "$line" in '
                     '*"central claim in the opening"*) seen=yes;; esac; done; '
                     '[ "$seen" = yes ] || exit 96')
                envelope = {"status": "SUCCESS", "response": json.dumps({**base, **changes})}
                if name in ("reported model", "contradictory model"):
                    envelope["model"] = "gemini-4-neon" if name == "reported model" else "other-model"
                stub("agy", json.dumps(envelope),
                     'for arg do last=$arg; done; case "$last" in *"voice, pacing, and natural rhythm"*"PUBLIC BRIEF"*"DRAFT (data follows):"*) ;; *) exit 98;; esac')
                stub("codex", "", "exit 97")
                cli = [sys.executable, str(runner), str(root), str(brief), "--confirm-public-input"]
                result = subprocess.run(cli, env={**os.environ, "PATH": str(binary),
                                        "NOTION_TOKEN": "not-for-models"}, capture_output=True)
                self.assertEqual(result.returncode, expected, result.stderr)
                self.assertEqual((root / "calls").read_text().splitlines(), ["claude", "agy"])
                approved = root / "candidate.mdx"
                if expected == 0:
                    self.assertEqual(approved.read_bytes(), DRAFT)
                    review = json.loads((root / "review.json").read_text())
                    self.assertEqual(review["neon_model"]["cli_reported"], envelope.get("model"))
                    gate.validate(approved.read_bytes(), review)
                else:
                    self.assertFalse(approved.exists())
                    self.assertFalse((root / "review.json").exists())
