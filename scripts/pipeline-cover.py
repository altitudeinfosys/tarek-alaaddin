#!/usr/bin/env python3
"""Generate a verified 16:9 editorial cover image after Neon approves an article.

Runs strictly after scripts/pipeline-editorial.py passes. Uses only the final
public-safe frontmatter metadata (title, description, category, tags) to call
the OpenAI Images API at most once per run directory, validates the resulting
16:9 WebP/JPEG asset, updates only `image` and `imageAlt` frontmatter lines,
and records SHA-256 hashes (for the final MDX, reversible original editorial
MDX, and image asset) in review.json.

Falls back gracefully without modifying approved prose or blocking text
publication on missing config, quota, provider/network failure, timeout,
invalid image, existing slug asset, or invalid content. Never logs prompts or
secrets.
"""
import argparse
import base64
import binascii
import hashlib
import http.client
import json
import os
import re
import runpy
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODEL = "gpt-image-2.6-flare"
DEFAULT_SIZE = "1536x864"
DEFAULT_QUALITY = "medium"
DEFAULT_FORMAT = "webp"
DEFAULT_COMPRESSION = 82
DEFAULT_TIMEOUT_SECONDS = 90
DEFAULT_API_BASE = "https://api.openai.com/v1"
ALLOWED_QUALITIES = {"low", "medium", "high", "auto"}
ALLOWED_FORMATS = {"webp": "webp", "jpeg": "jpg"}
MIN_PIXELS = 655_360
MAX_PIXELS = 8_294_400
MAX_EDGE = 3840
DISABLED_VALUES = {"0", "false", "no", "off"}
COVER_EXTENSIONS = ("webp", "jpg", "jpeg", "png")
# Only these keys may be read from an optional --env-file; unrelated secrets
# (NOTION_TOKEN, DATABASE_URL, RESEND_API_KEY, etc.) are never loaded.
ENV_FILE_ALLOWLIST = {
    "OPENAI_API_KEY",
    "BLOG_COVER_ENABLED",
    "BLOG_COVER_IMAGE_MODEL",
    "BLOG_COVER_IMAGE_SIZE",
    "BLOG_COVER_IMAGE_QUALITY",
    "BLOG_COVER_IMAGE_FORMAT",
    "BLOG_COVER_IMAGE_COMPRESSION",
    "BLOG_COVER_TIMEOUT_SECONDS",
}


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _load_gate():
    return runpy.run_path(str(Path(__file__).with_name("pipeline-gate.py")))


def require(ok, message):
    if not ok:
        raise ValueError(message)


def _check_run_dir(run_dir):
    directory = run_dir.resolve(strict=True)
    require(directory.is_dir() and ROOT not in (directory, *directory.parents)
            and directory.stat().st_uid == os.getuid() and not directory.stat().st_mode & 0o077,
            "Use a private run directory outside the checkout (mode 0700)")
    return directory


def _check_slug(slug):
    require(isinstance(slug, str) and re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug),
            "Invalid slug")
    return slug


def _atomic_write_private(path, data):
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp-", dir=path.parent)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def _parse_yaml_scalar(raw):
    text = raw.strip()
    if not text:
        return ""
    if len(text) >= 2 and text[0] == '"' and text[-1] == '"':
        try:
            value = json.loads(text)
            return value if isinstance(value, str) else ""
        except json.JSONDecodeError:
            return text[1:-1]
    if len(text) >= 2 and text[0] == "'" and text[-1] == "'":
        return text[1:-1].replace("''", "'")
    return text


def _parse_yaml_list(raw):
    text = raw.strip()
    if not (text.startswith("[") and text.endswith("]")):
        return []
    inner = text[1:-1].strip()
    if not inner:
        return []
    try:
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return [str(item).strip() for item in parsed if isinstance(item, str) and item.strip()]
    except json.JSONDecodeError:
        pass
    parts = [p.strip() for p in inner.split(",")]
    return [_parse_yaml_scalar(p) for p in parts if _parse_yaml_scalar(p)]


