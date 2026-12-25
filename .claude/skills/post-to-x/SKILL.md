---
name: post-to-x
description: "Post a tweet to X using browser automation (Chrome Extension or Playwright fallback). Provide the tweet text and this skill handles navigation, typing, posting, and verification via screenshots."
user-invocable: true
arguments: "tweet text to post, 280 chars max"
---

# Post to X (Twitter)

Posts a tweet to X using browser automation. Supports two backends: Chrome Extension (preferred) or Playwright MCP tools (fallback). No API key needed — uses the logged-in browser session.

## Usage

- `/post-to-x This is my tweet text` — Post a specific tweet
- `/post-to-x` — Interactive mode, will ask for tweet text

## Prerequisites

- **Browser**: Chrome with Claude in Chrome extension active (preferred), OR Playwright MCP tools available (fallback)
- User must be logged into X (x.com) in the active browser
- For Playwright: the MCP server must be configured with `--user-data-dir` for login persistence

## Browser Backend

This skill auto-detects the available browser backend. If called from `/pipeline-run`, the backend is already detected — reuse it.

For detection logic, full tool mapping table, and Playwright prerequisites, read `../pipeline-run/references/browser-automation.md`.

## Process

### Step 1: Validate Tweet Text

- If no text provided:
  - **Pipeline mode** (called from `/pipeline-run`): STOP and return error — tweet text is required
  - **Manual mode**: ask the user for the tweet text
- Verify the tweet is 280 characters or fewer
- If over 280 chars:
  - **Pipeline mode**: auto-trim to 280 chars at the nearest word boundary (preserve the URL if present)
  - **Manual mode**: ask user to revise
- Store the final tweet text for posting

### Step 2: Pre-Flight Check

1. Detect browser backend (or reuse if already detected by pipeline)
2. Create a new tab
3. Navigate to `https://x.com/compose/post`
4. Wait 3 seconds for page load
5. Take a screenshot to verify login state
6. **If not logged in** (login page visible):
   - **Pipeline mode**: return `{ success: false, error: "Not logged into X" }` — do NOT stop the pipeline, let the caller skip to the next phase
   - **Manual mode**: STOP and tell the user "You're not logged into X. Please log in manually and try again."

### Step 3: Compose Tweet

1. Find the compose textbox (query: "tweet compose text area" or "What's happening")
   - **Chrome Extension**: use `find` with natural language query
   - **Playwright**: take a `browser_snapshot`, locate the textbox by its role (`textbox`) or label text, use its ref
2. Click on the textbox
3. Type the tweet text
4. Wait 1 second for text to render

### Step 4: Verify Before Posting

1. Take a screenshot
2. Verify the tweet text appears correctly in the compose box
3. **Pipeline mode** (called from `/pipeline-run`): proceed to posting automatically — do NOT ask for confirmation
4. **Manual mode**: Show the screenshot to the user and ask: "Tweet is ready. Should I post it?" Wait for user confirmation.

### Step 5: Post the Tweet

1. Find the Post button and click it **by element reference, not by pixel coordinates**:
   - **Chrome Extension**: use `find` with query "Post button", then
     `computer` with `ref: <ref_N>` — never `coordinate: [x, y]`
   - **Playwright**: take a `browser_snapshot`, locate the button by text "Post", use its ref

   > **Why refs, not coordinates.** The viewport can resize between a screenshot and the click
   > that follows it. On 2026-08-19 an X post silently failed for exactly this reason: the
   > screenshot was 1512x805, the window became 1568x784, and the click landed where the button
   > used to be. Nothing errored — the modal just stayed open, and the miss was only caught
   > because a "Leave site?" dialog fired on the next navigation. A ref survives reflow; a
   > coordinate does not.
   >
   > **When `find` cannot see the button**, fall back to coordinates — but re-take the screenshot
   > immediately before clicking so the frame is current, and always confirm afterward with
   > Step 6. LinkedIn's compose modal is a known case: it is not exposed in the
   > accessibility tree, so `find` returns "no composer modal" even while the modal is plainly
   > open on screen. Trust the screenshot over `find` there.

2. Click the Post button
3. Wait 3-5 seconds for the post to submit
4. **Confirm it actually submitted before reporting success.** A click that missed leaves the
   composer open with the text still in it, which looks identical to a slow network. Check that
   the compose modal is gone (on X the URL leaves `/compose/post`); if it is still open, re-find
   the button and click again rather than assuming it worked.

### Step 6: Verify Post Success

1. Take a screenshot
2. Check for success indicators:
   - The compose modal dismissed
   - No error messages visible
   - Feed or profile view showing the new tweet
3. If posting from pipeline, save the screenshot to `logs/pipeline/screenshots/` with timestamp filename
4. Report success or failure to the caller

### Step 7: Get the Post Link

Only after Step 6 confirms the post went out. This step is read-only.

1. If the "Your post was sent" toast is still showing, read the link behind its **View** action.
2. Otherwise open the signed-in account's own profile, find the post whose text matches what was
   just posted, and read the link on its timestamp. Skip a pinned post.
3. Keep only `https://x.com/<handle>/status/<id>` and drop anything after `?`.
4. If no matching link is found, return `post_url: null` and still report success.
   **Never post again to get a link**, and never return a link to a different post.

### Step 8: Cleanup

1. Close the tab or navigate to `about:blank`

## Error Handling

| Error | Action |
|-------|--------|
| Not logged in | STOP. Tell user to log in manually. |
| Compose box not found | Try refreshing the page. If still not found, STOP and report error. |
| Post button not found | Take screenshot, STOP and report error with screenshot. |
| Post failed (error message visible) | Take screenshot, report the error message. |
| Character limit exceeded | Trim text or ask user to revise. |

## Safety

- **Manual mode**: Always confirm with user before clicking Post
- **Pipeline mode**: Posts automatically (user pre-approved via pipeline)
- Never post duplicate content — caller is responsible for dedup
- Screenshots are taken before and after posting for audit trail

## Output

Returns a status object to the caller:
- `success`: boolean
- `tweet_text`: the posted text
- `post_url`: link to the live post, or null if it could not be found
- `screenshot_path`: path to verification screenshot (if saved)
- `error`: error message (if failed)
