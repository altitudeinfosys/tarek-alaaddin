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
import subprocess
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, build_opener
from uuid import UUID, uuid4

CLOCK_SKEW = 120
LOCK_WAIT = 30
ROOT = Path.home() / ".blog-approvals"
GATE = runpy.run_path(str(Path(__file__).with_name("pipeline-gate.py")))
COVER = runpy.run_path(str(Path(__file__).with_name("pipeline-cover.py")))
ACTIONS = [
    {"key": "yes", "label": "Yes", "kind": "button"},
    {"key": "no", "label": "No", "kind": "button"},
    {"key": "snooze", "label": "Snooze 1h", "kind": "snooze", "snooze_seconds": 3600},
]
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
        deadline = time.monotonic() + LOCK_WAIT
        while True:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    raise TimeoutError("Ledger busy") from None
                time.sleep(0.1)
        file = ROOT / "jobs.sqlite"
        check(file.is_file() and not file.is_symlink())
        with closing(sqlite3.connect(file.as_uri() + "?mode=rw", uri=True)) as db:
            yield db


def save(db, job, **changes):
    job.update(changes)
    with db:
        db.execute("UPDATE jobs SET data=? WHERE id=?", (json.dumps(job), job["id"]))


def load(db, key):
    job = json.loads(db.execute("SELECT data FROM jobs WHERE id=?", (key,)).fetchone()[0])
    if "devices" not in job:
        # Existing single-phone jobs retain exactly their original authorization.
        job["devices"] = [job.pop("device")]
    return job


def directory(key):
    check(str(UUID(key)) == key)
    path = ROOT / key
    check(path == COVER["_check_run_dir"](path))
    return path


def fingerprint(path, slug, *, editorial=None):
    GATE["candidate"](slug)

    def read(name):
        file = path / name
        check(file.is_file() and not file.is_symlink())
        return file.read_bytes()

    draft, raw = read("candidate.mdx"), read("review.json")
    report = json.loads(raw)
    if editorial is not None:
        check(editorial_digest(report) == editorial)
    rel = GATE["_cover_asset_for_report"](report, slug)
    asset = read("cover" + Path(rel).suffix) if rel else None
    digest = GATE["validate"](draft, report, slug=slug, asset_bytes=asset)
    return {"mdx": digest, "review": hashlib.sha256(raw).hexdigest(),
            "asset": hashlib.sha256(asset).hexdigest() if rel else None}


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def source(note):
    """Bind the fields used from getNote. Never persist the note body."""
    check(note["is_locked"] is False and note["is_archived"] is False and note["deleted_at"] is None)
    tags = note["tags"]
    check(isinstance(tags, list) and all(isinstance(t, str) for t in tags))
    check("tarekalaaddin" in tags and "done" not in tags)
    note_id = str(UUID(note["id"]))
    seconds(note["updated_at"])
    text = note["content"]
    check(isinstance(text, str) and type(note["sync_version"]) is int)
    title = (note["title"] or "").strip()
    if not title or title == "Untitled":
        title = next((line for line in text.splitlines() if line.strip()), "").lstrip(" #*-")[:100].strip()
    check(title and title != "Untitled" and title.isprintable()
          and len(title.encode("utf-16-le")) <= 400)
    revision = digest([note_id, note["updated_at"], note["sync_version"], note["title"], text, sorted(tags)])
    return {"id": note_id, "title": title, "revision": revision}


def read_notes(note_id=None):
    """Under the ledger lock, serialize even the client's rotating session refresh."""
    client = Path(os.environ["BLOG_EXPANDNOTE_CLIENT"])
    check(client.is_absolute() and client.is_file() and not client.stat().st_mode & 0o022)
    nonce = str(uuid4())
    cmd = ["node", str(Path(__file__).resolve().with_name("pipeline-expandnote.mjs")), str(client), nonce]
    if note_id is not None:
        cmd.append(str(UUID(note_id)))
    env = {k: os.environ[k] for k in ("HOME", "PATH", "SUPABASE_URL", "SUPABASE_ANON_KEY",
                                     "EXPANDNOTE_CREDENTIALS_PATH") if k in os.environ}
    result = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True,
                            timeout=20, check=True, env=env, cwd=ROOT)
    data = json.loads(result.stdout)
    check(data["nonce"] == nonce and isinstance(data["notes"], list))
    return data["notes"]


