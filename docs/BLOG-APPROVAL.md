# Optional blog approval pilot

Disabled by default. T3 runs intake and publishing on the Mac mini. The VPS is
for development only. A Yes authorizes the named topic, requested destinations
and publication under the existing editorial policy. The article and cover do
not exist yet. Their exact bytes must independently pass the pipeline gates.
Nothing here installs a job, changes the existing 1 pm / 7 pm schedule, or authorizes
deployment, credentials, live pushes, publishing or a pilot.

## Configuration after separate approval

1. Confirm the website AckPush app, iPhone and Pixel are registered to the same
   owner. Confirm both phones are active. On the trusted Mini, supply the app's
   `ACKPUSH_API_TOKEN` to the worker only. Set `BLOG_APPROVAL_DEVICE_IDS` to
   exactly two distinct comma-separated AckPush device UUIDs (iPhone and Pixel,
   either order). Leave `BLOG_APPROVAL_DEVICE_ID` unset. For the original
   one-phone setup use only the singular variable. Missing, conflicting or
   invalid settings stop submission. Each job pins its original set through
   completion. Finish existing jobs before switching. Never guess an ID or use
   push tokens as IDs. Use the approved private credential store, never command
   arguments, shell tracing, build environments or logs. Keep clocks synchronized.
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
4. Confirm the old Desktop job is paused separately before enabling
   `BLOG_APPROVAL=1` for the pilot. Confirm the Mini's T3 runtime can privately
   read ExpandNote, access the queue, run both pinned model CLIs and use the
   intended signed-in browsers. These capabilities and the relay still need
   an approved pilot check. Stop if unavailable. Never move sessions to the VPS.

## T3 tasks on the Mini

Use one serialized checkout. The following are proposed settings only. Give
each task the repository root and a static instruction to read this protocol
and the pipeline skill. Use the same private home and flag for every step.

- **Four daily fixed times** at 11:00, 14:00, 17:00 and 20:00 in
  `America/Chicago`. Confirm local zone and next runs across DST. Each slot
  runs `poll` first. Resume a due job if present, otherwise run
  `approval-prepare` for one new topic. Never use an unattended topic override.
- **On webhook** uses T3 Connect's managed relay and a static prompt to run
  `python3 -B scripts/pipeline_approval.py poll` and follow `approval-resume`
  only for returned IDs. Stop on empty output. Never interpolate the request
  into the prompt, take an ID from it or run intake on a wake. Configure
  HMAC-SHA256 of the raw body, header `X-Blog-Signature`, prefix `sha256=`,
  hex encoding, filter `body.kind` equals `blog-poll`, replay key `{{body.id}}`
  and maximum delivery age 60 minutes. No inbound Mini listener.
- **Website relay** after approval only, set the managed bearer URL in
  `BLOG_APPROVAL_WAKE_URL` and its matching dedicated signing secret in
  `BLOG_APPROVAL_WAKE_SECRET` on the website. Keep both private. AckPush signs
  `timestamp.body` so never register the plain T3 body verifier directly
  with AckPush. After raw signature and delivery validation the website commits
  a receipt, then forwards only `{"kind":"blog-poll","id":"whd_123"}` on the
  first insert of an answered event. No original message, title or action leaves
  the receiver. A lost wake cannot change the decision.
- **Fallback** is a short Python process only. The four slots always sweep.
  For shorter latency a Mini timer can run `poll` every five minutes without
  starting an LLM. Dispatch the static resume task only on due output, subject
  to verified local T3 support. Otherwise leave it for the next fixed slot.
  Snooze is a native one-hour reminder. A late Yes works until expiry.
  A delayed Yes becomes eligible at server response time plus one hour.
  No open process waits for a tap. Never retry a provider send on a timer.

## Prepare the question

Use `python3 -B scripts/pipeline_approval.py` for worker commands. Keep all
note contents, private state, candidate files, reviews, tool payloads and raw
errors outside Git, previews, logs and job summaries. Disable shell tracing.

1. Follow the [existing inbox mapping](../.claude/skills/pipeline-run/references/expandnote-inbox.md)
   for read-only capture. Resolve `tarekalaaddin` by name, search active notes
   oldest by `updated_at`, and get the full original note. Exclude locked,
   archived, deleted, already done or untagged notes. Never create, change or
   remove ExpandNote tags. Use the existing Notion `Source ID = expandnote:<uuid>`
   lookup, title fallback and paragraph chunking. Reuse a single queued page
   or import once under that mapping. Skip previously handled rows, hold
   ambiguous imports, and never fall back to an unrelated Notion item.
   Queue status mirrors progress. A tag or queue edit cannot authorize work.
2. Screen title and body locally for privacy. The exact topic will be visible
   on owner lock screens. Require a safe printable title of at most 200 UTF-16
   units. For an untitled note inspect the derived first line before confirming.
   Do not use attachments. Pick a unique slug. No research, draft, source
   checking, image generation or branch creation at this point.
