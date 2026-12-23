"""One-shot Mini worker. Only the app-scoped GET can authorize publication."""
import argparse
from contextlib import closing, contextmanager
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import sqlite3
import sys
import time
from urllib.request import Request, build_opener
from uuid import UUID, uuid4

ROOT = Path.home() / ".blog-approvals"
GATE = runpy.run_path(str(Path(__file__).with_name("pipeline-gate.py")))
COVER = runpy.run_path(str(Path(__file__).with_name("pipeline-cover.py")))
ACTIONS = {
    1: [{"key": "publish_now", "label": "Publish now", "kind": "button"},
        {"key": "snooze", "label": "Snooze 1h", "kind": "snooze", "snooze_seconds": 3600},
        {"key": "more", "label": "More options", "kind": "button"}],
    2: [{"key": "publish_later", "label": "Publish in 1h", "kind": "button"},
        {"key": "skip", "label": "Skip", "kind": "button"}],
}
SOCIAL = {
    "x": r"https://x\.com/[A-Za-z0-9_]+/status/[0-9]+",
    "linkedin": r"https://www\.linkedin\.com/(?:feed/update/urn:li:(?:activity|share):[0-9]+|posts/[\w-]+)/?",
}


def check(condition):
    if not condition:
        raise ValueError("Approval hold")


def private_root():
    check(os.getenv("BLOG_APPROVAL") == "1" and not ROOT.is_symlink())
    check(COVER["_check_run_dir"](ROOT) == ROOT)
    check(not any((p / ".git").exists() for p in (ROOT, *ROOT.parents)))


def initialize():
    private_root()
    check(not any(ROOT.iterdir()))
    with closing(sqlite3.connect(ROOT / "jobs.sqlite")) as db:
        db.execute("CREATE TABLE jobs (id TEXT PRIMARY KEY, "
                   "slug TEXT UNIQUE, page TEXT UNIQUE, data TEXT NOT NULL)")


