---
name: post-to-linkedin
description: "Post content to LinkedIn using browser automation (Chrome Extension or Playwright fallback). Provide the post text and this skill handles navigation, composing, posting, and verification via screenshots."
user-invocable: true
arguments: "LinkedIn post text, 150-300 words recommended"
---

# Post to LinkedIn

Posts content to LinkedIn using browser automation. Supports two backends: Chrome Extension (preferred) or Playwright MCP tools (fallback). No API key needed — uses the logged-in browser session. Bypasses LinkedIn's API posting restrictions.

## Usage

- `/post-to-linkedin <post text>` — Post specific content
- `/post-to-linkedin` — Interactive mode, will ask for post text

## Prerequisites

- **Browser**: Chrome with Claude in Chrome extension active (preferred), OR Playwright MCP tools available (fallback)
- User must be logged into LinkedIn (linkedin.com) in the active browser
- For Playwright: the MCP server must be configured with `--user-data-dir` for login persistence

## Browser Backend

This skill auto-detects the available browser backend. If called from `/pipeline-run`, the backend is already detected — reuse it.

For detection logic, full tool mapping table, and Playwright prerequisites, read `../pipeline-run/references/browser-automation.md`.

## Process

### Step 1: Validate Post Text

- If no text provided:
  - **Pipeline mode** (called from `/pipeline-run`): STOP and return error — post text is required
  - **Manual mode**: ask the user for the post content
- LinkedIn posts can be up to 3,000 characters
- Recommended length: 150-300 words for engagement
- Store the final post text

### Step 2: Pre-Flight Check

1. Detect browser backend (or reuse if already detected by pipeline)
2. Create a new tab
3. Navigate to `https://www.linkedin.com/feed/`
4. Wait 3 seconds for page load
5. Take a screenshot to verify login state
6. **If not logged in** (login/signup page visible):
   - **Pipeline mode**: return `{ success: false, error: "Not logged into LinkedIn" }` — do NOT stop the pipeline, let the caller skip to finalize
   - **Manual mode**: STOP and tell the user "You're not logged into LinkedIn. Please log in manually and try again."

### Step 3: Open Post Composer

1. Find the "Start a post" button or compose area
   - **Chrome Extension**: use `find` with query "Start a post"
   - **Playwright**: take a `browser_snapshot`, locate the button by text "Start a post", use its ref
2. Click on it
3. Wait 2 seconds for the post modal to open
4. Take a screenshot to verify the modal is open

### Step 4: Type Post Content

1. Find the text editor inside the modal
   - **Chrome Extension**: use `find` with query "post text editor" or "What do you want to talk about"
   - **Playwright**: take a `browser_snapshot`, locate the editor by its role (`textbox`) or label, use its ref
2. Click on the text editor
3. Type the post content
   - For long posts, type in chunks if needed
   - Newlines in the text will create paragraph breaks
4. Wait 1 second for text to render

### Step 5: Verify Before Posting

1. Take a screenshot
2. Verify the post text appears correctly in the composer
3. **Pipeline mode** (called from `/pipeline-run`): proceed to posting automatically — do NOT ask for confirmation
4. **Manual mode**: Show the screenshot to the user and ask: "LinkedIn post is ready. Should I post it?" Wait for user confirmation.

### Step 6: Post to LinkedIn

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
   > Step 7. LinkedIn's compose modal is a known case: it is not exposed in the
   > accessibility tree, so `find` returns "no composer modal" even while the modal is plainly
   > open on screen. Trust the screenshot over `find` there.

2. Click the Post button
3. Wait 3-5 seconds for the post to submit
4. **Confirm it actually submitted before reporting success.** A click that missed leaves the
   composer open with the text still in it, which looks identical to a slow network. Check that
   the compose modal is gone (on X the URL leaves `/compose/post`); if it is still open, re-find
   the button and click again rather than assuming it worked.

### Step 7: Verify Post Success

1. Take a screenshot
2. Check for success indicators:
   - The compose modal dismissed
   - No error messages visible
   - A success toast/notification may appear
   - Feed view returns with the new post visible
3. If posting from pipeline, save the screenshot to `logs/pipeline/screenshots/` with timestamp filename
4. Report success or failure to the caller

### Step 8: Get the Post Link

Only after Step 7 confirms the post went out. This step is read-only.

1. If the "Post successful" toast is still showing, read the link behind its **View post** action.
2. Otherwise open `https://www.linkedin.com/in/me/recent-activity/all/`, find the post whose text
   matches what was just posted, and use **Copy link to post** in its menu or read its link.
3. Keep only a `https://www.linkedin.com/feed/update/urn:li:...` or
   `https://www.linkedin.com/posts/...` link and drop anything after `?`.
4. If no matching link is found, return `post_url: null` and still report success.
   **Never post again to get a link**, and never return a link to a different post.

### Step 9: Cleanup

1. Close the tab or navigate away

## Error Handling

| Error | Action |
|-------|--------|
| Not logged in | STOP. Tell user to log in manually. |
| "Start a post" not found | Try scrolling up. Try alternative queries like "create a post" or "share". If still not found, STOP and report. |
| Post modal didn't open | Take screenshot, try clicking again. If still fails, STOP and report. |
| Text editor not found in modal | Take screenshot, inspect modal structure. STOP and report if not found. |
| Post button not found | Take screenshot, STOP and report error with screenshot. |
| Post failed (error visible) | Take screenshot, report the error message. |

## LinkedIn Post Best Practices

When generating content for LinkedIn (used by `/pipeline-run`):

1. **Hook** (first line): Bold statement, question, or surprising stat — this is what shows before "...see more"
2. **Body** (3-4 short paragraphs): One idea per paragraph, use line breaks between paragraphs
3. **CTA**: End with a question or call-to-action to drive engagement
4. **Hashtags**: 3-5 relevant hashtags at the end
5. **Formatting**: Use line breaks liberally. LinkedIn rewards readable, scannable posts.
6. **No links in body**: LinkedIn deprioritizes posts with links. Put the blog link in the first comment instead, or mention "link in comments."

## Safety

- **Manual mode**: Always confirm with user before clicking Post
- **Pipeline mode**: Posts automatically (user pre-approved via pipeline)
- Never post duplicate content — caller is responsible for dedup
- Screenshots are taken before and after posting for audit trail

## Output

Returns a status object to the caller:
- `success`: boolean
- `post_text`: the posted text
- `post_url`: link to the live post, or null if it could not be found
- `screenshot_path`: path to verification screenshot (if saved)
- `error`: error message (if failed)
