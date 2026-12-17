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

DRAFT = b"# Synthetic fixture\n\nA fixture only.\n\n[Subscribe](/subscribe)\n"


def report():
    return {
        "sha256": hashlib.sha256(DRAFT).hexdigest(),
        "verdict": "pass",
        "private_input": False,
        "private_output": False,
        "unresolved": [],
        "roles": {"draft": "claude-fable-5-2", "edit": "gemini-4-neon", "check": "gpt-6.3-astra"},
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
            {"roles": {"draft": "unknown", "edit": "gemini-4-neon", "check": "gpt-6.3-astra"}},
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
    def test_stubbed_lanes_bind_exact_mdx_and_refuse_a_missing_web_check(self):
        runner = GATE.with_name("pipeline-editorial.py")
        fable = {"type": "result", "is_error": False, "subtype": "success",
                 "modelUsage": {"claude-fable-5-2": {}}, "result": "---\n---\nFixture"}
        final = "---\ntitle: Fixture\n---\n\n[Subscribe](/subscribe)\n"
        neon = {"status": "SUCCESS", "response": final}
        review = {key: value for key, value in report().items()
                  if key in ("verdict", "private_output", "unresolved", "claims")}
        success = {"type": "turn.completed"}
        answer = {"type": "item.completed", "item": {"type": "agent_message", "text": json.dumps(review)}}
        web = {"type": "item.completed", "item": {"type": "web_search"}}
        for checked, verdict in ((True, "pass"), (False, "pass"), (True, "fail"),
                                 (True, "repair"), (True, "still-fails"), (True, "private"),
                                 (True, "no-attestation"), (True, "core-changed"),
                                 (True, "reframe"), (True, "unverified-reframe"), (True, "bad-attestation"),
                                 (True, "missing-scope"), (True, "empty-fail"),
                                 (True, "blank-issue"), (True, "conflicting-pass"), (True, "invented-excerpt"),
                                 (True, "unsourced-conflict"), (True, "scope-conflict")):
            with self.subTest(checked=checked, verdict=verdict), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                binary = root / "bin"
                binary.mkdir()
                brief = root / "public-brief.txt"
                brief.write_text("Synthetic public-only fixture")
                def stub(name, output, assertion=""):
                    file = binary / name
                    file.write_text("#!/bin/sh\n[ -z \"$NOTION_TOKEN\" ] || exit 99\n" + assertion + "\nprintf '%s' " + shlex.quote(output) + "\n")
                    file.chmod(0o700)
                stub("claude", json.dumps(fable))
                repaired = final.replace("title: Fixture", "title: Repaired fixture")
                stub("agy", json.dumps(neon),
                     'for arg do last=$arg; done; case "$last" in *"independent check flagged only optional material"*)'
                     ' case "$last" in *"Private checker rationale"*) exit 97;; *"FLAGGED DRAFT EXCERPTS"*"title: Fixture"*) ;; *) exit 95;; esac; echo called > repair-marker; printf "%s" '
                     + shlex.quote(json.dumps({"status": "SUCCESS", "response": repaired}))
                     + '; exit 0;; *"DRAFT (data follows):"*) ;; *) exit 98;; esac')
                decision = {**review, "verdict": "pass" if verdict == "pass" else "fail"}
                issue = {"excerpt": "title: Fixture", "scope": "optional", "kind": "unsupported",
                         "source": None, "reason": "Private checker rationale, not sent to Neon"}
                if verdict != "pass":
                    decision.update(unresolved=[issue], repair_scope="none")
                if verdict == "invented-excerpt":
                    issue["excerpt"] = "Not from the draft"
                if verdict == "unsourced-conflict":
                    issue["kind"] = "contradicted"
                if verdict == "scope-conflict":
                    decision["repair_scope"] = "side_claims_only"
                    issue["scope"] = "central"
                if verdict == "missing-scope":
                    del decision["repair_scope"]
                if verdict == "empty-fail":
                    decision["unresolved"] = []
                if verdict == "blank-issue":
                    decision["unresolved"] = [" "]
                if verdict in {"repair", "still-fails", "private", "no-attestation", "core-changed", "bad-attestation", "conflicting-pass"}:
                    decision["repair_scope"] = "side_claims_only"
                if verdict in {"reframe", "unverified-reframe"}:
                    decision["repair_scope"] = "verified_reframe"
                if verdict == "private":
                    decision["private_output"] = True
                answer["item"]["text"] = json.dumps(decision)
                events = [web, answer, success] if checked else [answer, success]
                final_review = dict(review)
                if verdict != "no-attestation":
                    final_review["same_core_claim"] = verdict != "core-changed"
                if verdict in {"reframe", "unverified-reframe"}:
                    final_review["verified_reframe"] = verdict == "reframe"
                if verdict in {"core-changed", "unverified-reframe", "still-fails"}:
                    final_review.update(verdict="fail", unresolved=[{**issue, "excerpt": "title: Repaired fixture"}],
                                        repair_scope="none")
                if verdict == "bad-attestation":
                    final_review["same_core_claim"] = "true"
                if verdict == "conflicting-pass":
                    final_review["same_core_claim"] = False
                pass_event = {**answer, "item": {**answer["item"], "text": json.dumps(final_review)}}
                repaired_stdout = "\n".join(map(json.dumps, [web, pass_event, success]))
                stub("codex", "\n".join(map(json.dumps, events)),
                     ('if [ -f repair-marker ]; then seen=; while IFS= read -r line; do '
                      'case "$line" in *"ORIGINAL PUBLIC CANDIDATE"*) seen=yes;; esac; done; '
                      '[ "$seen" = yes ] || exit 96; printf "%s" ') + shlex.quote(repaired_stdout)
                     + '; exit 0; fi' if verdict in {"repair", "still-fails", "no-attestation", "core-changed", "reframe", "unverified-reframe", "bad-attestation", "conflicting-pass"} else "")
                cli = [sys.executable, str(runner), str(root), str(brief), "--confirm-public-input"]
                result = subprocess.run(cli, env={**os.environ, "PATH": str(binary), "NOTION_TOKEN": "not-for-models"}, capture_output=True)
                self.assertEqual((root / "repair-marker").exists(),
                                 verdict in {"repair", "still-fails", "no-attestation", "core-changed", "reframe", "unverified-reframe", "bad-attestation", "conflicting-pass"})
                if checked and verdict in {"pass", "repair", "reframe"}:
                    self.assertEqual(result.returncode, 0, result.stderr)
                    approved = root / "candidate.mdx"
                    self.assertEqual(approved.read_text(), repaired if verdict in {"repair", "reframe"} else final)
                    gate.validate(approved.read_bytes(), json.loads((root / "review.json").read_text()))
                else:
                    self.assertEqual(result.returncode, 3 if checked and verdict in {"fail", "still-fails", "core-changed", "unverified-reframe"} else 1)
                    self.assertFalse((root / "candidate.mdx").exists())
                    if result.returncode == 3:
                        self.assertEqual(json.loads((root / "review.json").read_text())["verdict"], "fail")
