#!/usr/bin/env python3
"""Fail closed at the automated editorial pipeline's publication boundaries."""
import argparse
import hashlib
import json
import re
import subprocess
import sys
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
LIVE = "https://www.tarekalaaddin.com"


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def candidate(slug):
    require(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug), "Invalid slug")
    return f"content/blog/{slug}.mdx"


def validate(draft, report):
    digest = hashlib.sha256(draft).hexdigest()
    require(isinstance(report, dict), "Invalid final fact-check report")
    require(report.get("sha256") == digest, "Report does not cover this exact MDX")
    require(report.get("verdict") == "pass", "Editorial source check did not pass")
    require(report.get("private_input") is False and report.get("private_output") is False,
            "Private input or output not explicitly cleared")
    require(report.get("unresolved") == [], "Fact check has unresolved findings")
    require(report.get("roles") == {
        "draft": "claude-fable-5-2", "edit_and_source_check": "gemini-4-neon",
    }, "Required distinct model lanes not attested")
    neon_model = report.get("neon_model")
    require(isinstance(neon_model, dict) and set(neon_model) == {"configured_pin", "cli_reported"}
            and neon_model["configured_pin"] == "gemini-4-neon"
            and neon_model["cli_reported"] in (None, "gemini-4-neon"),
            "Missing Neon pin or contradictory CLI model metadata")
    frontmatter = re.match(rb"---\r?\n(.*?)\r?\n---(?:\r?\n|$)", draft, re.S)
    require(frontmatter is not None, "Missing article front matter")
    headers = frontmatter.group(1).splitlines()
    for key, value in ((b"published", b"true"), (b"featured", b"false")):
        entries = [line for line in headers if re.match(rb"^" + key + rb"\s*:", line)]
        require(len(entries) == 1 and entries[0].split(b":", 1)[1].strip() == value,
                "Invalid article publication metadata")
    titles = [line for line in headers if re.match(rb"^title\s*:", line)]
    require(len(titles) == 1 and titles[0].split(b":", 1)[1].strip(),
            "Invalid article title metadata")
    claims = report.get("claims")
    require(isinstance(claims, list) and claims, "No source-checked claims recorded")
    for item in claims:
        require(isinstance(item, dict), "Invalid claim entry")
        source = item.get("source")
        url = urlsplit(source) if isinstance(source, str) else urlsplit("")
        require(url.scheme == "https" and url.hostname and not url.username and not url.password,
                "Claim lacks a public HTTPS evidence reference")
        require(item.get("status") == "verified" and item.get("checked") is True
                and all(isinstance(item.get(key), str) and item[key].strip()
                        for key in ("claim", "evidence")), "Unverified or incomplete claim entry")
        require(item["claim"].encode() in draft, "Claim does not match exact final article wording")
    require(re.search(rb"\[[^\]\n]+\]\(/subscribe\)", draft), "Missing /subscribe CTA")
    return digest


class ArticleMarker(HTMLParser):
    def __init__(self):
        super().__init__()
        self.markers = []

    def handle_starttag(self, tag, attrs):
        if tag == "article" and "data-editorial-sha256" in dict(attrs):
            self.markers.append(dict(attrs)["data-editorial-sha256"])


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def matches_article(html, digest):
    parser = ArticleMarker()
    parser.feed(html)
    return parser.markers == [digest]


def verify_live(url, digest, attempts=30):
    opener = build_opener(NoRedirects())
    request = Request(url, headers={
        "Accept": "text/html",
        "Cache-Control": "no-cache",
        "User-Agent": "TarekAlaaddin-PublicationVerifier/1.0",
    })
    for attempt in range(attempts):
        try:
            with opener.open(request, timeout=10) as r:
                if (r.status == 200 and r.geturl() == url
                        and r.headers.get_content_type() == "text/html"
                        and matches_article(r.read(5_000_000).decode("utf-8"), digest)):
                    return
        except HTTPError as err:
            if err.code in {401, 403}:
                raise ValueError("Production declined the verifier request; do not share") from None
        except (URLError, TimeoutError, UnicodeError):
            pass
        if attempt < attempts - 1:
            time.sleep(10)
    raise ValueError("Exact approved article not verified on production; do not share")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=["stage", "push", "live"])
    parser.add_argument("slug")
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    rel = candidate(args.slug)
    path = ROOT / rel
    require(not path.is_symlink(), "Candidate cannot be a symbolic link")
    report = json.loads(args.report.read_text())
    if args.phase == "stage":
        require(not git("diff", "--cached", "--name-only", "-z"),
                "Index already contains unrelated changes")
        require(not git("ls-tree", "HEAD", "--", rel), "Cannot replace an existing post")
        digest = validate(path.read_bytes(), report)
        git("add", "--", rel)
        require(git("show", f":{rel}") == path.read_bytes()
                and validate(git("show", f":{rel}"), report) == digest,
                "Staged article does not match the approved candidate")
    elif args.phase == "push":
        require(git("diff-tree", "--no-commit-id", "--name-only", "-r", "-z", "HEAD")
                == rel.encode() + b"\0", "Blog commit must contain only the new article")
        require(git("rev-list", "--count", "origin/main..HEAD").strip() == b"1",
                "Branch must contain just the approved blog commit")
        require(not git("ls-tree", "HEAD^", "--", rel), "Cannot replace an existing post")
        validate(git("show", f"HEAD:{rel}"), report)
    else:
        validate(path.read_bytes(), report)
        digest = report["sha256"]
        url = f"{LIVE}/blog/{args.slug}"
        verify_live(url, digest)
        print(url)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as err:
        sys.exit(f"Pipeline hold: {err}")