@contextmanager
def ledger():
    private_root()
    # Serialize short worker invocations, including the claim-before-send boundary.
    # Never hold a transaction or lock waiting for a human or a publisher.
    with (ROOT / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        file = ROOT / "jobs.sqlite"
        check(file.is_file() and not file.is_symlink())
        with closing(sqlite3.connect(file.as_uri() + "?mode=rw", uri=True)) as db:
            yield db


def save(db, job, **changes):
    job.update(changes)
    with db:
        db.execute("UPDATE jobs SET data=? WHERE id=?", (json.dumps(job), job["id"]))


def load(db, key):
    return json.loads(db.execute("SELECT data FROM jobs WHERE id=?", (key,)).fetchone()[0])


def directory(key):
    check(str(UUID(key)) == key)
    path = ROOT / key
    check(path == COVER["_check_run_dir"](path))
    return path


def fingerprint(path, slug):
    GATE["candidate"](slug)

    def read(name):
        file = path / name
        check(file.is_file() and not file.is_symlink())
        return file.read_bytes()

    draft, raw = read("candidate.mdx"), read("review.json")
    report = json.loads(raw)
    rel = GATE["_cover_asset_for_report"](report, slug)
    asset = read("cover" + Path(rel).suffix) if rel else None
    digest = GATE["validate"](draft, report, slug=slug, asset_bytes=asset)
    return {"mdx": digest, "review": hashlib.sha256(raw).hexdigest(),
            "asset": hashlib.sha256(asset).hexdigest() if rel else None}


def verify(job):
    check(job["device"] == device())
    check(fingerprint(directory(job["id"]), job["slug"]) == job["hashes"])


def guard(path, slug, raw, phase):
    """Called with the actual report bytes consumed by install/stage/push/live."""
    with ledger() as db:
        job = load(db, path.parent.name)
        check(path == directory(job["id"]) / "review.json" and slug == job["slug"])
        check(hashlib.sha256(raw).hexdigest() == job["hashes"]["review"])
        verify(job)
        check(job["blog"] == "claimed" or (phase == "live" and job["blog"] == "live"))
        if phase != "live":
            check(job["state"] == "approved")
            check(job["due"] <= time.time() < job["expires"])


def device():
    return str(UUID(os.environ["BLOG_APPROVAL_DEVICE_ID"]))


def api(message_id=None, payload=None):
    url = "https://ackpush.com/v1/messages"
    if message_id:
        url += "/" + str(UUID(message_id))
    token = os.environ["ACKPUSH_API_TOKEN"]
    check(token.strip())
    req = Request(url, data=json.dumps(payload).encode() if payload else None,
                  headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    with build_opener(GATE["NoRedirects"]()).open(req, timeout=10) as res:
        check(res.status == (201 if payload else 200))
        return json.loads(res.read(1_000_000))


def envelope(job):
    ref = job["id"]
    generation = job["generation"]
    return {"dedupe_key": f"blog:{ref}:{generation}", "thread_key": f"blog:{ref}",
            "metadata": {"source": "blog-approval", "ref": ref, "generation": generation}}


def prompt(db, job):
    verify(job)
    check(time.time() < job["expires"] and os.getenv("ACKPUSH_API_TOKEN", "").strip())
    body = {**envelope(job), "title": "Blog approval " + job["id"][:8],
            "body": "Review this private run on the Mini before approving blog and social posts.",
            "actions": ACTIONS[job["generation"]],
            "expires_at": datetime.fromtimestamp(job["expires"], timezone.utc).isoformat()}
    # Provider deduplication ends at settlement. An ambiguous POST stays held.
    save(db, job, state="send_unknown", message=None, sent=time.time())
    result = api(payload=body)
    save(db, job, state="waiting", message=str(UUID(result["id"])))


def submit(db, key, slug, page):
    check(os.getenv("ACKPUSH_API_TOKEN", "").strip())
    job = dict(id=key, slug=slug, page=str(UUID(page)), device=device(),
               hashes=fingerprint(directory(key), slug), generation=1,
               expires=int(time.time()) + 86400, state="prepared",
               blog=None, x=None, linkedin=None)
    with db:
        db.execute("INSERT INTO jobs VALUES (?,?,?,?)", (key, slug, job["page"], json.dumps(job)))
    prompt(db, job)


def seconds(value):
    # Postgres omits trailing zeros. Python 3.9 accepts only 3 or 6 fractional digits.
    value = re.sub(r"\.(\d{1,6})(?=Z|[+-])", lambda m: "." + m[1].ljust(6, "0"), value)
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    check(dt.tzinfo is not None)
    return dt.timestamp()


def poll(db, job):
    if job["state"] not in ("waiting", "approved") or job["blog"]:
        return
    if time.time() >= job["expires"]:
        save(db, job, state="expired")
        return
    verify(job)
    if job["state"] == "approved":
        return
    msg = api(message_id=job["message"])
    check(msg["id"] == job["message"] and all(msg[k] == v for k, v in envelope(job).items()))
    check(seconds(msg["expires_at"]) == job["expires"])
    if msg["state"] in ("expired", "failed", "canceled"):
        save(db, job, state="closed")
        return
    if msg["state"] != "answered":  # Includes native snooze and redelivery.
        return
    response = msg["response"]
    if isinstance(response, list):
        response, = response
    action = response["action_key"]
    allowed = ACTIONS[job["generation"]]
    check(any(a["key"] == action and a["kind"] == "button" for a in allowed))
    check(len(msg["actions"]) == len(allowed) and all(
        any(all(actual.get(k) == v for k, v in a.items()) for actual in msg["actions"])
        for a in allowed))
    event, = [e for e in msg["events"] if e["to_state"] == "answered"]
    check(response["channel"] == "app_action" and event["data"]["device_id"] == job["device"]
          and event["data"]["action_key"] == action)
    answered = seconds(response["responded_at"])
    check(job["sent"] <= seconds(msg["created_at"]) <= answered <= time.time() < job["expires"])
    if not any(d["device_id"] == job["device"] and d["status"] == "delivered"
               for d in msg["deliveries"]):
        return  # Expo receipts can lag the answer.
    if action == "more":
        job.update(generation=2, previous=job["message"])
        prompt(db, job)
    elif action == "skip":
        save(db, job, state="skipped")
    else:
        save(db, job, state="approved", action=action, answered=answered,
             due=answered + (3600 if action == "publish_later" else 0))


def live(job):
    verify(job)
    url = GATE["LIVE"] + "/blog/" + job["slug"]
    GATE["verify_live"](url, job["hashes"]["mdx"], attempts=1)
    return url


def claim(db, job, target):
    verify(job)
    check(job["state"] == "approved" and job["due"] <= time.time() < job["expires"])
    check(job[target] is None)
    if target != "blog":
        check(job["blog"] == "live")
        live(job)
        check(time.time() < job["expires"])
    else:
        check(not any(json.loads(row[0])["blog"] == "claimed"
                      for row in db.execute("SELECT data FROM jobs")))
    save(db, job, **{target: "claimed"})


def reconcile(db, job, target, receipt):
    check(job[target] == "claimed")
    if target == "blog":
        if receipt == "abandoned":
            # Operator-confirmed nonpublication. Keep both uniqueness tombstones.
            save(db, job, state="closed", blog="abandoned")
            return
        check(receipt == "live")
        live(job)
    else:
        check(receipt == "omitted" or re.fullmatch(SOCIAL[target], receipt, re.ASCII))
    save(db, job, **{target: receipt})


def finish(db, job):
    check(job["blog"] == "live" and job["state"] == "approved")
    links = [live(job)]
    for key in SOCIAL:
        check(job[key] and job[key] != "claimed")
        if job[key] != "omitted":
            links.append(job[key])
    check(os.getenv("ACKPUSH_API_TOKEN", "").strip())
    save(db, job, state="final_unknown")
    result = api(payload={"title": "Blog published", "body": "\n".join(links),
                          "url": links[0], "dedupe_key": "published:" + job["id"]})
    save(db, job, state="done", final=str(UUID(result["id"])))


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("init")
    commands.add_parser("new")
    commands.add_parser("poll")
    for name in ("submit", "claim", "reconcile", "finish", "status"):
        cmd = commands.add_parser(name)
        cmd.add_argument("key")
        if name == "submit":
            cmd.add_argument("slug")
            cmd.add_argument("page")
        if name in ("claim", "reconcile"):
            cmd.add_argument("target", choices=["blog", *SOCIAL])
        if name == "reconcile":
            cmd.add_argument("receipt")
    args = parser.parse_args()
    if args.command == "init":
        initialize()
        return
    with ledger() as db:
        if args.command == "new":
            path = ROOT / str(uuid4())
            path.mkdir(mode=0o700)
            print(path.name)
        elif args.command == "submit":
            submit(db, args.key, args.slug, args.page)
        elif args.command == "poll":
            for row in db.execute("SELECT data FROM jobs").fetchall():
                job = json.loads(row[0])
                try:
                    poll(db, job)
                    if (job["state"] == "approved" and job["due"] <= time.time() < job["expires"]
                            and all(job[t] != "claimed" for t in ("blog", *SOCIAL))):
                        print(job["id"])
                except Exception:
                    print("Approval held", file=sys.stderr)
        else:
            job = load(db, args.key)
            if args.command == "claim":
                claim(db, job, args.target)
                if args.target == "blog":
                    # Hand off privately. Never put the queue page or slug on stdout.
                    COVER["_atomic_write_private"](
                        directory(args.key) / "publication.json",
                        json.dumps({"slug": job["slug"], "page": job["page"]}).encode())
            elif args.command == "reconcile":
                reconcile(db, job, args.target, args.receipt)
            elif args.command == "finish":
                finish(db, job)
            else:
                print(job["state"], *(job[t] if job[t] in (None, "claimed", "live", "omitted", "abandoned")
                                      else "posted" for t in ("blog", *SOCIAL)))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit("Approval held. Check private state before taking any further action.")
