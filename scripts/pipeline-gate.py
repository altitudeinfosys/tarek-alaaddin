#!/usr/bin/env python3
"""Fail closed at the automated editorial pipeline's publication boundaries."""
import argparse
import hashlib
import json
import re
import struct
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
MIN_COVER_BYTES = 1024
MAX_COVER_BYTES = 2_500_000
MIN_COVER_WIDTH = 600
MIN_COVER_HEIGHT = 300
MAX_COVER_DIM = 4096
COVER_EXT_BY_FORMAT = {"webp": "webp", "jpeg": "jpg"}
COVER_ASSET_EXTENSIONS = ("webp", "jpg", "jpeg", "png")


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def candidate(slug):
    require(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug), "Invalid slug")
    return f"content/blog/{slug}.mdx"


def cover_asset_relpath(slug, fmt):
    require(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug), "Invalid slug")
    require(fmt in COVER_EXT_BY_FORMAT, "Unsupported cover format")
    return f"public/images/blog/{slug}.{COVER_EXT_BY_FORMAT[fmt]}"


def cover_public_path(slug, fmt):
    require(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug), "Invalid slug")
    require(fmt in COVER_EXT_BY_FORMAT, "Unsupported cover format")
    return f"/images/blog/{slug}.{COVER_EXT_BY_FORMAT[fmt]}"


def _parse_webp_dimensions(data):
    require(len(data) >= 30 and data[:4] == b"RIFF" and data[8:12] == b"WEBP",
            "Invalid WebP header")
    riff_size = struct.unpack_from("<I", data, 4)[0]
    require(riff_size + 8 == len(data), "Truncated or malformed WebP container")
    chunk = data[12:16]
    if chunk == b"VP8 ":
        require(data[23:26] == b"\x9d\x01\x2a", "Invalid VP8 WebP frame")
        width = struct.unpack_from("<H", data, 26)[0] & 0x3FFF
        height = struct.unpack_from("<H", data, 28)[0] & 0x3FFF
        return width, height
    if chunk == b"VP8L":
        require(data[20] == 0x2F, "Invalid VP8L WebP frame")
        bits = struct.unpack_from("<I", data, 21)[0]
        width = (bits & 0x3FFF) + 1
        height = ((bits >> 14) & 0x3FFF) + 1
        return width, height
    if chunk == b"VP8X":
        chunk_size = struct.unpack_from("<I", data, 16)[0]
        require(chunk_size == 10, "Invalid VP8X WebP chunk")
        width = 1 + int.from_bytes(data[24:27], "little")
        height = 1 + int.from_bytes(data[27:30], "little")
        return width, height
    raise ValueError("Unsupported WebP bitstream")


def _parse_jpeg_dimensions(data):
    require(len(data) >= 24 and data[:2] == b"\xff\xd8" and data[-2:] == b"\xff\xd9",
            "Invalid JPEG header or trailer")
    sof_markers = {
        0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7,
        0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF,
    }
    pos = 2
    end = len(data) - 2
    while pos < end:
        while pos < end and data[pos] != 0xFF:
            pos += 1
        while pos < end and data[pos] == 0xFF:
            pos += 1
        if pos >= end:
            break
        marker = data[pos]
        pos += 1
        if marker in (0xD9, 0xDA):
            break
        if marker == 0x01 or 0xD0 <= marker <= 0xD7:
            continue
        require(pos + 2 <= end, "Truncated JPEG segment")
        seg_len = struct.unpack_from(">H", data, pos)[0]
        require(seg_len >= 2 and pos + seg_len <= end, "Malformed JPEG segment length")
        if marker in sof_markers:
            require(seg_len >= 7, "Malformed JPEG SOF segment")
            height, width = struct.unpack_from(">HH", data, pos + 3)
            return width, height
        pos += seg_len
    raise ValueError("JPEG image missing frame dimensions")