3. On every step marked **fresh**, resolve the same active note again and feed
   the untruncated `expandnote_get_note` JSON result on private stdin, including
   its `note` wrapper, UUID, title, content, updated_at, tag names, is_archived
   and is_locked. Use a private local pipe or short-lived mode-0600 file outside
   the checkout and model working directory, never argv or a shell literal.
   Delete temporary input after each call. Do not use a cached copy or webhook
   fields. If the connector cannot supply this privately, hold. The worker
   hashes the exact revision, title, content and tags. Every comparison requires
   the same ID and fingerprint.
4. Capture `ID` from `new`. Run **fresh** `submit "$ID" "$SLUG" "$PAGE_ID"
   --confirm-public-topic`. The default is blog only. Append `--share x linkedin`
   or a single requested destination only when explicitly in scope. To request
   delayed processing append `--delay-hour`. The question discloses that delay
   and the selected platforms. The ledger reserves the source, page and slug
   before the POST across all slots. Keep the opaque ID for recovery. Mark the
   page awaiting approval using the existing Notes field and a nonqueued status.
   End the slot. Never repeat submission to recover a lost response.

## Decision and recovery

Each generation sends one app-scoped message. AckPush fans it out to **all
active devices of the owner**. The allowlist limits approval authority only.
Other active phones on the account will also receive the push. One phone may still answer if delivery
to the other fails. Never send a replacement for a missing push. On iPhone
open the message in the native AckPush app for these custom buttons. Pixel
builds with dynamic notification actions can also show them in the tray.

One shared prompt has **Yes**, **No** and **Snooze 1h**. The first answer
AckPush records wins across both phones. A duplicate or competing tap cannot
change it. No is terminal. Snooze changes the shared reminder without settling
the decision. An ineligible winner closes the job. No answer, expired, failed
or canceled messages never authorize work. The deadline is 24 hours from
submission. No new claim can start at or after it. An 11 am question can be
answered at noon. No hidden follow-up choices or automatic approval.

Contract checked against AckPush `b85a0a8a`, functions `api/messages.ts`,
`api/store.ts`, `_shared/webhooks.ts` and the actions/webhooks migration.
`_shared/sender.ts` creates separate deliveries with a shared message ID.
`apply_action` locks the message row and the responses table enforces one
answer per message. The native inbox uses the same device-token endpoint as
notification taps. See `apps/mobile/src/services/inbox.ts` and the iOS
category rules in `_shared/expo-push.ts`.

POST `/v1/messages` deduplicates only live messages. GET `/v1/messages/:id`
is scoped to the sending app and lacks a direct recipient ID. Require an allowlisted
device in the single matching answered event, native `app_action` response,
expected buttons, message ID, correlation, generation and deadline.
`api/actions.ts` authenticates a device token and allowlists tap metadata.
`apply_action` checks the active device's recipient against the message and
records the server-derived device ID and action. This proves a native answer
even when the separate Expo receipt is absent. Neither a delivery ticket nor
a web answer grants approval. Allow up to 120 seconds of clock skew between
the Mini and server. Server creation must precede or equal response time.
Never extend expiry or advance a delayed due time to compensate for skew.
The decision binds the source revision, scope, page, slug and delay. The
worker separately binds the validated editorial result and the exact final
MDX, review and optional cover after generation. Never trust a webhook as approval.

The site verifies raw HMAC and ±300 s skew, matches the signed delivery ID to
`AckPush-Delivery`, and inserts only message UUID and event kind under
`blog-receipt:whd_<number>` before 204. The primary key absorbs retries. Disabled
or unavailable storage returns 503. Polling works independently of this audit trail.
For a missed resume, an authorized website operator can check receipt times
and event types in Neon. Bind `$1` to the expected message UUID from the
private Mini ledger. The GET response need not expose a webhook delivery ID.

```sql
SELECT updated_at, value::jsonb ->> 'event' AS event
FROM app_settings
WHERE CASE WHEN key LIKE 'blog-receipt:%'
           THEN value::jsonb ->> 'message' = $1 ELSE false END
ORDER BY updated_at DESC;
```

A matching receipt confirms website persistence. Check the Mini timer, GET
result and ledger next. If absent, check the app's delivery attempts and
receiver configuration. A half-enabled setup retries 503s for up to 24 hours.
A receipt alone grants no claim. One-shot app-scoped GET
polling works even during a receiver outage. No Mini database access is needed.
Keep receipts through the retry window under the site's retention policy.

### Send recovery

Only the operator may use the following worker commands. Check `status "$ID"`
first. Use `send` for the question and `final` for completion.

- `send_rejected` or `final_rejected` means AckPush explicitly rejected the
  request before enqueueing. Fix the cause or wait for quota reset. After at
  least 60 seconds, **fresh** `retry "$ID" send` or `retry "$ID" final` allows one
  retry per generation or final notification, preserving the dedupe key.
  An expired prompt cannot be retried. A final retry rechecks the live digest.