def fresh_note(note_id):
    rows = read_notes(note_id)
    if not rows:
        return {}  # Missing or ineligible. Latch a source hold for existing jobs.
    note, = rows
    check(note["id"] == note_id and note["deleted_at"] is None)
    return note


def inbox(db):
    seen = {json.loads(row[0]).get("source", {}).get("id")
            for row in db.execute("SELECT data FROM jobs")}
    for note in sorted(read_notes(), key=lambda n: seconds(n["updated_at"])):
        if note["id"] in seen or "done" in note["tags"]:
            continue
        topic = source(note)
        print(topic["id"], topic["revision"])


def verify(job):
    # Pre-topic jobs cannot grant permission under the new policy.
    check(job.get("source") and job["devices"] == device_ids())
    if job.get("blog") in ("claimed", "live"):
        check(fingerprint(directory(job["id"]), job["slug"]) == job["hashes"])


def authorized(job):
    verify(job)
    check(job["state"] == "approved" and job["action"] == "yes"
          and job["approved_by"] in job["devices"]
          and job["due"] <= time.time() < job["expires"])


def unchanged(db, job, note):
    try:
        check(source(note) == job["source"])
    except (ValueError, KeyError, TypeError, AttributeError):
        if job["blog"] == "live":
            # Already published. Stop new shares but preserve live completion reporting.
            save(db, job, **{t: "omitted" for t in SOCIAL if job[t] is None})
        else:
            save(db, job, state="source_hold")
        raise ValueError("Source hold") from None


def start(db, job, note):
    authorized(job)
    check(not job.get("writing") and not job["blog"])
    unchanged(db, job, note)
    path = directory(job["id"])
    check(not any((path / name).exists() for name in ("candidate.mdx", "review.json", "public-brief.txt")))
    save(db, job, writing=True)


def editorial_digest(report):
    # Cover generation changes only the reversible front matter and these fields.
    original = dict(report)
    cover = original.pop("cover", None)
    if cover:
        original["sha256"] = cover["editorial_sha256"]
    return digest(original)


def guard(path, slug, raw, phase):
    """Require a topic claim before models, then bind only gate-verified output."""
    with ledger() as db:
        job = load(db, path.parent.name)
        run = directory(job["id"])
        check(path == run / "review.json" and (slug is None or slug == job["slug"]))
        if phase == "live":
            verify(job)
        else:
            authorized(job)
        if phase in ("editorial", "resume_editorial", "cover", "resume_cover", "neon", "push"):
            unchanged(db, job, fresh_note(job["source"]["id"]))
            authorized(job)  # The client read may have crossed the deadline.
        if phase == "neon":
            check(job.get("stage") == "editing" and not job["blog"])
            return
        if phase in ("editorial", "resume_editorial", "fable_failed", "neon_failed",
                     "reviewed", "cover", "resume_cover", "cover_failed", "covered"):
            check(job.get("writing") and not job["blog"])
            stage = job.get("stage")
            retry = phase.startswith("resume_")
            if retry:
                check(not job.get("resumed"))
            if phase in ("editorial", "resume_editorial"):
                brief = hashlib.sha256(raw).hexdigest()
                checkpoint = run / "neon-retry.json"
                check(not job.get("editorial") and not checkpoint.is_symlink())
                if retry:
                    check(stage in ("fable_failed", "neon_failed") and job["brief"] == brief)
                    if stage == "neon_failed":
                        check(hashlib.sha256(checkpoint.read_bytes()).hexdigest() == job["checkpoint"])
                else:
                    check(not stage and not job.get("brief"))
                check(checkpoint.exists() == (stage == "neon_failed"))
                save(db, job, brief=brief, stage="editing", resumed=retry)
            elif phase in ("fable_failed", "neon_failed"):
                check(stage == "editing")
                save(db, job, stage=phase, checkpoint=hashlib.sha256(raw).hexdigest())
            elif phase == "reviewed":
                check(stage == "editing" and not job.get("editorial"))
                save(db, job, stage="reviewed", editorial=editorial_digest(json.loads(raw)))
            elif phase in ("cover", "resume_cover"):
                check(stage == ("cover_failed" if retry else "reviewed"))
                check(job["editorial"] == editorial_digest(json.loads(raw)))
                save(db, job, stage="covering", resumed=retry or job["resumed"])
            else:
                check(stage == "covering")
                save(db, job, stage=phase)
            return
        check(job["blog"] == "claimed" or (phase == "live" and job["blog"] == "live"))
        check(hashlib.sha256(raw).hexdigest() == job["hashes"]["review"])