def validate_image_bytes(data, expected_format=None):
    require(isinstance(data, (bytes, bytearray)), "Image payload must be bytes")
    raw = bytes(data)
    require(MIN_COVER_BYTES <= len(raw) <= MAX_COVER_BYTES, "Cover image size out of bounds")
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        fmt = "webp"
        width, height = _parse_webp_dimensions(raw)
    elif raw[:2] == b"\xff\xd8":
        fmt = "jpeg"
        width, height = _parse_jpeg_dimensions(raw)
    else:
        raise ValueError("Unsupported or invalid cover image format")
    if expected_format is not None:
        require(fmt == expected_format, "Cover image format does not match metadata")
    require(MIN_COVER_WIDTH <= width <= MAX_COVER_DIM
            and MIN_COVER_HEIGHT <= height <= MAX_COVER_DIM
            and width > height,
            "Cover image dimensions invalid for landscape editorial cover")
    return fmt, width, height


def _split_frontmatter(draft):
    match = re.match(rb"^(---(\r?\n))(.*?)(\r?\n---(?:\r?\n|$).*)$", draft, re.S)
    require(match is not None, "Missing article front matter")
    opening, newline, body, remainder = match.groups()
    try:
        lines = body.decode("utf-8").split(newline.decode("ascii"))
    except UnicodeDecodeError:
        raise ValueError("Front matter must be valid UTF-8") from None
    return opening, newline, lines, remainder


def _validate_single_line_header(lines, key):
    matches = [i for i, line in enumerate(lines) if re.match(rf"^{key}\s*:", line)]
    require(len(matches) <= 1, f"Duplicate {key} front matter field")
    if not matches:
        return None
    idx = matches[0]
    if idx + 1 < len(lines) and re.match(r"^[ \t]+\S", lines[idx + 1]):
        raise ValueError(f"Multiline {key} front matter value is not supported")
    return idx


def _validate_alt_text(text):
    require(isinstance(text, str) and 8 <= len(text) <= 200
            and text == text.strip()
            and not any(ord(ch) < 32 or ord(ch) == 127 for ch in text),
            "Invalid cover alt text")


def apply_cover_frontmatter(draft, image_path, image_alt):
    require(isinstance(image_path, str)
            and re.fullmatch(r"/images/blog/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|jpg)", image_path),
            "Invalid cover public path")
    _validate_alt_text(image_alt)
    opening, newline, lines, remainder = _split_frontmatter(draft)
    img_idx = _validate_single_line_header(lines, "image")
    alt_idx = _validate_single_line_header(lines, "imageAlt")
    original_image_line = lines[img_idx] if img_idx is not None else None
    original_image_alt_line = lines[alt_idx] if alt_idx is not None else None
    new_image_line = f"image: {json.dumps(image_path, ensure_ascii=False)}"
    new_alt_line = f"imageAlt: {json.dumps(image_alt, ensure_ascii=False)}"
    updated = list(lines)
    if img_idx is not None:
        updated[img_idx] = new_image_line
        if alt_idx is not None:
            updated[alt_idx] = new_alt_line
        else:
            updated.insert(img_idx + 1, new_alt_line)
    else:
        if alt_idx is not None:
            updated[alt_idx] = new_alt_line
            updated.append(new_image_line)
        else:
            updated.append(new_image_line)
            updated.append(new_alt_line)
    nl = newline.decode("ascii")
    result = opening + nl.join(updated).encode("utf-8") + remainder
    meta = {
        "original_image_line": original_image_line,
        "original_image_alt_line": original_image_alt_line,
    }
    return result, meta