def _sanitize_text(value, *, max_len):
    if not isinstance(value, str):
        return ""
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", value)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_len:
        cleaned = cleaned[:max_len].rstrip(" ,;:-")
    return cleaned


def extract_public_metadata(draft_bytes):
    match = re.match(rb"^---\r?\n(.*?)\r?\n---(?:\r?\n|$)", draft_bytes, re.S)
    require(match is not None, "Missing article front matter")
    lines = match.group(1).decode("utf-8").splitlines()
    data = {}
    tags = []
    in_tags = False
    for line in lines:
        if in_tags:
            item_match = re.match(r"^\s+-\s+(.+)$", line)
            if item_match:
                val = _parse_yaml_scalar(item_match.group(1))
                if val:
                    tags.append(val)
                continue
            in_tags = False
        kv = re.match(r"^([A-Za-z0-9_-]+)\s*:\s*(.*)$", line)
        if not kv:
            continue
        key, raw_val = kv.group(1), kv.group(2)
        if key == "tags":
            inline = _parse_yaml_list(raw_val)
            if inline:
                tags = inline
            elif not raw_val.strip():
                in_tags = True
        elif key in ("title", "description", "category"):
            data[key] = _parse_yaml_scalar(raw_val)
    title = _sanitize_text(data.get("title", ""), max_len=160)
    description = _sanitize_text(data.get("description", ""), max_len=320)
    category = _sanitize_text(data.get("category", ""), max_len=40)
    clean_tags = [_sanitize_text(t, max_len=32) for t in tags]
    clean_tags = [t for t in clean_tags if t][:5]
    return {
        "title": title,
        "description": description,
        "category": category,
        "tags": clean_tags,
    }


def build_alt_text(title):
    clean_title = _sanitize_text(title, max_len=140).strip('"\'')
    require(bool(clean_title), "Missing title for alt text")
    return f"Editorial cover illustration for {clean_title}"


def build_cover_prompt(meta):
    title = meta["title"]
    description = meta["description"]
    category = meta["category"] or "technology"
    tags = ", ".join(meta["tags"]) if meta["tags"] else category
    return (
        "Create a refined, original conceptual editorial illustration in a wide 16:9 "
        "composition for a technical blog article.\n"
        f"Article title: {title}\n"
        f"Article summary: {description}\n"
        f"Subject area: {category} ({tags})\n"
        "Art direction: modern editorial magazine printmaking and architectural illustration "
        "style with tactile paper grain, subtle geometric precision, and generous negative space. "
        "Use a restrained palette of warm charcoal, deep ink slate, parchment cream, and muted "
        "terracotta/ochre accents that reads cleanly on both light and dark pages. "
        "Express the central theme through one cohesive visual metaphor rather than cluttered icons.\n"
        "Strict constraints: NO text, NO letters, NO words, NO numbers, NO logos, NO brand marks, "
        "NO watermarks, NO UI screenshots, NO fake dashboards, charts, or benchmark graphics, "
        "NO realistic human faces, and NO generic glowing sci-fi brains."
    )


def _validate_size(size):
    match = re.fullmatch(r"(\d{3,4})x(\d{3,4})", size)
    if not match:
        raise ValueError("Invalid cover image size format")
    w, h = int(match.group(1)), int(match.group(2))
    if w % 16 != 0 or h % 16 != 0:
        raise ValueError("Cover dimensions must be multiples of 16")
    if w <= h or w > MAX_EDGE or h > MAX_EDGE:
        raise ValueError("Cover size must be landscape within API edge limits")
    if w * 9 != h * 16:
        raise ValueError("Cover size must be exact 16:9 widescreen")
    pixels = w * h
    if not (MIN_PIXELS <= pixels <= MAX_PIXELS):
        raise ValueError("Cover pixel count out of API bounds")
    return f"{w}x{h}", (w, h)


