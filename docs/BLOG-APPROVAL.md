# Optional blog approval pilot

Disabled by default. This is the operating protocol for the Desktop pipeline skill.
Nothing here installs a job, changes the existing 1 pm / 7 pm schedule, or authorizes
deployment, credentials, live pushes, publishing or a pilot.

## Configuration after separate approval

1. Confirm the existing website AckPush app belongs to the intended owner. Its app
   token addresses **all that owner's devices**. On the single trusted Mini, supply
   `ACKPUSH_API_TOKEN` to the worker only and pin `BLOG_APPROVAL_DEVICE_ID` to the
   intended active phone's UUID. Use the approved private credential store, never
   command arguments, shell tracing, build environments or logs. Do not guess an ID.
   Keep clocks synchronized. The pilot accepts only native app actions.
2. For website receipts, confirm the existing private Neon `app_settings` table and
   permission for namespaced rows, the app's `ACKPUSH_WEBHOOK_SECRET`, `DATABASE_URL`
   and the canonical `https://www.tarekalaaddin.com/api/webhooks/ackpush` endpoint.
   Enable `BLOG_APPROVAL_WEBHOOK=1` only on the approved production deployment.
   No new service, schema change or Mini database credential. Do not point the app
   at a preview. Existing AI switch events retain their separate handling.
3. Outside any checkout or sync folder on the Mini, use an owner-only encrypted
   home and `umask 077`. Create `mkdir -m 700 "$HOME/.blog-approvals"` once.
   With the ordinary job paused, run
   `BLOG_APPROVAL=1 python3 -B scripts/pipeline_approval.py init` once in the
   checkout. Initialization requires an empty private directory. Never initialize
   to replace a lost ledger. Protect and back up this directory as a unit. SQLite here holds the authoritative
   local ledger, including stable Notion page and slug uniqueness, approvals, claims
   and outbox states. Notion tracks queue progress only. Never reset or roll back the
   ledger to recover an uncertain attempt. Stop on missing state.
4. Pause the ordinary Desktop job before enabling `BLOG_APPROVAL=1` for all pilot
   steps. Use one serialized runner and one clean checkout. Replace ordinary invocations
   with `/pipeline-run approval-prepare` at approved slots. Optional local calendar
   configuration is `America/Chicago`, daily **11:00, 14:00, 17:00, 20:00**
   (`0 11,14,17,20 * * *` in a scheduler configured for that zone). Use a separate
   one-shot `python3 -B scripts/pipeline_approval.py poll` every 5 minutes. Only
   when it prints due run IDs invoke `/pipeline-run approval-resume` for one of them.
   Never wait for a tap inside a job. No inbound Mini port. Actual times include
   polling, delivery receipt and build latency. Disable both jobs to pause. Keep
   the ledger and reconcile all in-flight work before returning to legacy mode.

## Prepare

Run skill Phases 0–2.5 for a queued Notion page. Stop on dirty checkout instead of
stashing. Keep all pending text, filenames, images, screenshots, reports, provider
output and review notes out of Git, logs, public URLs, previews and job summaries.
Only generic status codes and sanitized lane timings may be logged. Do not enable
shell tracing. Use the following in place of a temporary run directory for each
candidate, including a permitted editorial fallback.

```bash
ID=$(python3 -B scripts/pipeline_approval.py new) || exit 1
RUN_DIR="$HOME/.blog-approvals/$ID"
GATE_REPORT="$RUN_DIR/review.json"
```

After writing the screened public brief privately, use the existing two editorial
lanes. Preserve the skill's exit-3-only fallback rule. On an explicit Neon
`cli_timeout` or outer `watchdog_600s` with a private `neon-retry.json`, one
same-directory rerun of the editorial command can resume Neon with the same
Fable bytes. Check the input size and elapsed time first. Never change the brief,
model, flags or timeouts, retry content holds, or repeat a completed review.
`exit_ok` denotes process exit only. The existing output checks still decide success.
A synthetic CLI success outside Desktop does not establish why a prior run timed out.

After successful editorial verification run **only** these steps, with the validated
slug and queue page UUID. Keep cover diagnostics private. Do not run install yet.

```bash
python3 -B scripts/pipeline-cover.py generate "$RUN_DIR" "$SLUG" --env-file .env.local \
  >"$RUN_DIR/cover-result" 2>"$RUN_DIR/cover-error" &&
python3 -B scripts/pipeline_approval.py submit "$ID" "$SLUG" "$PAGE_ID"
```