def reverse_cover_frontmatter(draft, cover):
    opening, newline, lines, remainder = _split_frontmatter(draft)
    image_path = cover.get("image")
    image_alt = cover.get("image_alt")
    require(isinstance(image_path, str)
            and re.fullmatch(r"/images/blog/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|jpg)", image_path),
            "Invalid cover public path in report")
    _validate_alt_text(image_alt)
    orig_img = cover.get("original_image_line")
    orig_alt = cover.get("original_image_alt_line")
    if orig_img is not None:
        require(isinstance(orig_img, str) and "\n" not in orig_img and "\r" not in orig_img
                and re.match(r"^image\s*:", orig_img),
                "Invalid original_image_line in cover report")
    if orig_alt is not None:
        require(isinstance(orig_alt, str) and "\n" not in orig_alt and "\r" not in orig_alt
                and re.match(r"^imageAlt\s*:", orig_alt),
                "Invalid original_image_alt_line in cover report")
    img_idx = _validate_single_line_header(lines, "image")
    alt_idx = _validate_single_line_header(lines, "imageAlt")
    expected_img = f"image: {json.dumps(image_path, ensure_ascii=False)}"
    expected_alt = f"imageAlt: {json.dumps(image_alt, ensure_ascii=False)}"
    require(img_idx is not None and lines[img_idx] == expected_img,
            "Article image metadata does not match cover report")
    require(alt_idx is not None and lines[alt_idx] == expected_alt,
            "Article imageAlt metadata does not match cover report")
    restored = list(lines)
    if orig_img is not None:
        restored[img_idx] = orig_img
        if orig_alt is not None:
            restored[alt_idx] = orig_alt
        else:
            require(alt_idx == img_idx + 1, "Unexpected imageAlt position")
            restored.pop(alt_idx)
    else:
        if orig_alt is not None:
            require(img_idx == len(restored) - 1, "Unexpected image position")
            restored.pop(img_idx)
            restored[alt_idx] = orig_alt
        else:
            require(img_idx == len(restored) - 2 and alt_idx == len(restored) - 1,
                    "Unexpected appended cover metadata position")
            restored.pop(alt_idx)
            restored.pop(img_idx)
    nl = newline.decode("ascii")
    return opening + nl.join(restored).encode("utf-8") + remainder


def _validate_cover(draft, cover, *, slug=None, asset_bytes=None):
    require(isinstance(cover, dict), "Invalid cover metadata in report")
    require(cover.get("status") == "generated", "Unsupported cover status in report")
    fmt = cover.get("format")
    require(fmt in COVER_EXT_BY_FORMAT, "Invalid cover format in report")
    asset_path = cover.get("asset_path")
    image = cover.get("image")
    require(isinstance(asset_path, str) and isinstance(image, str),
            "Missing cover asset path or public URL in report")
    ext = COVER_EXT_BY_FORMAT[fmt]
    match = re.fullmatch(rf"public/images/blog/([a-z0-9]+(?:-[a-z0-9]+)*)\.{ext}", asset_path)
    require(match is not None, "Invalid cover asset path")
    asset_slug = match.group(1)
    if slug is not None:
        require(asset_slug == slug, "Cover asset slug does not match article slug")
    require(image == f"/images/blog/{asset_slug}.{ext}", "Cover public path mismatch")
    for hash_key in ("editorial_sha256", "asset_sha256"):
        val = cover.get(hash_key)
        require(isinstance(val, str) and re.fullmatch(r"[0-9a-f]{64}", val),
                f"Invalid {hash_key} in cover report")
    for int_key in ("asset_bytes", "width", "height"):
        val = cover.get(int_key)
        require(type(val) is int and val > 0, f"Invalid {int_key} in cover report")
    require(MIN_COVER_BYTES <= cover["asset_bytes"] <= MAX_COVER_BYTES,
            "Cover byte size out of bounds")
    require(MIN_COVER_WIDTH <= cover["width"] <= MAX_COVER_DIM
            and MIN_COVER_HEIGHT <= cover["height"] <= MAX_COVER_DIM
            and cover["width"] > cover["height"],
            "Cover dimensions out of bounds")
    reconstructed = reverse_cover_frontmatter(draft, cover)
    require(hashlib.sha256(reconstructed).hexdigest() == cover["editorial_sha256"],
            "Article prose or non-cover metadata changed after editorial verification")
    if asset_bytes is not None:
        require(len(asset_bytes) == cover["asset_bytes"],
                "Cover asset byte length mismatch")
        require(hashlib.sha256(asset_bytes).hexdigest() == cover["asset_sha256"],
                "Cover asset digest does not match report")
        actual_fmt, width, height = validate_image_bytes(asset_bytes, expected_format=fmt)
        require(actual_fmt == fmt and width == cover["width"] and height == cover["height"],
                "Cover image metadata does not match binary asset")
    return asset_path