def _validate_api_base(api_base):
    parsed = urlsplit(api_base)
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("API base URL must not contain credentials, query, or fragment")
    path = parsed.path.rstrip("/")
    if path != "/v1":
        raise ValueError("API base URL path must be /v1")
    if parsed.scheme == "https" and parsed.hostname == "api.openai.com" and parsed.port in (None, 443):
        return "https://api.openai.com/v1"
    if parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost", "::1"):
        host = f"[{parsed.hostname}]" if ":" in parsed.hostname else parsed.hostname
        port = f":{parsed.port}" if parsed.port else ""
        return f"http://{host}{port}/v1"
    raise ValueError("API base URL must be https://api.openai.com/v1 or loopback mock")


def load_allowlisted_env_file(env_file):
    """Parse only OPENAI_API_KEY and non-URL BLOG_COVER_* keys from a local .env file."""
    path = Path(env_file)
    if not path.exists():
        return {}
    require(path.is_file() and not path.is_symlink(), "Env file must be a regular non-symlink file")
    values = {}
    for raw_line in path.read_text("utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        if "=" not in line:
            continue
        key, raw_val = line.split("=", 1)
        key = key.strip()
        if key not in ENV_FILE_ALLOWLIST:
            continue
        val = raw_val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
            if val[0] == '"':
                try:
                    val = json.loads(val)
                except json.JSONDecodeError:
                    val = val[1:-1]
            else:
                val = val[1:-1]
        elif "#" in val:
            val = re.split(r"\s+#", val, maxsplit=1)[0].strip()
        values[key] = val
    return values


def _merge_env(env=None, env_file=None):
    merged = dict(os.environ if env is None else env)
    if env_file is not None:
        file_values = load_allowlisted_env_file(env_file)
        for key, value in file_values.items():
            if not merged.get(key, "").strip():
                merged[key] = value
    return merged


def load_config(env=None, env_file=None):
    try:
        source = _merge_env(env=env, env_file=env_file)
    except (OSError, UnicodeDecodeError, ValueError):
        return None, "invalid_config"
    enabled_raw = source.get("BLOG_COVER_ENABLED", "true").strip().lower()
    if enabled_raw in DISABLED_VALUES:
        return None, "disabled"
    api_key = source.get("OPENAI_API_KEY", "").strip()
    if not api_key:
        return None, "missing_api_key"
    model = source.get("BLOG_COVER_IMAGE_MODEL", DEFAULT_MODEL).strip()
    if not re.fullmatch(r"[A-Za-z0-9._-]{3,80}", model):
        return None, "invalid_config"
    quality = source.get("BLOG_COVER_IMAGE_QUALITY", DEFAULT_QUALITY).strip().lower()
    if quality not in ALLOWED_QUALITIES:
        return None, "invalid_config"
    fmt = source.get("BLOG_COVER_IMAGE_FORMAT", DEFAULT_FORMAT).strip().lower()
    if fmt not in ALLOWED_FORMATS:
        return None, "invalid_config"
    try:
        size_str, dims = _validate_size(source.get("BLOG_COVER_IMAGE_SIZE", DEFAULT_SIZE).strip())
        compression = int(source.get("BLOG_COVER_IMAGE_COMPRESSION", str(DEFAULT_COMPRESSION)).strip())
        timeout = int(source.get("BLOG_COVER_TIMEOUT_SECONDS", str(DEFAULT_TIMEOUT_SECONDS)).strip())
        api_base = _validate_api_base(source.get("BLOG_COVER_API_BASE", DEFAULT_API_BASE).strip())
    except ValueError:
        return None, "invalid_config"
    if not (1 <= compression <= 100) or not (5 <= timeout <= 180):
        return None, "invalid_config"
    return {
        "api_key": api_key,
        "model": model,
        "size": size_str,
        "dimensions": dims,
        "quality": quality,
        "format": fmt,
        "ext": ALLOWED_FORMATS[fmt],
        "compression": compression,
        "timeout": timeout,
        "api_base": api_base,
    }, None


def _has_existing_slug_asset(slug, repo_root=ROOT):
    for ext in COVER_EXTENSIONS:
        rel = f"public/images/blog/{slug}.{ext}"
        if (repo_root / rel).exists() or (repo_root / rel).is_symlink():
            return True
    try:
        for ext in COVER_EXTENSIONS:
            rel = f"public/images/blog/{slug}.{ext}"
            out = subprocess.check_output(
                ["git", "-C", str(repo_root), "ls-tree", "HEAD", "--", rel],
                stderr=subprocess.DEVNULL,
            )
            if out.strip():
                return True
    except (OSError, subprocess.SubprocessError):
        pass
    return False


def _sanitize_usage(usage):
    if not isinstance(usage, dict):
        return None
    sanitized = {}
    for key in ("input_tokens", "output_tokens", "total_tokens"):
        val = usage.get(key)
        if type(val) is int and val >= 0:
            sanitized[key] = val
    return sanitized or None


def _call_openai_images(config, prompt):
    endpoint = f"{config['api_base']}/images/generations"
    payload = {
        "model": config["model"],
        "prompt": prompt,
        "n": 1,
        "size": config["size"],
        "quality": config["quality"],
        "output_format": config["format"],
        "output_compression": config["compression"],
    }
    body = json.dumps(payload).encode("utf-8")
    request = Request(
        endpoint,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {config['api_key']}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "TarekAlaaddin-BlogCover/1.0",
        },
    )
    opener = build_opener(NoRedirects())
    started = time.monotonic()
    try:
        with opener.open(request, timeout=config["timeout"]) as response:
            status_code = response.status
            content_length = response.headers.get("Content-Length")
            raw = response.read(8_000_000)
    except HTTPError as err:
        duration_ms = int((time.monotonic() - started) * 1000)
        if err.code == 429:
            return None, {"reason": "quota_exceeded", "http_status": err.code, "duration_ms": duration_ms}
        if err.code in (401, 403):
            return None, {"reason": "auth_error", "http_status": err.code, "duration_ms": duration_ms}
        return None, {"reason": "api_error", "http_status": err.code, "duration_ms": duration_ms}
    except (TimeoutError, socket.timeout):
        duration_ms = int((time.monotonic() - started) * 1000)
        return None, {"reason": "timeout", "duration_ms": duration_ms}
    except URLError as err:
        duration_ms = int((time.monotonic() - started) * 1000)
        if isinstance(getattr(err, "reason", None), (TimeoutError, socket.timeout)):
            return None, {"reason": "timeout", "duration_ms": duration_ms}
        return None, {"reason": "network_error", "duration_ms": duration_ms}
    except (http.client.HTTPException, OSError):
        duration_ms = int((time.monotonic() - started) * 1000)
        return None, {"reason": "network_error", "duration_ms": duration_ms}
    duration_ms = int((time.monotonic() - started) * 1000)
    if status_code != 200:
        return None, {"reason": "api_error", "http_status": status_code, "duration_ms": duration_ms}
    if content_length is not None and content_length.strip().isdigit() and len(raw) < int(content_length.strip()):
        return None, {"reason": "network_error", "http_status": status_code, "duration_ms": duration_ms}
    try:
        parsed = json.loads(raw.decode("utf-8"))
        items = parsed.get("data")
        b64_data = items[0].get("b64_json") if isinstance(items, list) and items else None
        if not isinstance(b64_data, str) or not b64_data.strip():
            return None, {"reason": "invalid_response", "http_status": status_code, "duration_ms": duration_ms}
        image_bytes = base64.b64decode(b64_data, validate=True)
    except (UnicodeDecodeError, json.JSONDecodeError, ValueError, binascii.Error, AttributeError):
        return None, {"reason": "invalid_response", "http_status": status_code, "duration_ms": duration_ms}
    return {
        "image_bytes": image_bytes,
        "http_status": status_code,
        "duration_ms": duration_ms,
        "usage": _sanitize_usage(parsed.get("usage")),
    }, None


