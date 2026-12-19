#!/usr/bin/env python3
"""
Generate _data/publist.yml from _data/sources.yaml.

Inspired by greenelab/lab-website-template (Manubot) and adapted for AllanLab's
Jekyll data schema (_data/publist.yml).

Usage:
    python _cite/cite.py             # uses cache for already-resolved DOIs
    python _cite/cite.py --refresh   # re-fetches all DOIs from CrossRef / Manubot
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import requests
import yaml

ROOT = Path(__file__).resolve().parent.parent
SOURCES_FILE = ROOT / "_data" / "sources.yaml"
OUTPUT_FILE = ROOT / "_data" / "publist.yml"
CACHE_FILE = ROOT / "_cite" / ".cache.json"

USER_AGENT = "YANG-Lab-PolyU-CiteBot/1.0 (https://github.com/YANG-Lab-PolyU; mailto:guang.yg.yang@polyu.edu.hk)"

# Normalize abbreviated CrossRef container titles to full canonical journal names
JOURNAL_NORMALIZATION = {
    "J. Mater. Chem. C": "Journal of Materials Chemistry C",
    "J. Mater. Chem. A": "Journal of Materials Chemistry A",
    "Energy Environ. Sci.": "Energy & Environmental Science",
    "Adv. Mater.": "Advanced Materials",
    "Adv. Energy Mater.": "Advanced Energy Materials",
    "Adv. Funct. Mater.": "Advanced Functional Materials",
    "Adv. Sci.": "Advanced Science",
    "ACS Appl. Mater. Interfaces": "ACS Applied Materials & Interfaces",
    "ACS Energy Lett.": "ACS Energy Letters",
    "Phys. Chem. Chem. Phys.": "Physical Chemistry Chemical Physics",
    "J. Am. Chem. Soc.": "Journal of the American Chemical Society",
}

# Clean up chemical formula spaces introduced when CrossRef strips <sub>/<sup> tags
FORMULA_FIXES = [
    (r"\bSnO\s+2\b", "SnO2"),
    (r"\bTiO\s+2\b", "TiO2"),
    (r"\bAl\s+2\s*O\s+3\b", "Al2O3"),
    (r"\bCu\s+2\s*O\b", "Cu2O"),
    (r"\bSb\s+2\s*S\s+3\b", "Sb2S3"),
    (r"\bPbI\s+2\b", "PbI2"),
    (r"\bMA\s+\+", "MA+"),
    (r"\bPd\(\s*ii\s*\)", "Pd(II)"),
    (r"\bCu\s+x\s*S\b", "CuxS"),
]


def clean_text(text: str) -> str:
    if not text:
        return ""
    s = html.unescape(text)
    s = re.sub(r"<[^>]+>", " ", s)
    s = s.replace("\u2010", "-").replace("\u2011", "-")
    s = re.sub(r"\s+", " ", s).strip()
    for pat, repl in FORMULA_FIXES:
        s = re.sub(pat, repl, s)
    s = re.sub(r"\s+([,.;:)])", r"\1", s)
    s = re.sub(r"(\()\s+", r"\1", s)
    return s


def normalize_doi(raw_id: str) -> str:
    s = raw_id.strip()
    s = re.sub(r"^(doi:|https?://(dx\.)?doi\.org/)", "", s, flags=re.IGNORECASE)
    return s.strip()


def extract_year_from_crossref(msg: dict[str, Any]) -> int | None:
    # Prefer print issue date when present (e.g., Wiley/Elsevier/Nature print issues),
    # then issued date, then online publication date.
    for key in ("published-print", "issued", "published-online", "created"):
        parts = msg.get(key, {}).get("date-parts", [[]])
        if parts and parts[0] and parts[0][0]:
            return int(parts[0][0])
    return None


def fetch_crossref(doi: str, session: requests.Session) -> dict[str, Any] | None:
    url = f"https://api.crossref.org/works/{requests.utils.quote(doi, safe='')}"
    for attempt in range(3):
        try:
            resp = session.get(url, timeout=20)
            if resp.status_code == 404:
                return None
            if resp.status_code == 200:
                msg = resp.json().get("message", {})
                title = clean_text((msg.get("title") or [""])[0])
                authors_list = []
                for a in msg.get("author", []):
                    given = clean_text(a.get("given", ""))
                    family = clean_text(a.get("family", ""))
                    name = f"{given} {family}".strip() if (given or family) else clean_text(a.get("name", ""))
                    if name:
                        authors_list.append(name)
                journal = clean_text((msg.get("container-title") or [""])[0])
                journal = JOURNAL_NORMALIZATION.get(journal, journal)
                year = extract_year_from_crossref(msg)
                volume = str(msg.get("volume", "") or "").strip()
                issue = str(msg.get("issue", "") or "").strip()
                page = str(msg.get("page", "") or msg.get("article-number", "") or "").strip()
                canonical_doi = str(msg.get("DOI", doi)).strip()
                return {
                    "doi": canonical_doi,
                    "title": title,
                    "authors": ", ".join(authors_list),
                    "journal": journal,
                    "year": year,
                    "volume": volume,
                    "issue": issue,
                    "page": page,
                    "url": f"https://doi.org/{canonical_doi}",
                }
        except requests.RequestException:
            pass
        time.sleep(1.5 * (attempt + 1))
    return None


def fetch_manubot(raw_id: str) -> dict[str, Any] | None:
    """Fallback resolver via Manubot CLI if installed (supports doi:, pmid:, arxiv:, etc.)."""
    try:
        proc = subprocess.run(
            ["manubot", "cite", "--format=csljson", raw_id],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if proc.returncode != 0 or not proc.stdout.strip():
            return None
        items = json.loads(proc.stdout)
        if not items:
            return None
        csl = items[0]
        title = clean_text(csl.get("title", ""))
        authors_list = []
        for a in csl.get("author", []):
            name = f"{a.get('given', '')} {a.get('family', '')}".strip() or a.get("literal", "")
            if name:
                authors_list.append(clean_text(name))
        journal = clean_text(csl.get("container-title", ""))
        journal = JOURNAL_NORMALIZATION.get(journal, journal)
        date_parts = csl.get("issued", {}).get("date-parts", [[]])
        year = int(date_parts[0][0]) if (date_parts and date_parts[0] and date_parts[0][0]) else None
        doi = str(csl.get("DOI", "") or "").strip()
        url = f"https://doi.org/{doi}" if doi else str(csl.get("URL", "") or "").strip()
        return {
            "doi": doi,
            "title": title,
            "authors": ", ".join(authors_list),
            "journal": journal,
            "year": year,
            "volume": str(csl.get("volume", "") or "").strip(),
            "issue": str(csl.get("issue", "") or "").strip(),
            "page": str(csl.get("page", "") or "").strip(),
            "url": url,
        }
    except (FileNotFoundError, subprocess.SubprocessError, json.JSONDecodeError):
        return None


def format_authors(authors: str, corresponding: bool = False) -> str:
    """Clean author formatting and annotate Guang Yang with * if corresponding."""
    s = clean_text(authors)
    if corresponding and "Guang Yang*" not in s and "Guang Yang#*" not in s:
        s = re.sub(r"\bGuang Yang(#|†)?\b", lambda m: f"Guang Yang{m.group(1) or ''}*", s, count=1)
    return s


def build_display_citation(entry: dict[str, Any]) -> str:
    journal = entry.get("journal", "")
    year = entry.get("year", "")
    volume = entry.get("volume", "")
    issue = entry.get("issue", "")
    page = entry.get("page", "")
    status = entry.get("status", "")

    if status and not volume and not page:
        parts = [journal]
        if year:
            parts.append(str(year))
        return f"{' '.join(p for p in parts if p)} ({status})"

    parts = []
    if journal:
        parts.append(journal)
    if year:
        parts.append(str(year))
    citation = ", ".join(parts) if len(parts) == 2 else " ".join(parts)

    vol_str = ""
    if volume and issue:
        vol_str = f"{volume}({issue})"
    elif volume:
        vol_str = volume
    if vol_str:
        citation = f"{citation}, {vol_str}" if citation else vol_str
    if page:
        citation = f"{citation}, {page}" if citation else page
    return citation


def load_cache(refresh: bool) -> dict[str, Any]:
    if refresh or not CACHE_FILE.exists():
        return {}
    try:
        return json.loads(CACHE_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def load_existing_by_doi() -> dict[str, dict[str, Any]]:
    """Seed fallback metadata from already-generated _data/publist.yml for resilience."""
    if not OUTPUT_FILE.exists():
        return {}
    try:
        items = yaml.safe_load(OUTPUT_FILE.read_text(encoding="utf-8")) or []
        return {
            str(item["doi"]).lower(): item
            for item in items
            if isinstance(item, dict) and item.get("doi")
        }
    except Exception:
        return {}


def main() -> int:
    parser = argparse.ArgumentParser(description="Compile _data/sources.yaml into _data/publist.yml")
    parser.add_argument("--refresh", action="store_true", help="Ignore cache and re-fetch all DOIs")
    parser.add_argument("--offline", action="store_true", help="Do not make network requests; use cache/existing data only")
    args = parser.parse_args()

    if not SOURCES_FILE.exists():
        print(f"ERROR: {SOURCES_FILE} not found.", file=sys.stderr)
        return 1

    sources = yaml.safe_load(SOURCES_FILE.read_text(encoding="utf-8")) or []
    if not isinstance(sources, list):
        print("ERROR: _data/sources.yaml must contain a YAML list.", file=sys.stderr)
        return 1

    cache = load_cache(args.refresh)
    existing_by_doi = load_existing_by_doi()
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})

    seen_dois: set[str] = set()
    compiled: list[dict[str, Any]] = []
    errors: list[str] = []

    for idx, src in enumerate(sources, start=1):
        if not isinstance(src, dict) or src.get("remove"):
            continue

        raw_id = str(src.get("id", "") or "").strip()
        resolved: dict[str, Any] = {}

        if raw_id:
            doi = normalize_doi(raw_id) if raw_id.lower().startswith(("doi:", "10.", "http")) else ""
            cache_key = (doi or raw_id).lower()

            if doi:
                if cache_key in seen_dois:
                    errors.append(f"Duplicate DOI in sources.yaml: {doi}")
                    continue
                seen_dois.add(cache_key)

            if cache_key in cache:
                resolved = dict(cache[cache_key])
            elif args.offline and cache_key in existing_by_doi:
                ex = existing_by_doi[cache_key]
                resolved = {
                    "doi": ex.get("doi", doi),
                    "title": ex.get("title", ""),
                    "authors": ex.get("authors", ""),
                    "journal": ex.get("journal", ""),
                    "year": ex.get("year"),
                    "volume": ex.get("volume", ""),
                    "issue": ex.get("issue", ""),
                    "page": ex.get("page", ""),
                    "url": ex.get("link", {}).get("url", f"https://doi.org/{doi}"),
                }
            elif not args.offline:
                print(f"[{idx:02d}/{len(sources)}] Resolving {raw_id} ...", flush=True)
                if doi:
                    resolved = fetch_crossref(doi, session) or {}
                if not resolved:
                    resolved = fetch_manubot(raw_id) or {}
                if not resolved and cache_key in existing_by_doi:
                    print(f"  WARNING: Network lookup failed for {raw_id}; keeping existing record.", file=sys.stderr)
                    ex = existing_by_doi[cache_key]
                    resolved = {
                        "doi": ex.get("doi", doi),
                        "title": ex.get("title", ""),
                        "authors": ex.get("authors", ""),
                        "journal": ex.get("journal", ""),
                        "year": ex.get("year"),
                        "volume": ex.get("volume", ""),
                        "issue": ex.get("issue", ""),
                        "page": ex.get("page", ""),
                        "url": ex.get("link", {}).get("url", f"https://doi.org/{doi}"),
                    }
                if not resolved:
                    errors.append(f"Failed to resolve identifier: {raw_id}")
                    continue
                cache[cache_key] = dict(resolved)
                time.sleep(0.12)
            else:
                errors.append(f"Identifier not in cache during --offline run: {raw_id}")
                continue

        # Merge resolved metadata with explicit overrides from sources.yaml
        entry: dict[str, Any] = dict(resolved)
        for field in ("title", "authors", "journal", "year", "volume", "issue", "page", "doi", "url", "status"):
            if src.get(field) not in (None, ""):
                entry[field] = src[field]

        if not entry.get("title"):
            errors.append(f"Entry #{idx} ({raw_id or 'manual'}) is missing a title.")
            continue

        corresponding = bool(src.get("corresponding", False))
        authors_fmt = format_authors(str(entry.get("authors", "")), corresponding=corresponding)
        url = str(entry.get("url", "") or "").strip()
        if not url and entry.get("doi"):
            url = f"https://doi.org/{entry['doi']}"

        pub_record: dict[str, Any] = {
            "title": clean_text(str(entry["title"])),
            "authors": authors_fmt,
            "journal": clean_text(str(entry.get("journal", ""))),
            "year": int(entry["year"]) if entry.get("year") else None,
            "volume": str(entry.get("volume", "") or "").strip(),
            "issue": str(entry.get("issue", "") or "").strip(),
            "page": str(entry.get("page", "") or "").strip(),
            "doi": str(entry.get("doi", "") or "").strip(),
            "status": str(entry.get("status", "") or "").strip(),
            "corresponding": corresponding,
            "highlight": 1 if src.get("highlight") else 0,
            "link": {
                "url": url,
                "display": build_display_citation(entry),
            },
        }

        if src.get("image"):
            pub_record["image"] = str(src["image"]).strip()
        if src.get("header_image"):
            pub_record["header_image"] = str(src["header_image"]).strip()
        if src.get("showcase_image"):
            pub_record["showcase_image"] = str(src["showcase_image"]).strip()
        if src.get("description"):
            pub_record["description"] = clean_text(str(src["description"]))
        if src.get("note"):
            pub_record["note"] = str(src["note"]).strip()
        if src.get("note_url"):
            pub_record["note_url"] = str(src["note_url"]).strip()
        if src.get("tags"):
            pub_record["tags"] = list(src["tags"])

        compiled.append(pub_record)

    if errors:
        print("\nCitation build failed with errors:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    # Preserve sources.yaml order within each year while ensuring newest years come first
    indexed = list(enumerate(compiled))
    indexed.sort(key=lambda pair: (-(pair[1].get("year") or 9999), pair[0]))
    sorted_pubs = [p for _, p in indexed]

    total = len(sorted_pubs)
    for pos, pub in enumerate(sorted_pubs):
        pub["number"] = total - pos

    if not args.offline:
        CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")

    header = (
        "# AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.\n"
        "# Edit _data/sources.yaml and run `python _cite/cite.py` (or let GitHub Actions update it).\n\n"
    )
    yaml_body = yaml.safe_dump(
        sorted_pubs,
        allow_unicode=True,
        sort_keys=False,
        width=1000,
    )
    OUTPUT_FILE.write_text(header + yaml_body, encoding="utf-8")
    print(f"Successfully generated {OUTPUT_FILE} with {total} publications.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
