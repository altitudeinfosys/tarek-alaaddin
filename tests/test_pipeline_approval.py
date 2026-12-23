from concurrent.futures import ThreadPoolExecutor
import contextlib
from datetime import datetime, timezone
import io
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
from urllib.error import HTTPError
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from uuid import uuid4

from test_pipeline_cover import (SCRIPTS, SYNTHETIC_MDX, cover, load_module,
                                 make_report, make_valid_webp)

worker = load_module("approval", SCRIPTS / "pipeline_approval.py")
editor = load_module("editor", SCRIPTS / "pipeline-editorial.py")


def iso(timestamp):
    return datetime.fromtimestamp(timestamp, timezone.utc).isoformat()


class Approval(unittest.TestCase):
    def setUp(self):
        self.stack = contextlib.ExitStack()
        self.addCleanup(self.stack.close)
        enter = self.stack.enter_context
        home = Path(enter(tempfile.TemporaryDirectory())).resolve()
        self.root = home / ".blog-approvals"
        self.root.mkdir(mode=0o700)
        enter(patch.dict(os.environ, HOME=str(home)))
        self.key, self.device, self.page = (str(uuid4()) for _ in range(3))
        enter(patch.dict(os.environ, BLOG_APPROVAL="1", BLOG_APPROVAL_DEVICE_ID=self.device,
                         ACKPUSH_API_TOKEN="fake"))
        os.environ.pop("BLOG_APPROVAL_DEVICE_IDS", None)
        enter(patch.object(worker, "ROOT", self.root))
        self.now = int(worker.time.time())
        enter(patch.object(worker.time, "time", lambda: self.now))
        self.api = enter(patch.object(worker, "api", side_effect=self.transport))
        self.live = enter(patch.dict(worker.GATE, verify_live=lambda *a, **kw: None))
        worker.initialize()
        self.run = self.root / self.key
        self.run.mkdir(mode=0o700)
        self.review = self.run / "review.json"
        self.note = dict(id=str(uuid4()), updated_at=iso(self.now), sync_version=1, deleted_at=None,
                         tags=["tarekalaaddin"],
                         title="An exact topic", content="Never send the private body",
                         is_archived=False, is_locked=False)
        self.sent = []
        self.client = home / "fixture.mjs"
        self.client.write_text("""
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const row = () => JSON.parse(readFileSync(new URL("row.json", import.meta.url)));
export async function getAuthedClient() {
  assert.equal(process.env.ACKPUSH_API_TOKEN, undefined);
  return {supabase: "fixture", userId: "owner"};
}
export async function getNote(db, owner, id) {
  assert.deepEqual([db, owner, id], ["fixture", "owner", row().id]);
  return row();
}
export async function listTags() { return [{id: "tag", name: "tarekalaaddin"}]; }
export async function searchNotes(db, owner, options) {
  assert.deepEqual(options, {tagIds: ["tag"], view: "active", limit: 100});
  return [row()];
}
""")
        self.client.chmod(0o600)
        enter(patch.dict(os.environ, BLOG_EXPANDNOTE_CLIENT=str(self.client)))
        for name in ("SUPABASE_URL", "SUPABASE_ANON_KEY", "EXPANDNOTE_CREDENTIALS_PATH"):
            os.environ.pop(name, None)
        self.fixture()

    def transport(self, message_id=None, payload=None):
        if payload:
            self.sent.append(payload)
            self.msg = dict(payload, id=str(uuid4()), state="sent", created_at=iso(self.now),
                            deliveries=[dict(status="delivered", device_id=self.device)])
            return {"id": self.msg["id"], "state": "queued"}
        return self.msg

    def submit(self, *, share=("x", "linkedin"), delay=False):
        with worker.ledger() as db:
            worker.submit(db, self.key, "fixture", self.page, self.note, share=share, delay=delay)

    def fixture(self, **changes):
        row = {**self.note, "user_id": "owner", "deleted_at": None,
               "tags": [{"id": "tag", "name": name} for name in self.note["tags"]], **changes}
        self.client.with_name("row.json").write_text(json.dumps(row))

    def fresh(self):
        self.fixture()
        return patch.object(sys, "stdin", io.StringIO("never read stdin"))

    def write(self):
        self.step(worker.start, self.note)
        with self.fresh():
            worker.guard(self.review, None, b"screened brief", "editorial")
        raw = json.dumps(make_report()).encode()
        worker.guard(self.review, None, raw, "reviewed")
        self.review.write_bytes(raw)
        (self.run / "candidate.mdx").write_bytes(SYNTHETIC_MDX)

    def claim_blog(self):
        self.write()
        self.step(worker.claim, "blog")

    def step(self, fn=worker.poll, *args):
        # Reopen durable state between every operation, including uncertain sends.
        with worker.ledger() as db:
            job = worker.load(db, self.key)
            if fn is worker.claim or (fn is worker.retry and args == ("send",)):
                args = (*args, self.note)
            fn(db, job, *args)
            return job

    def answer(self, action, device=None, channel="app_action"):
        self.msg.update(state="answered",
                        response=dict(action_key=action, responded_at=iso(self.now), channel=channel),
                        events=[dict(to_state="answered", data=dict(device_id=device or self.device, action_key=action))])

    def command(self, *args):
        with patch.object(sys, "argv", ["worker", *args]), contextlib.redirect_stdout(io.StringIO()) as out:
            worker.main()
            return out.getvalue().strip()

    def test_client_inbox_submit_and_cached_stdin_cannot_start(self):
        cached = json.dumps({"note": self.note})
        request = self.command("inbox")
        self.assertEqual(request, self.note["id"] + " " + worker.source(self.note)["revision"])
        args = ("submit", self.key, "fixture", self.page, *request.split(), "--confirm-public-topic")
        with patch.object(sys, "stdin", io.StringIO(cached)):
            self.fixture(content="changed since discovery")
            with self.assertRaises(ValueError):
                self.command(*args)
            self.assertFalse(self.sent)
            self.fixture()
            self.command(*args)
            self.assertFalse(self.command("inbox"))
            self.answer("yes")
            self.step()
            self.fixture(content="changed after Yes")
            with self.assertRaises(ValueError):
                self.command("start", self.key)
            self.assertEqual(self.step()["state"], "source_hold")
            self.assertEqual(sys.stdin.tell(), 0)

    def test_client_requires_full_active_owned_row_and_current_nonce(self):
        for change in (dict(deleted_at=iso(self.now)), dict(is_locked=True), dict(is_archived=True),
                       dict(preview="short"), dict(truncated=True), dict(content_omitted=True),
                       dict(content_length=9000), dict(user_id="other")):
            self.fixture(**change)
            self.assertFalse(worker.fresh_note(self.note["id"]))
        cached = json.dumps(dict(nonce="old", notes=[self.note]))
        with patch.object(worker.subprocess, "run", return_value=SimpleNamespace(stdout=cached)), \
                self.assertRaises(ValueError):
            worker.fresh_note(self.note["id"])

    def writing_args(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.command("start", self.key)
        brief = self.run / "public-brief.txt"
        brief.write_text("Public https://example.test/modular-harnesses")
        self.first = json.dumps(dict(type="result", is_error=False, subtype="success",
                                     modelUsage={editor.FABLE: {}}, result=SYNTHETIC_MDX.decode()))
        self.success = json.dumps(dict(status="SUCCESS", response=json.dumps(
            dict(make_report(), mdx=SYNTHETIC_MDX.decode()))))
        return SimpleNamespace(run_dir=self.run, public_brief=brief, confirm_public_input=True)

    def test_one_fable_resume_wins_concurrently_and_cannot_replay_claim(self):
        args = self.writing_args()
        with patch.object(editor, "run", side_effect=[editor.LaneFailure(), self.first, self.success]) as lanes:
            with self.assertRaises(editor.LaneFailure):
                editor.editorial(args)
            with self.assertRaises(ValueError):
                editor.editorial(args)
            args.resume = True
            def retry():
                try:
                    editor.editorial(args)
                    return True
                except ValueError:
                    return False
            with ThreadPoolExecutor(2) as pool:
                results = [pool.submit(retry) for _ in range(2)]
                self.assertEqual(sum(f.result() for f in results), 1)
            self.command("claim", self.key, "blog")
            with self.assertRaises(ValueError):
                self.command("claim", self.key, "blog")
            self.assertFalse(retry())
            self.assertEqual(lanes.call_count, 3)
            self.assertEqual(len(self.sent), 1)

    def test_neon_resume_pins_first_draft_and_shares_retry_budget_with_cover(self):
        args = self.writing_args()
        with patch.object(editor, "run", side_effect=[self.first, editor.LaneTimeout(), self.success]) as lanes:
            with self.assertRaises(editor.LaneTimeout):
                editor.editorial(args)
            args.resume = True
            checkpoint = self.run / "neon-retry.json"
            original = checkpoint.read_bytes()
            checkpoint.write_bytes(original + b" ")
            with self.assertRaises(ValueError):
                editor.editorial(args)
            checkpoint.write_bytes(original)
            editor.editorial(args)
            self.assertEqual([c.args[0][0] for c in lanes.call_args_list], ["claude", "agy", "agy"])
            self.assertEqual(lanes.call_args_list[1].args, lanes.call_args_list[2].args)
        with patch.object(cover, "_call_openai_images", return_value=(None, self.rejection)) as images:
            self.image()
            with self.assertRaises(ValueError):
                self.image(resume=True)
            images.assert_called_once()

    rejection = dict(reason="quota_exceeded", http_status=429, duration_ms=1)

    def image(self, resume=False):
        with contextlib.redirect_stdout(io.StringIO()):
            return cover.generate(self.run, "fixture", repo_root=self.root, resume=resume,
                                  env={"OPENAI_API_KEY": "fake"})

    def test_rejected_cover_resume_keeps_editorial_and_stops_after_one_retry(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.write()
        result = dict(image_bytes=make_valid_webp(), http_status=200, duration_ms=1)
        with patch.object(cover, "_call_openai_images", side_effect=[(None, self.rejection), (result, None)]) as images:
            self.image()
            self.assertEqual(self.image(resume=True)["status"], "generated")
            self.command("claim", self.key, "blog")
            with self.assertRaises(ValueError):
                self.image(resume=True)
            self.assertEqual(images.call_count, 2)

    def test_ambiguous_cover_crash_cannot_retry_or_claim(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.write()
        with patch.object(cover, "_call_openai_images", side_effect=RuntimeError) as images:
            with self.assertRaises(RuntimeError):
                self.image()
            with self.assertRaises(ValueError):
                self.image(resume=True)
            with self.assertRaises(ValueError):
                self.command("claim", self.key, "blog")
            images.assert_called_once()

    def test_expired_or_trashed_source_cannot_resume(self):
        args = self.writing_args()
        with patch.object(editor, "run", side_effect=editor.LaneFailure()) as lanes:
            with self.assertRaises(editor.LaneFailure):
                editor.editorial(args)
            args.resume = True
            self.now += 86400
            with self.assertRaises(ValueError):
                editor.editorial(args)
            self.now -= 86400
            self.fixture(deleted_at=iso(self.now))
            with self.assertRaises(ValueError):
                editor.editorial(args)
            self.assertEqual(self.step()["state"], "source_hold")
            lanes.assert_called_once()

    def test_changed_during_fable_stops_before_neon(self):
        args = self.writing_args()
        def changed(*args):
            self.fixture(sync_version=2)
            return self.first
        with patch.object(editor, "run", side_effect=changed) as lanes, self.assertRaises(ValueError):
            editor.editorial(args)
        lanes.assert_called_once()
        self.assertEqual(self.step()["state"], "source_hold")

    def test_retry_exhaustion_and_changed_brief(self):
        args = self.writing_args()
        with patch.object(editor, "run", side_effect=editor.LaneFailure()) as lanes:
            with self.assertRaises(editor.LaneFailure):
                editor.editorial(args)
            args.resume = True
            original = args.public_brief.read_text()
            args.public_brief.write_text(original + " changed")
            with self.assertRaises(ValueError):
                editor.editorial(args)
            args.public_brief.write_text(original)
            with self.assertRaises(editor.LaneFailure):
                editor.editorial(args)
            with self.assertRaises(ValueError):
                editor.editorial(args)
            self.assertEqual(lanes.call_count, 2)
            self.assertIn("retry_exhausted", self.command("status", self.key))

    def test_decline_no_resume_or_reprompt(self):
        self.submit()
        self.answer("no")
        self.assertEqual(self.step()["state"], "declined")
        self.assertFalse(self.command("inbox"))
        with self.assertRaises(ValueError):
            worker.guard(self.review, None, b"brief", "resume_editorial")
        self.assertEqual(len(self.sent), 1)

    def test_source_revision_or_body_change_holds_even_if_restored(self):
        self.submit()
        self.answer("yes")
        self.step()
        original = worker.source(self.note)
        for change in (dict(updated_at=iso(self.now + 1)), dict(sync_version=2), dict(title="New title"),
                       dict(content="new body"), dict(id=str(uuid4()))):
            self.assertNotEqual(worker.source({**self.note, **change}), original)
        with self.assertRaises(ValueError):
            self.step(worker.start, {**self.note, "content": "new body"})
        self.assertEqual(self.step()["state"], "source_hold")
        with self.assertRaises(ValueError):
            self.step(worker.start, self.note)

    def test_private_or_untagged_source_and_duplicate_slots(self):
        for change in (dict(is_locked=True), dict(is_archived=True), dict(tags=[]),
                       dict(tags=["tarekalaaddin", "done"]), dict(title="topic\nother")):
            with patch.dict(self.note, change), self.assertRaises(ValueError):
                self.submit()
        self.submit()
        other = str(uuid4())
        (self.root / other).mkdir(mode=0o700)
        with worker.ledger() as db, self.assertRaises(sqlite3.IntegrityError):
            worker.submit(db, other, "other", str(uuid4()), {**self.note, "title": "new title"})
        self.assertEqual(len(self.sent), 1)
        self.assertNotIn(self.note["content"].encode(), (self.root / "jobs.sqlite").read_bytes())

    def test_wake_only_polls_and_restart_does_not_reissue_writing(self):
        self.submit()
        with contextlib.redirect_stdout(io.StringIO()) as output:
            worker.poll_all()
            self.assertFalse(output.getvalue())
            self.answer("yes")
            worker.poll_all()
            self.step(worker.start, self.note)
            worker.poll_all()
        self.assertEqual(output.getvalue().splitlines(), [self.key])
        with self.assertRaises(ValueError):
            self.step(worker.start, self.note)
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        self.assertEqual(len(self.sent), 1)

    def test_actual_lanes_and_cover_cannot_start_without_yes(self):
        self.submit()
        brief = self.run / "public-brief.txt"
        brief.write_text("Public https://example.test/modular-harnesses")
        args = SimpleNamespace(run_dir=self.run, public_brief=brief, confirm_public_input=True)
        with patch.object(editor, "run") as lanes, patch.object(cover, "_call_openai_images") as images:
            with self.fresh(), self.assertRaises(ValueError):
                editor.editorial(args)
            brief.unlink()
            self.review.write_text(json.dumps(make_report()))
            (self.run / "candidate.mdx").write_bytes(SYNTHETIC_MDX)
            with self.fresh(), self.assertRaises(ValueError):
                cover.generate(self.run, "fixture", repo_root=self.root, env={"OPENAI_API_KEY": "fake"})
            lanes.assert_not_called()
            images.assert_not_called()

    def test_real_runner_only_after_start_and_cannot_replace_verified_output(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.step(worker.start, self.note)
        brief = self.run / "public-brief.txt"
        brief.write_text("Public https://example.test/modular-harnesses")
        first = dict(type="result", is_error=False, subtype="success",
                     modelUsage={editor.FABLE: {}}, result=SYNTHETIC_MDX.decode())
        success = dict(status="SUCCESS", response=json.dumps(dict(make_report(), mdx=SYNTHETIC_MDX.decode())))
        with self.fresh(), patch.object(editor, "run", side_effect=[json.dumps(first), json.dumps(success)]) as lanes:
            editor.editorial(SimpleNamespace(run_dir=self.run, public_brief=brief, confirm_public_input=True))
        self.assertEqual(lanes.call_count, 2)
        raw = self.review.read_bytes()
        changed = SYNTHETIC_MDX + b"extra prose"
        (self.run / "candidate.mdx").write_bytes(changed)
        self.review.write_text(json.dumps(make_report(changed)))
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        (self.run / "candidate.mdx").write_bytes(SYNTHETIC_MDX)
        self.review.write_bytes(raw)
        self.step(worker.claim, "blog")
        with patch.dict(self.note, updated_at=iso(self.now+5)), self.fresh(), self.assertRaises(ValueError):
            worker.guard(self.review, "fixture", raw, "push")
        self.assertEqual(self.step()["state"], "source_hold")

    def test_topic_edit_after_writing_blocks_image_and_blog(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.write()
        with patch.dict(self.note, content="changed"), self.fresh(), \
                patch.object(cover, "_call_openai_images") as images, self.assertRaises(ValueError):
            cover.generate(self.run, "fixture", repo_root=self.root, env={"OPENAI_API_KEY": "fake"})
        images.assert_not_called()
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")

    def test_changed_topic_after_live_never_starts_a_share(self):
        self.publish_blog()
        with patch.dict(self.note, tags=[]), self.assertRaises(ValueError):
            self.step(worker.claim, "x")
        with self.assertRaises(ValueError):
            self.step(worker.claim, "linkedin")
        self.assertEqual(self.step(worker.finish)["state"], "done")

    def test_queue_prompt_mismatch_holds_without_writing(self):
        self.submit()
        self.answer("yes")
        for field in ("title", "body"):
            with patch.dict(self.msg, {field: "other"}), self.assertRaises(ValueError):
                self.step()
        with patch.dict(self.msg["metadata"], scope="stale"), self.assertRaises(ValueError):
            self.step()
        with self.assertRaises(ValueError):
            self.step(worker.start, self.note)

    def test_blog_only_never_authorizes_browser_post(self):
        self.submit(share=())
        self.assertIn("Blog only", self.msg["body"])
        self.answer("yes")
        self.step()
        self.claim_blog()
        self.step(worker.reconcile, "blog", "live")
        for target in worker.SOCIAL:
            with self.assertRaises(ValueError):
                self.step(worker.claim, target)
        self.assertEqual(self.step(worker.finish)["state"], "done")
        self.assertNotIn("actions", self.sent[-1])

    def test_app_scoped_transport_and_no_redirects(self):
        # Exercise the original urllib adapter without any sockets.
        request_api = load_module("adapter", SCRIPTS / "pipeline_approval.py")
        with patch.object(request_api, "build_opener") as opener:
            response = opener.return_value.open.return_value.__enter__.return_value
            response.status = 201
            response.read.return_value = json.dumps({"id": self.key}).encode()
            request_api.api(payload={"title": "synthetic"})
            req = opener.return_value.open.call_args.args[0]
            self.assertEqual(req.full_url, "https://ackpush.com/v1/messages")
            self.assertEqual(req.get_method(), "POST")
            self.assertEqual(req.get_header("Authorization"), "Bearer fake")
            self.assertIsInstance(opener.call_args.args[0], request_api.GATE["NoRedirects"])
            response.status = 200
            request_api.api(message_id=self.key)
            req = opener.return_value.open.call_args.args[0]
            self.assertEqual(req.get_method(), "GET")
            self.assertEqual(req.full_url, "https://ackpush.com/v1/messages/" + self.key)
            with self.assertRaises(ValueError):
                request_api.api(payload={"title": "duplicate"})

    def test_no_answer_snooze_expiry(self):
        self.submit()
        self.assertNotIn("fixture", json.dumps(self.sent))
        self.assertEqual(self.msg["actions"][2]["snooze_seconds"], 3600)
        for state in ["sent", "snoozed", "queued", "sent"]:
            self.msg["state"] = state
            self.assertEqual(self.step()["state"], "waiting")
            with self.assertRaises(ValueError):
                self.step(worker.claim, "blog")
        self.now += 86400
        self.answer("yes")
        self.assertEqual(self.step()["state"], "expired")
        self.assertEqual(len(self.sent), 1)

    def test_no_is_terminal_and_question_is_exact(self):
        self.submit()
        self.assertEqual(self.msg["title"], self.note["title"])
        self.assertNotIn(self.note["content"], json.dumps(self.sent))
        self.assertEqual([a["label"] for a in self.msg["actions"]], ["Yes", "No", "Snooze 1h"])
        self.answer("no")
        self.assertEqual(self.step()["state"], "declined")
        self.answer("yes")
        self.assertEqual(self.step()["state"], "declined")
        with self.assertRaises(ValueError):
            self.step(worker.start, self.note)
        self.assertEqual(len(self.sent), 1)

    def test_delayed_response_and_duplicate_poll(self):
        self.submit(delay=True)
        self.assertNotIn("send_at", self.msg)
        self.now += 123
        self.answer("yes")
        self.msg["response"] = [self.msg["response"]]
        due = self.now + 3600
        self.now += 300
        self.assertEqual(self.step()["due"], due)
        self.assertEqual(self.step()["due"], due)
        self.now = due - 1
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        self.now += 1
        self.claim_blog()

    def test_wrong_action_generation_or_missing_receipt(self):
        self.submit()
        for key, value in (("id", str(uuid4())), ("metadata", {}), ("actions", [])):
            self.answer("yes")
            with patch.dict(self.msg, {key: value}), self.assertRaises(ValueError):
                self.step()
        self.answer("publish_later")
        with self.assertRaises(ValueError):
            self.step()
        self.msg["state"] = "sent"
        self.msg["deliveries"] = []
        self.assertEqual(self.step()["state"], "waiting")
        self.msg["state"] = "failed"
        self.assertEqual(self.step()["state"], "closed")

    def pair(self):
        self.pixel = str(uuid4())
        del os.environ["BLOG_APPROVAL_DEVICE_ID"]
        os.environ["BLOG_APPROVAL_DEVICE_IDS"] = f"{self.device},{self.pixel}"

    def test_device_config_is_explicit_bounded_and_pinned_to_job(self):
        with patch.dict(os.environ, BLOG_APPROVAL_DEVICE_IDS=f"{self.device},{uuid4()}"):
            with self.assertRaises(ValueError):
                self.submit()
        self.pair()
        for value in ("", "*", self.device, f"{self.device},", f"{self.device},bad",
                      f"{self.device},{self.device.upper()}", f"{self.device},{self.pixel},{uuid4()}"):
            with patch.dict(os.environ, BLOG_APPROVAL_DEVICE_IDS=value), self.assertRaises(ValueError):
                self.submit()
        self.api.assert_not_called()
        self.submit()
        self.answer("yes", self.pixel)
        with patch.dict(os.environ, BLOG_APPROVAL_DEVICE_IDS=f"{self.device},{uuid4()}"), self.assertRaises(ValueError):
            self.step()
        os.environ["BLOG_APPROVAL_DEVICE_IDS"] = f"{self.pixel}, {self.device}"
        self.assertEqual(self.step()["approved_by"], self.pixel)

    def test_legacy_ledger_cannot_be_widened_by_enabling_pair(self):
        self.submit()
        with worker.ledger() as db:
            job = worker.load(db, self.key)
            job.pop("devices")
            worker.save(db, job, device=self.device)
        self.answer("yes")
        with patch.dict(os.environ):
            self.pair()
            with self.assertRaises(ValueError):
                self.step()
        self.assertEqual(self.step()["approved_by"], self.device)

    def test_iphone_wins_with_partial_fanout_no_repost_or_second_claim(self):
        self.pair()
        self.submit()
        self.msg["deliveries"].append(dict(device_id=self.pixel, status="failed"))
        self.assertEqual(self.step()["state"], "waiting")
        self.now += 3600
        self.answer("yes", self.device)
        self.assertEqual(self.step()["approved_by"], self.device)
        self.answer("no", self.pixel)
        self.assertEqual(self.step()["generation"], 1)
        self.claim_blog()
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        self.assertEqual(len(self.sent), 1)
        self.assertNotIn(self.pixel, json.dumps(self.sent))
        self.assertNotIn(self.device, json.dumps(self.sent))

    def test_pixel_wins_and_concurrent_duplicate_workers_get_one_claim(self):
        self.pair()
        self.submit()
        self.answer("yes", self.pixel)
        barrier = threading.Barrier(2)

        def resume():
            barrier.wait(timeout=5)
            self.step()
            try:
                return self.step(worker.start, self.note)["approved_by"]
            except ValueError:
                return "held"

        with ThreadPoolExecutor(2) as pool:
            attempts = [pool.submit(resume) for _ in range(2)]
            self.assertCountEqual([a.result() for a in attempts], [self.pixel, "held"])
        self.assertEqual(self.api.call_count, 2)  # One POST and one GET.
        self.assertTrue(self.step()["writing"])

    def test_shared_snooze_and_stale_generation_then_late_pixel_yes(self):
        self.pair()
        self.submit()
        self.msg["state"] = "snoozed"
        self.assertEqual(self.step()["state"], "waiting")
        with self.assertRaises(ValueError):
            self.step(worker.start, self.note)
        self.now += 3600
        self.answer("yes", self.pixel)
        with patch.dict(self.msg["metadata"], generation=0), self.assertRaises(ValueError):
            self.step()
        self.msg["deliveries"] = [dict(device_id=self.device, status="failed"),
                                  dict(device_id=self.pixel, status="sent")]
        self.assertEqual(self.step()["approved_by"], self.pixel)
        self.answer("no", self.device)
        self.assertEqual(self.step()["due"], self.now)
        self.assertEqual(len(self.sent), 1)

    def assert_ineligible_winner(self, channel, device):
        self.pair()
        self.submit()
        self.answer("yes", device, channel)
        self.assertEqual(self.step()["state"], "closed")
        self.answer("yes", self.pixel)
        self.assertEqual(self.step()["state"], "closed")
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        self.assertEqual(len(self.sent), 1)

    def test_unknown_device_cannot_approve(self):
        self.assert_ineligible_winner("app_action", str(uuid4()))

    def test_web_cannot_approve_even_with_pinned_id(self):
        self.assert_ineligible_winner("web", self.device)

    def test_api_cannot_approve_even_with_pinned_id(self):
        self.assert_ineligible_winner("api", self.device)

    def test_competing_answers_and_duplicate_workers_settle_only_once(self):
        self.pair()
        self.submit()
        barrier = threading.Barrier(2)

        def contend(action, device):
            barrier.wait(timeout=5)
            with worker.ledger() as db:
                # Give each poller its own competing answer. Even if the provider
                # changed its immutable result, only the first may be consumed.
                self.answer(action, device)
                job = worker.load(db, self.key)
                worker.poll(db, job)
                return job["state"]

        with ThreadPoolExecutor(2) as pool:
            yes = pool.submit(contend, "yes", self.pixel)
            no = pool.submit(contend, "no", self.device)
            self.assertEqual(yes.result(), no.result())
        self.assertIn(yes.result(), ("approved", "declined"))
        self.assertEqual(self.step()["state"], yes.result())
        self.assertEqual(len(self.sent), 1)
        self.assertEqual(self.api.call_count, 2)

    def test_native_event_without_expo_receipt_and_server_skew(self):
        self.submit()
        self.answer("yes")
        self.msg.pop("deliveries")
        for changes in ({"created_at": iso(self.now - 121)}, {"expires_at": iso(self.now + 86401)},
                        {"events": []}, {"events": self.msg["events"] * 2}):
            with patch.dict(self.msg, changes), self.assertRaises(ValueError):
                self.step()
        for delta in (-61, 121):
            with patch.dict(self.msg["response"], responded_at=iso(self.now + delta)), self.assertRaises(ValueError):
                self.step()
        self.msg["created_at"] = iso(self.now - 60)
        self.msg["response"]["responded_at"] = iso(self.now - 30)
        self.assertEqual(self.step()["state"], "approved")
        self.claim_blog()
        self.step()
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")

    def test_fast_server_never_advances_due_or_extends_expiry(self):
        self.submit()
        self.answer("yes")
        self.now += 86350
        self.msg["response"]["responded_at"] = self.msg["expires_at"]
        with self.assertRaises(ValueError):
            self.step()
        self.msg["response"]["responded_at"] = iso(self.now + 25)
        self.assertEqual(self.step()["due"], self.now + 25)
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        self.now += 50
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")

    def test_lock_collision_waits_for_release_then_guard_resumes_once(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.claim_blog()
        with (self.root / "lock").open("a") as lock:
            worker.fcntl.flock(lock, worker.fcntl.LOCK_EX)
            with patch.object(worker, "LOCK_WAIT", 0), self.assertRaises(TimeoutError):
                self.step()
            release = threading.Timer(0.15, worker.fcntl.flock, args=(lock, worker.fcntl.LOCK_UN))
            release.start()
            try:
                worker.guard(self.review, "fixture", self.review.read_bytes(), "stage")
            finally:
                release.join()
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        self.assertEqual(len(self.sent), 1)

    def test_real_http_rejection_classification(self):
        adapter = load_module("adapter", SCRIPTS / "pipeline_approval.py")
        with patch.object(adapter, "build_opener") as opener:
            for status, reason, expected in [(429, "send_rate_limit", adapter.Rejected),
                                             (429, "monthly_limit", adapter.Rejected),
                                             (409, "no_recipient", adapter.Rejected),
                                             (429, "proxy", HTTPError), (503, "send_rate_limit", HTTPError)]:
                body = io.BytesIO(json.dumps({"error": reason}).encode())
                opener.return_value.open.side_effect = HTTPError("https://example.test", status, "", {}, body)
                with self.assertRaises(expected):
                    adapter.api(payload={"title": "synthetic"})

    def test_rejected_prompt_allows_one_controlled_retry(self):
        self.api.side_effect = worker.Rejected()
        with self.assertRaises(worker.Rejected):
            self.submit()
        self.assertEqual(self.step()["state"], "send_rejected")
        with self.assertRaises(ValueError):
            self.step(worker.retry, "send")
        self.now += 60
        self.api.side_effect = self.transport
        self.assertEqual(self.step(worker.retry, "send")["generation"], 1)
        self.assertEqual(self.sent[0], self.api.call_args_list[-2].kwargs["payload"])
        with self.assertRaises(ValueError):
            self.step(worker.retry, "send")

    def test_retry_limit_and_retired_send_keep_tombstones(self):
        self.api.side_effect = worker.Rejected()
        with self.assertRaises(worker.Rejected):
            self.submit()
        self.now += 60
        with self.assertRaises(worker.Rejected):
            self.step(worker.retry, "send")
        self.now += 60
        with self.assertRaises(ValueError):
            self.step(worker.retry, "send")
        self.step(worker.reconcile, "send", "retired")
        with self.assertRaises(sqlite3.IntegrityError):
            self.submit()
        self.assertEqual(self.api.call_count, 2)

    def test_unknown_send_requires_matching_get_then_fresh_poll(self):
        self.api.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            self.submit()
        payload = self.api.call_args.kwargs["payload"]
        self.transport(payload=payload)
        self.answer("yes")
        self.api.side_effect = self.transport
        with self.assertRaises(ValueError):
            self.step(worker.retry, "send")
        with patch.dict(self.msg, metadata={}), self.assertRaises(ValueError):
            self.step(worker.reconcile, "send", self.msg["id"])
        self.assertEqual(self.step(worker.reconcile, "send", self.msg["id"])["state"], "waiting")
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        self.assertEqual(self.step()["state"], "approved")
        self.assertEqual(sum("payload" in c.kwargs for c in self.api.call_args_list), 1)

    def publish_blog(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.claim_blog()
        self.step(worker.reconcile, "blog", "live")

    def test_expired_live_finish_only_never_starts_social_or_guesses_claim(self):
        self.publish_blog()
        self.step(worker.claim, "x")
        self.now += 86401
        with self.assertRaises(ValueError):
            self.step(worker.claim, "linkedin")
        with self.assertRaises(ValueError):
            self.step(worker.finish)
        link = "https://x.com/example/status/123"
        self.step(worker.reconcile, "x", link)
        with contextlib.redirect_stdout(io.StringIO()) as out:
            worker.poll_all()
        self.assertEqual(out.getvalue().strip(), self.key)
        self.assertEqual(self.step(worker.finish)["linkedin"], "omitted")
        self.assertIn(link, self.sent[-1]["body"])
        self.assertIn("LinkedIn was not posted", self.sent[-1]["body"])
        with self.assertRaises(ValueError):
            self.step(worker.finish)
        self.assertEqual(len(self.sent), 2)

    def test_final_rejection_rechecks_live_before_single_retry(self):
        self.publish_blog()
        self.now += 86400
        self.api.side_effect = worker.Rejected()
        with self.assertRaises(worker.Rejected):
            self.step(worker.finish)
        self.assertEqual(self.step()["state"], "final_rejected")
        self.now += 60
        self.api.side_effect = self.transport
        with patch.dict(worker.GATE, verify_live=lambda *a, **kw: worker.check(False)), self.assertRaises(ValueError):
            self.step(worker.retry, "final")
        self.assertEqual(self.step(worker.retry, "final")["state"], "done")
        self.assertEqual(self.sent[-1]["body"].count("was not posted"), 2)
        with self.assertRaises(ValueError):
            self.step(worker.retry, "final")

    def test_private_gate_stale_article_review_and_cover(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.write()
        result = dict(image_bytes=make_valid_webp(), http_status=200, duration_ms=1)
        with patch.object(cover, "_call_openai_images", return_value=(result, None)), self.fresh(), \
                contextlib.redirect_stdout(io.StringIO()):
            cover.generate(self.run, "fixture", repo_root=self.root, env={"OPENAI_API_KEY": "fake"})
        raw = self.review.read_bytes()
        with self.assertRaises(ValueError):
            worker.guard(self.review, "fixture", raw, "install")
        self.step(worker.claim, "blog")
        worker.guard(self.review, "fixture", raw, "stage")
        for file in [self.review, self.run / "cover.webp", self.run / "candidate.mdx"]:
            data = file.read_bytes()
            file.write_bytes(data + b" ")
            with self.fresh(), self.assertRaises(ValueError):
                worker.guard(self.review, "fixture", raw, "push")
            file.write_bytes(data)
        self.now += 86400
        with self.fresh(), self.assertRaises(ValueError):
            worker.guard(self.review, "fixture", raw, "push")

    def test_install_stage_push_require_live_claim_even_when_flag_lost(self):
        repo = self.root.parent / ("fixture-" + self.key)
        repo.mkdir()
        self.addCleanup(shutil.rmtree, repo)
        (repo / "scripts").mkdir()
        (repo / "content/blog").mkdir(parents=True)
        for name in ["pipeline-gate.py", "pipeline-cover.py", "pipeline_approval.py", "pipeline-expandnote.mjs"]:
            shutil.copy(SCRIPTS / name, repo / "scripts")

        def git(*args):
            subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=a@example.test", *args],
                           cwd=repo, check=True, capture_output=True)

        def command(name, *args):
            return subprocess.run(["python3", "scripts/" + name, *args], cwd=repo,
                                  input=json.dumps({"note": self.note}).encode(), capture_output=True).returncode

        git("init", "-q")
        git("commit", "--allow-empty", "-qm", "base")
        git("update-ref", "refs/remotes/origin/main", "HEAD")
        # Exercise the actual CLI guard with a synthetic HOME.
        home = self.root / "home"
        home.mkdir()
        private = home / ".blog-approvals"
        private.mkdir(mode=0o700)
        with patch.object(worker, "ROOT", private):
            worker.initialize()
        self.run = self.run.rename(private / self.key)
        self.review = self.run / "review.json"
        with patch.dict(os.environ, HOME=str(home)), patch.object(worker, "ROOT", private):
            self.submit()
            install = ("pipeline-cover.py", "install", self.run, "fixture")
            stage = ("pipeline-gate.py", "stage", "fixture", self.review)
            push = ("pipeline-gate.py", "push", "fixture", self.review)
            self.assertNotEqual(command(*install), 0)
            self.assertFalse((repo / "content/blog/fixture.mdx").exists())
            self.answer("yes")
            self.step()
            self.claim_blog()
            with patch.dict(os.environ, BLOG_APPROVAL="0"):
                self.assertNotEqual(command(*install), 0)
            self.assertEqual(command(*install), 0)
            self.assertEqual(command(*stage), 0)
            git("commit", "-qm", "fixture")
            self.assertEqual(command(*push), 0)
            self.review.write_bytes(self.review.read_bytes() + b" ")
            self.assertNotEqual(command(*push), 0)

    def test_retired_claim_cannot_be_replayed_or_ledger_recreated(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.claim_blog()
        self.step(worker.reconcile, "blog", "abandoned")
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        with self.assertRaises(sqlite3.IntegrityError):
            self.submit()
        (self.root / "jobs.sqlite").unlink()
        with self.assertRaises(ValueError):
            self.submit()
        with self.assertRaises(ValueError):
            worker.initialize()

    def test_unknown_final_does_not_resend(self):
        self.submit()
        self.answer("yes")
        self.step()
        self.write()
        for target, result in [("blog", "live"), ("x", "omitted"), ("linkedin", "omitted")]:
            self.step(worker.claim, target)
            self.step(worker.reconcile, target, result)
        self.api.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            self.step(worker.finish)
        with self.assertRaises(ValueError):
            self.step(worker.finish)
        self.assertEqual(self.step()["state"], "final_unknown")
        self.assertEqual(self.api.call_count, 3)
        self.transport(payload=self.api.call_args.kwargs["payload"])
        self.api.side_effect = self.transport
        with self.assertRaises(ValueError):
            self.step(worker.retry, "final")
        self.msg["actions"] = []
        with patch.dict(self.msg, body="mismatch"), self.assertRaises(ValueError):
            self.step(worker.reconcile, "final", self.msg["id"])
        self.assertEqual(self.step(worker.reconcile, "final", self.msg["id"])["state"], "done")
        self.assertEqual(sum("payload" in c.kwargs for c in self.api.call_args_list), 2)

    def test_disabled_and_unknown_send_never_retried(self):
        with patch.dict(os.environ, BLOG_APPROVAL="0"), self.assertRaises(ValueError):
            self.submit()
        self.api.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            self.submit()
        self.assertEqual(self.step()["state"], "send_unknown")
        with self.assertRaises(sqlite3.IntegrityError):
            self.submit()
        self.assertEqual(self.api.call_count, 1)
        self.step(worker.reconcile, "send", "retired")
        with self.assertRaises(ValueError):
            self.step(worker.retry, "send")
        with self.assertRaises(sqlite3.IntegrityError):
            self.submit()
        self.assertEqual(self.step()["state"], "send_retired")

    def test_noon_approval_crash_partial_reconciliation_and_final_outbox(self):
        self.submit()
        self.now += 3600
        self.answer("yes")
        self.assertEqual(self.step()["due"], self.now)
        self.claim_blog()
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        with patch.dict(worker.GATE, verify_live=lambda *a, **kw: worker.check(False)):
            with self.assertRaises(ValueError):
                self.step(worker.reconcile, "blog", "live")
        self.step(worker.reconcile, "blog", "live")
        self.step(worker.claim, "x")
        with self.assertRaises(ValueError):
            self.step(worker.claim, "x")
        with self.assertRaises(ValueError):
            self.step(worker.reconcile, "x", "https://example.test/")
        link = "https://x.com/example/status/123"
        self.step(worker.reconcile, "x", link)
        self.step(worker.claim, "linkedin")
        with self.assertRaises(ValueError):
            self.step(worker.finish)
        self.step(worker.reconcile, "linkedin", "omitted")
        with patch.dict(worker.GATE, verify_live=lambda *a, **kw: worker.check(False)):
            with self.assertRaises(ValueError):
                self.step(worker.finish)
        self.assertEqual(len(self.sent), 1)
        self.assertEqual(self.step(worker.finish)["state"], "done")
        self.assertNotIn("actions", self.sent[-1])
        self.assertEqual(self.sent[-1]["body"].splitlines(),
                         [worker.GATE["LIVE"] + "/blog/fixture", link, "LinkedIn was not posted"])
        with self.assertRaises(ValueError):
            self.step(worker.finish)
        self.assertEqual(len(self.sent), 2)


class Diagnostics(unittest.TestCase):
    def test_timeout_resume_uses_same_fable_bytes_and_rejects_changed_brief(self):
        first = dict(type="result", is_error=False, subtype="success",
                     modelUsage={editor.FABLE: {}}, result=SYNTHETIC_MDX.decode())
        success = dict(status="SUCCESS", response=json.dumps(dict(make_report(), mdx=SYNTHETIC_MDX.decode())))
        def output(row):
            return subprocess.CompletedProcess([], 0, json.dumps(row), "")
        for failure, reason in [(subprocess.TimeoutExpired(["SECRET"], 600), "watchdog_600s"),
                                (output(dict(error="SECRET timed out")), "cli_timeout")]:
            with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stderr(io.StringIO()) as log, \
                    patch.object(editor.subprocess, "run", side_effect=[output(first), failure, output(success)]) as run:
                path = Path(folder)
                brief = path / "brief"
                original = "SECRET https://example.test/modular-harnesses"
                brief.write_text(original)
                args = SimpleNamespace(run_dir=path, public_brief=brief, confirm_public_input=True)
                with self.assertRaises(editor.LaneTimeout):
                    editor.editorial(args)
                self.assertFalse((path / "review.json").exists())
                brief.write_text(original + " changed")
                with self.assertRaises(ValueError):
                    editor.editorial(args)
                brief.write_text(original)
                editor.editorial(args)
                self.assertEqual([c.args[0][0] for c in run.call_args_list], ["claude", "agy", "agy"])
                self.assertEqual(run.call_args_list[1].args, run.call_args_list[2].args)
                self.assertEqual((path / "candidate.mdx").read_bytes(), SYNTHETIC_MDX)
                self.assertIn(reason, log.getvalue())
                self.assertIn("input_bytes=", log.getvalue())
                self.assertIn("elapsed_s=", log.getvalue())
                self.assertNotIn("SECRET", log.getvalue())