def _write_status_file(directory, status_obj):
    _atomic_write_private(
        directory / "cover-status.json",
        (json.dumps(status_obj, indent=2) + "\n").encode("utf-8"),
    )


def _record_status(directory, status_obj):
    _write_status_file(directory, status_obj)
    print(json.dumps(status_obj, separators=(",", ":")))
    return status_obj


def generate(run_dir, slug, *, repo_root=ROOT, env=None, env_file=None, resume=False):
    gate = _load_gate()
    directory = _check_run_dir(run_dir)
    _check_slug(slug)
    candidate_path = directory / "candidate.mdx"
    review_path = directory / "review.json"
    require(candidate_path.is_file() and not candidate_path.is_symlink(),
            "Missing approved candidate.mdx")
    require(review_path.is_file() and not review_path.is_symlink(),
            "Missing approved review.json")
    draft_bytes = candidate_path.read_bytes()
    raw = review_path.read_bytes()
    phase = "resume_cover" if resume else "cover"
    pilot = gate["approval_guard"](review_path, slug, raw, phase)
    status = _generate(gate, directory, slug, draft_bytes, raw, repo_root, env, env_file, resume)
    if pilot:
        rejected = status["status"] == "fallback" and status.get("http_status") in (401, 403, 429)
        gate["approval_guard"](review_path, slug, raw, "cover_failed" if rejected else "covered")
    return status