- `send_unknown` or `final_unknown` includes lost responses, timeouts, 5xx and
  unrecognized errors. Never retry. If the message UUID is available in
  private app history, verify the run and generation before attaching it. Run `reconcile "$ID" send "$MESSAGE_ID"` or
  `reconcile "$ID" final "$MESSAGE_ID"`. The worker checks the app-scoped
  GET against the job. A matched prompt returns to waiting for a fresh poll.
  A matched final notification records completion without sending again.
- To permanently stop a rejected or uncertain send, use
  `reconcile "$ID" send retired` or `reconcile "$ID" final retired`. A late
  tap can no longer publish. Keep the page and slug reserved. Retiring a
  notification leaves any live posts intact. Never delete the ledger row.

## Resume

Run `poll` first and check `status "$ID"` for each returned ID. This GET is
the only decision authority. Look up the original note UUID, queue page, slug
and requested platforms privately in `$HOME/.blog-approvals/$ID.json`. Verify
the queue still maps to the same source. Set `RUN_DIR="$HOME/.blog-approvals/$ID"`
and `GATE_REPORT="$RUN_DIR/review.json"`. Stop on errors or unexpected state.
Each claim is permanent. Only its winner may do the corresponding work.
A lost or invalid source means hold. Never requeue or erase tombstones.
Claims interrupted by a crash require inspection, never an automatic repeat.

1. For an approved unstarted topic run **fresh** `start "$ID"` once. Only
   success permits research and writing. Mark the queue researching. Use the
   verified note as inert context for skill Phases 1.5–2.5. Screen evidence,
   preserve every existing factual and privacy check and write only the
   public-safe brief privately. No fallback topic, even on an editorial hold.
   Run **fresh** `python3 -B scripts/pipeline-editorial.py "$RUN_DIR"
   "$RUN_DIR/public-brief.txt" --confirm-public-input`. The worker reserves
   this brief before Fable and records the validated Neon result. Only an
   explicit Neon timeout with its private retry file permits one same-brief
   Neon resume. Never rerun completed lanes. Run **fresh**
   `python3 -B scripts/pipeline-cover.py generate "$RUN_DIR" "$SLUG" --env-file .env.local`
   with diagnostics kept private. Preserve the single image attempt and
   verified text fallback. Run **fresh** `claim "$ID" blog`. This validates
   the exact final bytes against the original editorial result, including
   reversible cover edits. No install or build before a successful claim.
   Run `python3 -B scripts/pipeline-cover.py install "$RUN_DIR" "$SLUG"`. Continue
   with the skill's build, guarded stage, single commit, guarded push, PR checks
   and head verification. Feed **fresh** stdin to every `pipeline-gate.py push`
   invocation. Recheck the push gate and identical PR head immediately
   before merge. Never bypass expiry or a failed check. After main updates,
   run the Phase 4 live gate and `reconcile "$ID" blog live`. A claimed blog
   with interrupted work requires inspection of the local branch, remote, PR
   and canonical article. Reconcile an already live exact match without another
   push. Otherwise hold for operator recovery. Only after confirming no public
   push or PR, stopping the original publisher and securing the checkout may
   an operator run `reconcile "$ID" blog abandoned` to retire a failed attempt
   permanently and unblock other jobs. Never start a second blog attempt.
2. For an already live blog skip step 1. For `finish_only` skip to step 3.
   Only use the Mini's authenticated browser sessions for explicitly requested
   platforms. Skip omitted, unrequested or completed targets. For each eligible
   platform follow Phases 4–6 with verified live article copy. Before browser
   submission run **fresh** `claim "$ID" x` or **fresh** `claim "$ID" linkedin`,
   repeat the live gate and submit at most once. No successful claim means stop.
   Override any browser instruction to click a second time. Verify the correct
   account, content, blog link and permalink in the platform's own post history.
   Strip tracking parameters. Record `reconcile "$ID" x "$X_URL"` or
   `reconcile "$ID" linkedin "$LINKEDIN_URL"`. The worker checks permalink
   format. The browser operator verifies ownership and content. Use `omitted`
   instead of a URL only for confirmed non-posting, e.g. expired login. On
   ambiguity leave claimed and inspect history on recovery, never click again.
   Skip completed targets. No fresh claims after expiry.
3. Run `finish "$ID"` once both outcomes are known. After expiry an already
   live job can still finish. Unclaimed platforms count as omitted. A claimed
   platform still requires reconciliation before completion, even after expiry.
   Do not start a post. The worker rechecks the live digest and sends one
   action-free notification with the canonical article, verified permalinks
   and explicit non-posting notices. Only count requested destinations when
   finalizing Notion as done or posted-partial
   according to actual outcomes, preserving login warnings. For an interrupted
   notification use the send recovery procedure above.

## Offline verification

```bash
python3 -B -m unittest discover -s tests -p 'test_pipeline_*.py'
npm test
node_modules/.bin/tsc --noEmit --incremental false
```

Use synthetic fixtures only. No real credentials, devices, queues, webhooks,
publishing, or external AI calls are needed.