def device_ids():
    """Pin one legacy phone or an explicit pair, independent of ordering."""
    pair = os.getenv("BLOG_APPROVAL_DEVICE_IDS")
    single = os.getenv("BLOG_APPROVAL_DEVICE_ID")
    check((pair is None) != (single is None))
    values = pair.split(",") if pair is not None else [single]
    check(len(values) == (2 if pair is not None else 1))
    ids = sorted(str(UUID(value.strip())) for value in values)
    check(len(set(ids)) == len(ids))
    return ids


class Rejected(ValueError):
    """AckPush explicitly rejected this POST before enqueueing."""


def api(message_id=None, payload=None):
    url = "https://ackpush.com/v1/messages"
    if message_id:
        url += "/" + str(UUID(message_id))
    token = os.environ["ACKPUSH_API_TOKEN"]
    check(token.strip())
    req = Request(url, data=json.dumps(payload).encode() if payload else None,
                  headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    try:
        response = build_opener(GATE["NoRedirects"]()).open(req, timeout=10)
    except HTTPError as error:
        # Only known API rejections. Proxy errors, unrecognized bodies, 5xx,
        # malformed successes and lost responses leave the durable unknown state.
        with error:
            if payload and error.code in (400, 401, 409, 429):
                body = json.loads(error.read(4096))
                if (error.code, body.get("error")) in {
                    (400, "invalid_request"), (401, "unauthorized"), (409, "no_recipient"),
                    (429, "send_rate_limit"), (429, "monthly_limit"),
                } and "id" not in body:
                    raise Rejected() from None
        raise
    with response as res:
        check(res.status == (201 if payload else 200))
        return json.loads(res.read(1_000_000))


def envelope(job):
    ref = job["id"]
    generation = job["generation"]
    scope = digest([job["source"], job["page"], job["slug"], job["share"], job["delay"]])
    targets = " and ".join({"x": "X", "linkedin": "LinkedIn"}[t] for t in job["share"])
    sharing = f" Share on {targets} after verification." if targets else " Blog only."
    when = " in one hour" if job["delay"] else ""
    return {"dedupe_key": f"blog:{ref}:{generation}", "thread_key": f"blog:{ref}",
            "title": job["source"]["title"],
            "body": f"Start writing{when} and publish if editorial checks pass?" + sharing,
            "metadata": {"source": "blog-approval", "ref": ref, "generation": generation,
                         "scope": scope}}


def send(db, job, kind, body, **changes):
    # Provider deduplication ends at settlement. Commit uncertainty before I/O.
    save(db, job, state=kind + "_unknown", **changes)
    try:
        result = api(payload=body)
    except Rejected:
        save(db, job, state=kind + "_rejected", retry_after=time.time() + 60)
        raise
    return str(UUID(result["id"]))


def prompt(db, job):
    verify(job)
    check(time.time() < job["expires"] and os.getenv("ACKPUSH_API_TOKEN", "").strip())
    body = {**envelope(job), "actions": ACTIONS,
            "expires_at": datetime.fromtimestamp(job["expires"], timezone.utc).isoformat()}
    message = send(db, job, "send", body, message=None, sent=time.time())
    save(db, job, state="waiting", message=message)


def submit(db, key, slug, page, note, *, share=(), delay=False):
    check(os.getenv("ACKPUSH_API_TOKEN", "").strip())
    GATE["candidate"](slug)
    topic = source(note)
    # No schema change. The ledger lock serializes this check and INSERT across slots.
    if any(json.loads(row[0]).get("source", {}).get("id") == topic["id"]
           for row in db.execute("SELECT data FROM jobs")):
        raise sqlite3.IntegrityError("Source already queued")
    check(not any(directory(key).iterdir()) and set(share) <= SOCIAL.keys())
    job = dict(id=key, slug=slug, page=str(UUID(page)), devices=device_ids(),
               source=topic, share=sorted(set(share)), delay=3600 if delay else 0, generation=1,
               expires=int(time.time()) + 86400, state="prepared", blog=None,
               **{t: None if t in share else "omitted" for t in SOCIAL})
    with db:
        db.execute("INSERT INTO jobs VALUES (?,?,?,?)", (key, slug, job["page"], json.dumps(job)))
    # Private lookup for a later T3 session. Approval always comes from the ledger.
    COVER["_atomic_write_private"](
        ROOT / (key + ".json"),
        json.dumps(dict(note_id=topic["id"], page=job["page"], slug=slug, share=job["share"])).encode())
    prompt(db, job)


def seconds(value):
    # Postgres omits trailing zeros. Python 3.9 accepts only 3 or 6 fractional digits.
    value = re.sub(r"\.(\d{1,6})(?=Z|[+-])", lambda m: "." + m[1].ljust(6, "0"), value)
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    check(dt.tzinfo is not None)
    return dt.timestamp()


def check_prompt(job, msg, message_id):
    check(msg["id"] == message_id and all(msg[k] == v for k, v in envelope(job).items()))
    check(seconds(msg["expires_at"]) == job["expires"])
    check(job["sent"] - CLOCK_SKEW <= seconds(msg["created_at"]) <= time.time() + CLOCK_SKEW)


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
    check_prompt(job, msg, job["message"])
    if msg["state"] in ("expired", "failed", "canceled"):
        save(db, job, state="closed")
        return
    if msg["state"] != "answered":  # Includes native snooze and redelivery.
        return
    response = msg["response"]
    if isinstance(response, list):
        response, = response
    action = response["action_key"]
    allowed = ACTIONS
    check(any(a["key"] == action and a["kind"] == "button" for a in allowed))
    check(len(msg["actions"]) == len(allowed) and all(
        any(all(actual.get(k) == v for k, v in a.items()) for actual in msg["actions"])
        for a in allowed))
    event, = [e for e in msg["events"] if e["to_state"] == "answered"]
    # AckPush settles one response per message across all devices. An ineligible
    # winner consumes the message too. Never solicit or accept a replacement.
    winner = event["data"].get("device_id")
    if response["channel"] != "app_action" or winner not in job["devices"]:
        save(db, job, state="closed")
        return
    check(event["data"]["action_key"] == action)
    answered = seconds(response["responded_at"])
    # apply_action authenticates the recipient device and writes the event.
    # An Expo receipt can lag or be lost even after this native answer.
    now = time.time()
    check(seconds(msg["created_at"]) <= answered < job["expires"])
    check(answered <= now + CLOCK_SKEW and now < job["expires"])
    if action == "no":
        save(db, job, state="declined")
    elif action == "yes":
        save(db, job, state="approved", action=action, answered=answered, approved_by=winner,
             due=answered + job["delay"])


def live(job):
    verify(job)
    url = GATE["LIVE"] + "/blog/" + job["slug"]
    GATE["verify_live"](url, job["hashes"]["mdx"], attempts=1)
    return url


def claim(db, job, target, note):
    authorized(job)
    check(job.get("writing") and job[target] is None)
    unchanged(db, job, note)
    if target != "blog":
        check(target in job["share"] and job["blog"] == "live")
        live(job)
        check(time.time() < job["expires"])
    else:
        check(not any(json.loads(row[0])["blog"] == "claimed"
                      for row in db.execute("SELECT data FROM jobs")))
        run = directory(job["id"])
        check(job.get("editorial") and job.get("stage") in ("reviewed", "covered", "cover_failed"))
        job["hashes"] = fingerprint(run, job["slug"], editorial=job["editorial"])
    save(db, job, **{target: "claimed"})


def reconcile_send(db, job, kind, receipt):
    check(job["state"] in (kind + "_unknown", kind + "_rejected"))
    if receipt == "retired":
        save(db, job, state=kind + "_retired")
        return
    check(job["state"] == kind + "_unknown")
    verify(job)
    message_id = str(UUID(receipt))
    msg = api(message_id=message_id)
    if kind == "send":
        check_prompt(job, msg, message_id)
        # Attaching a lost POST result never consumes an answer. Poll again.
        save(db, job, state="waiting", message=message_id)
    else:
        check(msg["id"] == message_id and msg["actions"] == [])
        check(all(msg[k] == v for k, v in final_body(job).items()))
        save(db, job, state="done", final=message_id)


def reconcile(db, job, target, receipt):
    if target in ("send", "final"):
        return reconcile_send(db, job, target, receipt)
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


def final_body(job):
    url = GATE["LIVE"] + "/blog/" + job["slug"]
    lines = [url]
    for key, label in (("x", "X"), ("linkedin", "LinkedIn")):
        receipt = job[key]
        check(receipt and receipt != "claimed")
        lines.append(label + " was not posted" if receipt == "omitted" else receipt)
    return {"title": "Blog published", "body": "\n".join(lines),
            "url": url, "dedupe_key": "published:" + job["id"]}


def finish(db, job):
    check(job["blog"] == "live" and job["state"] == "approved")
    check(os.getenv("ACKPUSH_API_TOKEN", "").strip())
    if time.time() >= job["expires"]:
        # No claim means no attempt. Never infer an outcome for an in-flight post.
        for key in SOCIAL:
            if job[key] is None:
                job[key] = "omitted"
    body = final_body(job)
    live(job)
    final = send(db, job, "final", body)
    save(db, job, state="done", final=final)


def retry(db, job, kind, note=None):
    check(job["state"] == kind + "_rejected" and time.time() >= job["retry_after"])
    # One explicit retry per prompt generation and one for the final outbox.
    attempt = f"{kind}:{job['generation']}"
    check(job.get("retried") != attempt)
    job["retried"] = attempt  # Committed with the next pre-send marker.
    if kind == "send":
        unchanged(db, job, note)
        prompt(db, job)
    else:
        job["state"] = "approved"
        finish(db, job)


def poll_all():
    # Release between jobs, and always reload after locking. Two concurrent
    # sweeps cannot overwrite a writing or publication claim.
    with ledger() as db:
        keys = [key for key, data in db.execute("SELECT id, data FROM jobs")
                if json.loads(data)["state"] in ("waiting", "approved")]
    for key in keys:
        try:
            with ledger() as db:
                job = load(db, key)
                poll(db, job)
                now = time.time()
                if (job["state"] == "approved" and job["due"] <= now
                        and (not job.get("writing") or job["blog"] == "live")
                        and (now < job["expires"] or job["blog"] == "live")
                        and all(job[t] != "claimed" for t in ("blog", *SOCIAL))):
                    print(key)
        except Exception:
            print("Approval held", file=sys.stderr)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("init")
    commands.add_parser("new")
    commands.add_parser("poll")
    commands.add_parser("inbox")
    for name in ("submit", "start", "claim", "reconcile", "finish", "status", "retry"):
        cmd = commands.add_parser(name)
        cmd.add_argument("key")
        if name == "submit":
            cmd.add_argument("slug")
            cmd.add_argument("page")
            cmd.add_argument("note_id", type=UUID)
            cmd.add_argument("revision")
            cmd.add_argument("--confirm-public-topic", action="store_true", required=True)
            cmd.add_argument("--share", nargs="+", choices=list(SOCIAL), default=[])
            cmd.add_argument("--delay-hour", action="store_true")
        if name == "claim":
            cmd.add_argument("target", choices=["blog", *SOCIAL])
        if name == "retry":
            cmd.add_argument("target", choices=["send", "final"])
        if name == "reconcile":
            cmd.add_argument("target", choices=["blog", *SOCIAL, "send", "final"])
            cmd.add_argument("receipt")
    args = parser.parse_args()
    if args.command == "init":
        initialize()
        return
    if args.command == "poll":
        return poll_all()
    with ledger() as db:
        if args.command == "new":
            path = ROOT / str(uuid4())
            path.mkdir(mode=0o700)
            print(path.name)
        elif args.command == "inbox":
            inbox(db)
        elif args.command == "submit":
            note = fresh_note(str(args.note_id))
            check(source(note)["revision"] == args.revision)
            submit(db, args.key, args.slug, args.page, note, share=args.share, delay=args.delay_hour)
        else:
            job = load(db, args.key)
            needs_note = args.command in ("start", "claim") or (
                args.command == "retry" and args.target == "send")
            note = fresh_note(job["source"]["id"]) if needs_note else None
            if args.command == "start":
                start(db, job, note)
            elif args.command == "claim":
                claim(db, job, args.target, note)
            elif args.command == "reconcile":
                reconcile(db, job, args.target, args.receipt)
            elif args.command == "retry":
                retry(db, job, args.target, note)
            elif args.command == "finish":
                finish(db, job)
            else:
                state = job["state"]
                if state == "approved" and job.get("writing") and not job["blog"]:
                    state = job.get("stage", "writing")
                    if state.endswith("_failed") and job.get("resumed"):
                        state = "retry_exhausted"
                if state == "approved" and job["blog"] == "live" and time.time() >= job["expires"]:
                    state = "finish_only"
                print(state, *(job[t] if job[t] in (None, "claimed", "live", "omitted", "abandoned")
                                      else "posted" for t in ("blog", *SOCIAL)))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit("Approval held. Check private state before taking any further action.")
