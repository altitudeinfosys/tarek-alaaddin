# Two editorial lanes

1. Fable 5.2 Medium drafts from the screened public brief and its primary-source evidence.
   Put one claim in the opening and ground it in a concrete example. Label imagined
   scenarios as illustrative; never invent personal experience. Use short paragraphs
   and natural sentence rhythm. Give the reader an honest reason to keep reading, not
   repeated cliffhangers. No word-count, heading, or callout quotas.
2. Neon High edits and source-checks the exact final article in one pass, preserving
   the opening, voice and pacing except where accuracy or clarity needs an edit. Use only the
   evidence already opened and recorded in Phase 1.5. Remove optional unsupported claims
   everywhere rather than padding the article with disclaimers. If the central angle
   does not hold, narrow it to a supported angle on the same topic or hold. Preserve
   qualifiers and the simple internal /subscribe link. Style preferences alone are
   not a reason to hold. There is no standalone or independent model review.

Do not send private or ambiguous input to the model providers or search. A publish tag
does not grant permission to reveal private details. Only the screened public brief
and public draft go to the lanes. Keep the brief, report and candidate privately
outside the checkout; never include raw editorial output in the queue or PR.

On approval, the runner validates the candidate and private report before emitting the
article. The report binds the exact bytes by SHA-256 and records Fable for drafting and the configured Neon model pin for editing/source-checking.
If the CLI response identifies a model, retain it and reject contradictions; a missing
CLI-reported model is not a verified actual model ID. Each material factual claim records its exact wording
and a source from the research brief. The deterministic gate verifies the binding,
required metadata, privacy flags and source-check report before publication. It does not
independently determine truth. If the bytes change, stop before staging; do not rerun editorial or amend the article in this slot.

A clear public-content hold exits 3 and can use the existing single scheduled fallback.
Malformed output, missing sources, privacy ambiguity and other technical failures stop
the slot without falling back. No stand-in model or extra review loop.

After Neon passes and `review.json` is emitted, `scripts/pipeline-cover.py` may generate one
16:9 editorial cover image using only the verified public frontmatter metadata (`title`,
`description`, `category`, `tags`). When a cover succeeds, only `image` and deterministic
title-derived `imageAlt` frontmatter lines change, and `review.json` records SHA-256 hashes
for the final MDX, the reversible original `editorial_sha256`, and the image `asset_sha256`
so `pipeline-gate.py` verifies zero prose drift within the private `review.json` trust
boundary. Any cover error, network reset, timeout, or missing credential falls back cleanly
(leaving the post with no hero cover and the existing dynamic `/blog/[slug]/opengraph-image`
social card) without blocking publication.