On success leave the page in `critiquing` with a generic awaiting-decision note and
the opaque run ID for status lookup. **End the slot.** On failure hold and inspect
private state. Never submit a replacement automatically. Use `status "$ID"` to
inspect the job and blog, X, LinkedIn states in that order. On skipped, expired or
closed status, close the queue item as failed with a generic disposition. Never
requeue automatically.

## Decision and recovery

Review the matching private directory on the Mini by the eight-character run ID
prefix on the phone. If ambiguous or inaccessible, do not approve. Prompts carry
only opaque correlation and generic instructions. Publish now authorizes the exact
blog and its derived social posts. Snooze 1h delegates a reminder to AckPush and
never approves. More options retires generation one before the second POST.
Publish in 1h uses server `responded_at + 3600s`. Skip is terminal. A noon response
to an 11 am prompt is valid. Both generations share a proposed 24-hour deadline
from submission. A due time at or beyond expiry cannot start publication.

Contract checked against AckPush `b85a0a8a`, functions `api/messages.ts`,
`api/store.ts`, `_shared/webhooks.ts` and the actions/webhooks migration.
POST `/v1/messages` deduplicates only live messages. GET `/v1/messages/:id`
is scoped to the sending app and lacks a direct recipient ID. Require the pinned
device in the matching answered event and a delivered receipt for that device,
the native response, expected buttons, message ID, correlation, generation and
deadline. A sent ticket alone is insufficient. The local run binds these to the
SHA-256 of the final MDX, raw review and optional cover. The existing gate also
verifies the reversible editorial binding. Never use webhook content as permission.

The site verifies raw HMAC and ±300 s skew, matches the signed delivery ID to
`AckPush-Delivery`, and inserts only message UUID and event kind under
`blog-receipt:whd_<number>` before 204. The primary key absorbs retries. Disabled
or unavailable storage returns 503. Polling works independently of this audit trail.
Keep receipts through the 24-hour provider retry window and follow the site's
approved retention policy. No automatic deletion.

## Resume

Use `python3 -B scripts/pipeline_approval.py` for the commands below. Confirm
the ID is still due via `poll`, then check `status "$ID"`. Never run intake,
editorial, cover generation or automatic error recovery during resume. Stop on
any unexpected state or nonzero exit. Claims are durable **before** external work.
A claim is never a lease. Only the invocation that won it may perform the operation.

1. For an unclaimed blog, run `claim "$ID" blog`. Set the same run and report paths
   as above. Read slug and page privately from `$RUN_DIR/publication.json`.
   Run `python3 -B scripts/pipeline-cover.py install "$RUN_DIR" "$SLUG"`. Continue
   with the skill's build, guarded stage, single commit, guarded push, PR checks
   and head verification. Recheck the push gate and identical PR head immediately
   before merge. Never bypass expiry or a failed check. After main updates,
   run the Phase 4 live gate and `reconcile "$ID" blog live`. A claimed blog
   with interrupted work requires inspection of the local branch, remote, PR
   and canonical article. Reconcile an already live exact match without another
   push. Otherwise hold for operator recovery. Only after confirming no public
   push or PR, stopping the original publisher and securing the checkout may
   an operator run `reconcile "$ID" blog abandoned` to retire a failed attempt
   permanently and unblock other jobs. Never start a second blog attempt.
2. For a live blog, restore the same publication context. Follow Phases 4–6
   using only approved copy. For each unclaimed platform, run `claim "$ID" x`
   or `claim "$ID" linkedin`, repeat the live gate and submit at most once.
   Override any browser instruction to click a second time. Verify the correct
   account, content, blog link and permalink in the platform's own post history.
   Strip tracking parameters. Record `reconcile "$ID" x "$X_URL"` or
   `reconcile "$ID" linkedin "$LINKEDIN_URL"`. The worker checks permalink
   format. The browser operator verifies ownership and content. Use `omitted`
   instead of a URL only for confirmed non-posting, e.g. expired login. On
   ambiguity leave claimed and inspect history on recovery, never click again.
   Skip completed targets. No fresh claims after expiry.
3. Once both social outcomes are known run `finish "$ID"`. It checks the live
   digest again and sends one action-free notification with only the canonical
   article and successful permalinks. Finalize Notion as done or posted-partial
   according to actual outcomes, preserving login warnings. If a prompt or final
   send is uncertain (`send_unknown`, `final_unknown`), check provider history
   privately and escalate. Never retry a POST or clear a claim on a timer.
   The pilot favors a missed notification over duplicate sends.

## Offline verification

```bash
python3 -B -m unittest discover -s tests -p 'test_pipeline_*.py'
npm test
node_modules/.bin/tsc --noEmit --incremental false
```

Use synthetic fixtures only. No real credentials, devices, queues, webhooks,
publishing, or external AI calls are needed.