def _generate(gate, directory, slug, draft_bytes, raw, repo_root, env, env_file, resume):
    candidate_path = directory / "candidate.mdx"
    review_path = directory / "review.json"
    backup_path = directory / "candidate.mdx.editorial"
    report = json.loads(raw)

    # Idempotency check if this run already generated a cover and bound it in review.json.
    existing_cover = report.get("cover") if isinstance(report, dict) else None
    if existing_cover is not None:
        ext = ALLOWED_FORMATS.get(existing_cover.get("format", ""))
        cover_file = directory / f"cover.{ext}" if ext else None
        require(cover_file is not None and cover_file.is_file() and not cover_file.is_symlink(),
                "Recorded cover asset missing in run directory")
        asset_bytes = cover_file.read_bytes()
        gate["validate"](draft_bytes, report, slug=slug, asset_bytes=asset_bytes)
        status = {
            "status": "reused",
            "reason": "already_generated",
            "slug": slug,
            "image": existing_cover["image"],
            "asset_bytes": existing_cover["asset_bytes"],
            "width": existing_cover["width"],
            "height": existing_cover["height"],
            "format": existing_cover["format"],
            "model": existing_cover.get("model"),
        }
        print(json.dumps(status, separators=(",", ":")))
        return status

    # Safe fail-closed recovery if a previous run crashed between writing candidate.mdx
    # and review.json: only restore bytes whose SHA-256 matches review.json and pass gate.
    try:
        editorial_digest = gate["validate"](draft_bytes, report)
    except ValueError:
        if backup_path.is_file() and not backup_path.is_symlink():
            backup_bytes = backup_path.read_bytes()
            gate["validate"](backup_bytes, report)
            _atomic_write_private(candidate_path, backup_bytes)
            return _record_status(directory, {
                "status": "fallback",
                "reason": "interrupted_write_recovered",
                "reused": True,
                "slug": slug,
            })
        raise

    # Idempotency check across retries when an earlier attempt started or fell back.
    status_path = directory / "cover-status.json"
    if resume:
        require(status_path.is_file() and not status_path.is_symlink(), "Missing cover rejection")
        prior = json.loads(status_path.read_bytes())
        require(prior["status"] == "fallback" and prior.get("http_status") in (401, 403, 429)
                and prior["slug"] == slug, "Cover retry held")
    elif status_path.is_file() and not status_path.is_symlink():
        try:
            prior = json.loads(status_path.read_text("utf-8"))
        except (OSError, json.JSONDecodeError):
            prior = {}
        if prior.get("status") == "attempt_started":
            return _record_status(directory, {
                "status": "fallback",
                "reason": "interrupted_attempt",
                "reused": True,
                "slug": slug,
            })
        reused_fallback = {
            "status": "fallback",
            "reason": prior.get("reason") or "already_attempted",
            "reused": True,
            "slug": slug,
        }
        print(json.dumps(reused_fallback, separators=(",", ":")))
        return reused_fallback

    if _has_existing_slug_asset(slug, repo_root=repo_root):
        return _record_status(directory, {
            "status": "fallback",
            "reason": "existing_slug_asset",
            "slug": slug,
        })

    config, config_reason = load_config(env=env, env_file=env_file)
    if config_reason is not None:
        return _record_status(directory, {
            "status": "fallback",
            "reason": config_reason,
            "slug": slug,
        })

    public_path = gate["cover_public_path"](slug, config["format"])
    asset_rel = gate["cover_asset_relpath"](slug, config["format"])
    try:
        meta = extract_public_metadata(draft_bytes)
        if not meta["title"] or not meta["description"]:
            return _record_status(directory, {
                "status": "fallback",
                "reason": "invalid_content",
                "slug": slug,
            })
        alt_text = gate["expected_cover_alt"](draft_bytes)
        # Validate reversible front matter edit BEFORE any billed API request.
        preview_mdx, preview_diff = gate["apply_cover_frontmatter"](draft_bytes, public_path, alt_text)
        reconstructed = gate["reverse_cover_frontmatter"](preview_mdx, {
            "image": public_path,
            "image_alt": alt_text,
            **preview_diff,
        })
        require(reconstructed == draft_bytes, "Front matter cover transform not reversible")
        prompt = build_cover_prompt(meta)
    except ValueError:
        return _record_status(directory, {
            "status": "fallback",
            "reason": "invalid_content",
            "slug": slug,
        })

    # Persist attempt_started BEFORE sending the paid HTTP request so any crash or
    # kill mid-flight will not send a duplicate billed request on retry.
    _write_status_file(directory, {
        "status": "attempt_started",
        "reason": "in_progress",
        "slug": slug,
        "model": config["model"],
        "quality": config["quality"],
        "size": config["size"],
        "format": config["format"],
    })

    result, err = _call_openai_images(config, prompt)
    if err is not None:
        return _record_status(directory, {
            "status": "fallback",
            "slug": slug,
            "model": config["model"],
            "quality": config["quality"],
            "size": config["size"],
            "format": config["format"],
            **err,
        })

    image_bytes = result["image_bytes"]
    try:
        actual_fmt, width, height = gate["validate_image_bytes"](
            image_bytes,
            expected_format=config["format"],
            expected_size=config["dimensions"],
        )
    except ValueError:
        return _record_status(directory, {
            "status": "fallback",
            "reason": "invalid_image",
            "slug": slug,
            "model": config["model"],
            "quality": config["quality"],
            "size": config["size"],
            "format": config["format"],
            "http_status": result["http_status"],
            "duration_ms": result["duration_ms"],
        })

    updated_mdx, fm_diff = preview_mdx, preview_diff
    updated_report = dict(report)
    updated_report["sha256"] = hashlib.sha256(updated_mdx).hexdigest()
    updated_report["cover"] = {
        "status": "generated",
        "editorial_sha256": editorial_digest,
        "original_image_line": fm_diff["original_image_line"],
        "original_image_alt_line": fm_diff["original_image_alt_line"],
        "image": public_path,
        "image_alt": alt_text,
        "asset_path": asset_rel,
        "asset_sha256": hashlib.sha256(image_bytes).hexdigest(),
        "asset_bytes": len(image_bytes),
        "width": width,
        "height": height,
        "format": actual_fmt,
        "model": config["model"],
        "quality": config["quality"],
        "size": config["size"],
    }

    # Verify the transformed candidate + cover asset + reversible binding BEFORE writing.
    gate["validate"](updated_mdx, updated_report, slug=slug, asset_bytes=image_bytes)

    cover_file = directory / f"cover.{ALLOWED_FORMATS[actual_fmt]}"
    _atomic_write_private(cover_file, image_bytes)
    _atomic_write_private(backup_path, draft_bytes)
    _atomic_write_private(candidate_path, updated_mdx)
    _atomic_write_private(review_path, (json.dumps(updated_report, indent=2) + "\n").encode("utf-8"))

    status = {
        "status": "generated",
        "reason": "ok",
        "slug": slug,
        "image": public_path,
        "asset_path": asset_rel,
        "asset_bytes": len(image_bytes),
        "width": width,
        "height": height,
        "format": actual_fmt,
        "model": config["model"],
        "quality": config["quality"],
        "size": config["size"],
        "http_status": result["http_status"],
        "duration_ms": result["duration_ms"],
    }
    if result.get("usage"):
        status["usage"] = result["usage"]
    return _record_status(directory, status)


