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
        self.root = Path(enter(tempfile.TemporaryDirectory())).resolve()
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
        self.review.write_text(json.dumps(make_report()))
        (self.run / "candidate.mdx").write_bytes(SYNTHETIC_MDX)
        self.sent = []

    def transport(self, message_id=None, payload=None):
        if payload:
            self.sent.append(payload)
            self.msg = dict(payload, id=str(uuid4()), state="sent", created_at=iso(self.now),
                            deliveries=[dict(status="delivered", device_id=self.device)])
            return {"id": self.msg["id"], "state": "queued"}
        return self.msg

    def submit(self):
        with worker.ledger() as db:
            worker.submit(db, self.key, "fixture", self.page)

    def step(self, fn=worker.poll, *args):
        # Reopen durable state between every operation, including uncertain sends.
        with worker.ledger() as db:
            job = worker.load(db, self.key)
            fn(db, job, *args)
            return job

    def answer(self, action, device=None, channel="app_action"):
        self.msg.update(state="answered",
                        response=dict(action_key=action, responded_at=iso(self.now), channel=channel),
                        events=[dict(to_state="answered", data=dict(device_id=device or self.device, action_key=action))])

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
        self.assertEqual(self.msg["actions"][1]["snooze_seconds"], 3600)
        for state in ["sent", "snoozed", "queued", "sent"]:
            self.msg["state"] = state
            self.assertEqual(self.step()["state"], "waiting")
            with self.assertRaises(ValueError):
                self.step(worker.claim, "blog")
        self.now += 86400
        self.answer("publish_now")
        self.assertEqual(self.step()["state"], "expired")
        self.assertEqual(len(self.sent), 1)

    def test_more_rejects_old_message_skip_is_terminal(self):
        self.submit()
        old = self.msg
        self.answer("more")
        self.assertEqual(self.step()["generation"], 2)
        self.assertEqual(len(self.msg["actions"]), 2)
        new, self.msg = self.msg, old
        self.answer("publish_now")
        with self.assertRaises(ValueError):
            self.step()
        self.msg = new
        self.answer("skip")
        self.assertEqual(self.step()["state"], "skipped")
        self.answer("publish_later")
        self.assertEqual(self.step()["state"], "skipped")
        self.assertEqual(len(self.sent), 2)

    def test_delayed_response_and_duplicate_poll(self):
        self.submit()
        self.answer("more")
        self.step()
        self.assertNotIn("send_at", self.msg)
        self.now += 123
        self.answer("publish_later")
        self.msg["response"] = [self.msg["response"]]
        due = self.now + 3600
        self.now += 300
        self.assertEqual(self.step()["due"], due)
        self.assertEqual(self.step()["due"], due)
        self.now = due - 1
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        self.now += 1
        self.step(worker.claim, "blog")

    def test_wrong_action_generation_or_missing_receipt(self):
        self.submit()
        for key, value in (("id", str(uuid4())), ("metadata", {}), ("actions", [])):
            self.answer("publish_now")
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
        self.answer("publish_now", self.pixel)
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
        self.answer("publish_now")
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
        self.answer("publish_now", self.device)
        self.assertEqual(self.step()["approved_by"], self.device)
        self.answer("more", self.pixel)
        self.assertEqual(self.step()["generation"], 1)
        self.step(worker.claim, "blog")
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")
        self.assertEqual(len(self.sent), 1)
        self.assertNotIn(self.pixel, json.dumps(self.sent))
        self.assertNotIn(self.device, json.dumps(self.sent))

    def test_pixel_wins_and_concurrent_duplicate_workers_get_one_claim(self):
        self.pair()
        self.submit()
        self.answer("publish_now", self.pixel)
        barrier = threading.Barrier(2)

        def resume():
            barrier.wait(timeout=5)
            self.step()
            try:
                return self.step(worker.claim, "blog")["approved_by"]
            except ValueError:
                return "held"

        with ThreadPoolExecutor(2) as pool:
            attempts = [pool.submit(resume) for _ in range(2)]
            self.assertCountEqual([a.result() for a in attempts], [self.pixel, "held"])
        self.assertEqual(self.api.call_count, 2)  # One POST and one GET.
        self.assertEqual(self.step()["blog"], "claimed")

    def test_shared_snooze_and_more_then_pixel_can_approve_only_generation_two(self):
        self.pair()
        self.submit()
        self.msg["state"] = "snoozed"
        self.assertEqual(self.step()["state"], "waiting")
        self.now += 3600
        self.answer("more", self.device)
        old = self.msg
        self.assertEqual(self.step()["generation"], 2)
        second, self.msg = self.msg, old
        self.answer("publish_now", self.pixel)
        with self.assertRaises(ValueError):
            self.step()
        self.msg = second
        self.msg["deliveries"] = [dict(device_id=self.device, status="failed"),
                                  dict(device_id=self.pixel, status="sent")]
        self.answer("publish_later", self.pixel)
        self.assertEqual(self.step()["approved_by"], self.pixel)
        self.answer("skip", self.device)
        self.assertEqual(self.step()["due"], self.now + 3600)
        self.assertEqual(len(self.sent), 2)

    def assert_ineligible_winner(self, channel, device):
        self.pair()
        self.submit()
        self.answer("publish_now", device, channel)
        self.assertEqual(self.step()["state"], "closed")
        self.answer("publish_now", self.pixel)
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
        self.answer("more")
        self.step()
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
            delayed = pool.submit(contend, "publish_later", self.pixel)
            skip = pool.submit(contend, "skip", self.device)
            self.assertEqual(delayed.result(), skip.result())
        self.assertIn(delayed.result(), ("approved", "skipped"))
        self.assertEqual(self.step()["state"], delayed.result())
        self.assertEqual(len(self.sent), 2)
        self.assertEqual(self.api.call_count, 4)  # One POST and GET per generation.

    def test_native_event_without_expo_receipt_and_server_skew(self):
        self.submit()
        self.answer("publish_now")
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
        self.step(worker.claim, "blog")
        self.step()
        with self.assertRaises(ValueError):
            self.step(worker.claim, "blog")

    def test_fast_server_never_advances_due_or_extends_expiry(self):
        self.submit()
        self.answer("publish_now")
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
        self.answer("publish_now")
        self.step()
        self.step(worker.claim, "blog")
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

    def test_rejected_second_prompt_allows_one_controlled_retry(self):
        self.submit()
        self.answer("more")
        first = self.msg
        self.api.side_effect = [first, worker.Rejected()]
        with self.assertRaises(worker.Rejected):
            self.step()
        self.assertEqual(self.step()["state"], "send_rejected")
        with self.assertRaises(ValueError):
            self.step(worker.retry, "send")
        self.now += 60
        self.api.side_effect = self.transport
        self.assertEqual(self.step(worker.retry, "send")["generation"], 2)
        self.assertEqual(self.sent[1], self.api.call_args_list[-2].kwargs["payload"])
        with self.assertRaises(ValueError):
            self.step(worker.retry, "send")
        self.msg = first
        with self.assertRaises(ValueError):
            self.step()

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
        self.answer("publish_now")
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
        self.answer("publish_now")
        self.step()
        self.step(worker.claim, "blog")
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
        result = dict(image_bytes=make_valid_webp(), http_status=200, duration_ms=1)
        with patch.object(cover, "_call_openai_images", return_value=(result, None)), \
                contextlib.redirect_stdout(io.StringIO()):
            cover.generate(self.run, "fixture", repo_root=self.root, env={"OPENAI_API_KEY": "fake"})
        self.submit()
        raw = self.review.read_bytes()
        with self.assertRaises(ValueError):
            worker.guard(self.review, "fixture", raw, "install")
        self.answer("publish_now")
        self.step()
        self.step(worker.claim, "blog")
        worker.guard(self.review, "fixture", raw, "stage")
        for file in [self.review, self.run / "cover.webp", self.run / "candidate.mdx"]:
            data = file.read_bytes()
            file.write_bytes(data + b" ")
            with self.assertRaises(ValueError):
                worker.guard(self.review, "fixture", raw, "push")
            file.write_bytes(data)
        self.now += 86400
        with self.assertRaises(ValueError):
            worker.guard(self.review, "fixture", raw, "push")

    def test_install_stage_push_require_live_claim_even_when_flag_lost(self):
        repo = self.root.parent / ("fixture-" + self.key)
        repo.mkdir()
        self.addCleanup(shutil.rmtree, repo)
        (repo / "scripts").mkdir()
        (repo / "content/blog").mkdir(parents=True)
        for name in ["pipeline-gate.py", "pipeline-cover.py", "pipeline_approval.py"]:
            shutil.copy(SCRIPTS / name, repo / "scripts")

        def git(*args):
            subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=a@example.test", *args],
                           cwd=repo, check=True, capture_output=True)

        def command(name, *args):
            return subprocess.run(["python3", "scripts/" + name, *args], cwd=repo,
                                  capture_output=True).returncode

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
            self.answer("publish_now")
            self.step()
            self.step(worker.claim, "blog")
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
        self.answer("publish_now")
        self.step()
        self.step(worker.claim, "blog")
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
        self.answer("publish_now")
        self.step()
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
        self.answer("publish_now")
        self.assertEqual(self.step()["due"], self.now)
        self.step(worker.claim, "blog")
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
