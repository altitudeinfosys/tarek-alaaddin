#!/usr/bin/env python3
"""Last pipeline step: push the article, X and LinkedIn links to Tarek's phone.

Sends one AckPush message and never retries. A failure exits 1 and must not
change the outcome of a run whose article is already live.
"""
import argparse
import json
import os
from pathlib import Path
import re
import sys
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

API = "https://ackpush.com/v1/messages"
TOKEN_FILE = Path.home() / ".config/blog-approval/ackpush-token"
BLOG = r"https://www\.tarekalaaddin\.com/blog/([a-z0-9-]+)"
SOCIAL = {
    "X": r"https://x\.com/\w+/status/\d+",
    "LinkedIn": r"https://www\.linkedin\.com/(?:feed/update/urn:li:(?:activity|share|ugcPost):\d+|posts/[\w%-]+)",
}
# For when there is no link to send.
STATUS = {"posted": "posted, link not found", "skipped": "not posted"}


class NotifyError(ValueError):
    """A message written here, so it is safe to print."""


class NoRedirects(HTTPRedirectHandler):
    """A redirect must not carry the token to another address."""

    def redirect_request(self, *args, **kwargs):
        return None


OPENER = build_opener(NoRedirects())


def clean(url, pattern, name):
    """Drop tracking parameters and refuse anything but a real post link."""
    url = re.split(r"[?#]", url.strip())[0].rstrip("/")
    if not re.fullmatch(pattern, url, re.ASCII):
        raise NotifyError(f"Not a valid {name} link")
    return url


def message(title, blog, x, linkedin):
    blog = clean(blog, BLOG, "article")
    lines = ["Article: " + blog]
    for (name, pattern), value in zip(SOCIAL.items(), (x, linkedin)):
        lines.append(f"{name}: " + (STATUS.get(value) or clean(value, pattern, name)))
    return {"title": ("Published: " + title.strip())[:200], "body": "\n\n".join(lines), "url": blog,
            "dedupe_key": "pipeline-published:" + blog.rsplit("/", 1)[1],
            "metadata": {"source": "blog-pipeline"}}


def token():
    value = os.environ.get("ACKPUSH_API_TOKEN") or (
        TOKEN_FILE.read_text() if TOKEN_FILE.is_file() else "")
    value = value.strip()
    if not value:
        raise NotifyError("AckPush token not found")
    if not re.fullmatch(r"[\x21-\x7e]+", value):
        raise NotifyError("AckPush token is malformed")
    return value


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--title", required=True)
    parser.add_argument("--blog", required=True, help="live article URL")
    for name in ("--x", "--linkedin"):
        parser.add_argument(name, required=True, help="post URL, or: posted (link not found), skipped")
    parser.add_argument("--dry-run", action="store_true", help="print the message without sending it")
    args = parser.parse_args(argv)
    try:
        body = message(args.title, args.blog, args.x, args.linkedin)
        if args.dry_run:
            print(json.dumps(body, indent=2))
            return 0
        request = Request(API, data=json.dumps(body).encode(), headers={
            "Authorization": "Bearer " + token(), "Content-Type": "application/json"})
        with OPENER.open(request, timeout=10) as response:
            if response.status != 201:
                raise NotifyError(f"AckPush returned {response.status}")
    except NotifyError as error:
        print(f"Notification not sent: {error}", file=sys.stderr)
        return 1
    except HTTPError as error:
        print(f"Notification not sent: AckPush returned {error.code}", file=sys.stderr)
        return 1
    except OSError:
        print("Notification not confirmed: could not reach AckPush", file=sys.stderr)
        return 1
    except ValueError:
        # Library messages can quote the request headers. Never print them.
        print("Notification not sent: invalid request", file=sys.stderr)
        return 1
    print("Notification sent")
    return 0


if __name__ == "__main__":
    sys.exit(main())