def _is_tracked_in_head(rel_path, repo_root):
    try:
        out = subprocess.check_output(
            ["git", "-C", str(repo_root), "ls-tree", "HEAD", "--", rel_path],
            stderr=subprocess.DEVNULL,
        )
        return bool(out.strip())
    except (OSError, subprocess.SubprocessError):
        return False


def _install_file(dest_path, rel_path, expected_bytes, repo_root):
    require(not dest_path.is_symlink(), f"Target cannot be a symbolic link: {rel_path}")
    require(not _is_tracked_in_head(rel_path, repo_root),
            f"Cannot overwrite an existing tracked file: {rel_path}")
    if dest_path.exists():
        require(dest_path.is_file() and dest_path.read_bytes() == expected_bytes,
                f"Cannot overwrite an existing file in checkout: {rel_path}")
        return
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    with os.fdopen(os.open(dest_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644), "wb") as handle:
        handle.write(expected_bytes)


def install(run_dir, slug, *, repo_root=ROOT):
    gate = _load_gate()
    directory = _check_run_dir(run_dir)
    _check_slug(slug)
    candidate_path = directory / "candidate.mdx"
    review_path = directory / "review.json"
    require(candidate_path.is_file() and not candidate_path.is_symlink(),
            "Missing approved candidate.mdx")
    require(review_path.is_file() and not review_path.is_symlink(),
            "Missing approved review.json")
    draft_bytes = candidate_path.read_bytes()
    raw = review_path.read_bytes()
    gate["approval_guard"](review_path, slug, raw, "install")
    report = json.loads(raw)
    cover = report.get("cover") if isinstance(report, dict) else None

    asset_bytes = None
    dest_asset = None
    asset_rel = None
    if cover is not None:
        fmt = cover.get("format")
        require(fmt in ALLOWED_FORMATS, "Invalid cover format in report")
        cover_file = directory / f"cover.{ALLOWED_FORMATS[fmt]}"
        require(cover_file.is_file() and not cover_file.is_symlink(),
                "Missing approved cover file in run directory")
        asset_bytes = cover_file.read_bytes()
        asset_rel = gate["cover_asset_relpath"](slug, fmt)
        dest_asset = repo_root / asset_rel

    gate["validate"](draft_bytes, report, slug=slug, asset_bytes=asset_bytes)

    mdx_rel = gate["candidate"](slug)
    dest_mdx = repo_root / mdx_rel
    if dest_asset is not None:
        for ext in COVER_EXTENSIONS:
            other_rel = f"public/images/blog/{slug}.{ext}"
            if other_rel == asset_rel:
                continue
            existing = repo_root / other_rel
            require(not existing.exists() and not existing.is_symlink()
                    and not _is_tracked_in_head(other_rel, repo_root),
                    "Cannot overwrite an existing cover asset in checkout")

    _install_file(dest_mdx, mdx_rel, draft_bytes, repo_root)
    if dest_asset is not None and asset_bytes is not None and asset_rel is not None:
        _install_file(dest_asset, asset_rel, asset_bytes, repo_root)
    return {
        "installed_mdx": mdx_rel,
        "installed_cover": asset_rel,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    gen = sub.add_parser("generate")
    gen.add_argument("run_dir", type=Path)
    gen.add_argument("slug")
    gen.add_argument("--resume", action="store_true")
    gen.add_argument("--env-file", type=Path, default=None,
                     help="Optional local .env file from which only OPENAI_API_KEY and BLOG_COVER_* keys are read")
    inst = sub.add_parser("install")
    inst.add_argument("run_dir", type=Path)
    inst.add_argument("slug")
    args = parser.parse_args()
    if args.command == "generate":
        generate(args.run_dir, args.slug, env_file=args.env_file, resume=args.resume)
    else:
        info = install(args.run_dir, args.slug)
        print(json.dumps(info, separators=(",", ":")))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as err:
        sys.exit(f"Cover hold: {err}")