def validate(draft, report, *, slug=None, asset_bytes=None):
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
    if "cover" in report and report["cover"] is not None:
        _validate_cover(draft, report["cover"], slug=slug, asset_bytes=asset_bytes)
    else:
        require(asset_bytes is None, "Unexpected cover asset without cover report")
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


def _cover_asset_for_report(report, slug):
    cover = report.get("cover")
    if cover is None:
        return None
    require(isinstance(cover, dict) and cover.get("status") == "generated",
            "Invalid cover metadata in report")
    fmt = cover.get("format")
    expected = cover_asset_relpath(slug, fmt)
    require(cover.get("asset_path") == expected, "Cover asset path does not match slug")
    return expected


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
    cover_rel = _cover_asset_for_report(report, args.slug)
    cover_path = (ROOT / cover_rel) if cover_rel else None
    if cover_path is not None:
        require(not cover_path.is_symlink(), "Cover asset cannot be a symbolic link")
    if args.phase == "stage":
        require(not git("diff", "--cached", "--name-only", "-z"),
                "Index already contains unrelated changes")
        require(not git("ls-tree", "HEAD", "--", rel), "Cannot replace an existing post")
        asset_bytes = None
        if cover_rel is not None:
            for ext in COVER_ASSET_EXTENSIONS:
                existing_rel = f"public/images/blog/{args.slug}.{ext}"
                require(not git("ls-tree", "HEAD", "--", existing_rel),
                        "Cannot replace an existing cover asset")
            require(cover_path.is_file(), "Missing approved cover asset")
            asset_bytes = cover_path.read_bytes()
        draft_bytes = path.read_bytes()
        digest = validate(draft_bytes, report, slug=args.slug, asset_bytes=asset_bytes)
        to_stage = [rel, cover_rel] if cover_rel else [rel]
        git("add", "--", *to_stage)
        staged_names = [n for n in git("diff", "--cached", "--name-only", "-z").split(b"\0") if n]
        require(set(staged_names) == {p.encode() for p in to_stage},
                "Index contains unexpected staged files")
        staged_mdx = git("show", f":{rel}")
        staged_asset = git("show", f":{cover_rel}") if cover_rel else None
        require(staged_mdx == draft_bytes
                and (staged_asset == asset_bytes if cover_rel else True)
                and validate(staged_mdx, report, slug=args.slug, asset_bytes=staged_asset) == digest,
                "Staged article or cover asset does not match the approved candidate")
    elif args.phase == "push":
        expected_files = {rel.encode()}
        if cover_rel is not None:
            expected_files.add(cover_rel.encode())
        committed = [n for n in git("diff-tree", "--no-commit-id", "--name-only", "-r", "-z", "HEAD").split(b"\0") if n]
        require(set(committed) == expected_files and len(committed) == len(expected_files),
                "Blog commit must contain only the new article and approved cover asset")
        require(git("rev-list", "--count", "origin/main..HEAD").strip() == b"1",
                "Branch must contain just the approved blog commit")
        require(not git("ls-tree", "HEAD^", "--", rel), "Cannot replace an existing post")
        if cover_rel is not None:
            for ext in COVER_ASSET_EXTENSIONS:
                existing_rel = f"public/images/blog/{args.slug}.{ext}"
                require(not git("ls-tree", "HEAD^", "--", existing_rel),
                        "Cannot replace an existing cover asset")
        head_mdx = git("show", f"HEAD:{rel}")
        head_asset = git("show", f"HEAD:{cover_rel}") if cover_rel else None
        validate(head_mdx, report, slug=args.slug, asset_bytes=head_asset)
    else:
        asset_bytes = cover_path.read_bytes() if cover_rel else None
        validate(path.read_bytes(), report, slug=args.slug, asset_bytes=asset_bytes)
        digest = report["sha256"]
        url = f"{LIVE}/blog/{args.slug}"
        verify_live(url, digest)
        print(url)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as err:
        sys.exit(f"Pipeline hold: {err}")
