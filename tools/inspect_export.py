#!/usr/bin/env python3
"""Describe the shape of an Instagram data export without printing its contents.

Usage:
    python3 tools/inspect_export.py path/to/instagram-export.zip > export-shape.txt
    python3 tools/inspect_export.py path/to/unzipped-export-folder > export-shape.txt

Output: the file tree (sizes only) and, for every JSON file, the merged key
schema with value types and occurrence counts. No string values, names,
usernames or message text are printed. Numeric fields that look like
timestamps report only the min/max year. The output is safe to paste back.

Message threads are collapsed: inbox/<thread>/message_N.json files share one
schema, so the thread folder name (which contains a username) is replaced by
<thread>, and file numbers by N.

Stdlib only, nothing leaves the machine.
"""

import json
import re
import sys
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

MOJIBAKE = re.compile(r"[\u00c2-\u00f4][\u0080-\u00bf]")
THREAD_DIR = re.compile(r"(?<=/)(inbox|message_requests|archived_threads|filtered_threads)/[^/]+/")
NUMBERED = re.compile(r"_\d+\.(json|html)$")


def normalize(path: str) -> str:
    path = THREAD_DIR.sub(lambda m: f"{m.group(1)}/<thread>/", "/" + path)[1:]
    return NUMBERED.sub(r"_N.\1", path)


class Schema:
    def __init__(self):
        self.types = defaultdict(int)  # key path -> type -> count
        self.years = {}  # key path -> [min, max]
        self.mojibake_strings = 0
        self.strings = 0

    def walk(self, value, path="$"):
        kind = type(value).__name__
        self.types[(path, kind)] += 1
        if isinstance(value, dict):
            for k, v in value.items():
                # Some exports use usernames or titles as dict keys; collapse those.
                key = k if re.fullmatch(r"[a-z_0-9]+", k) else "<dynamic-key>"
                self.walk(v, f"{path}.{key}")
        elif isinstance(value, list):
            for v in value:
                self.walk(v, f"{path}[]")
        elif isinstance(value, str):
            self.strings += 1
            if MOJIBAKE.search(value):
                self.mojibake_strings += 1
        elif isinstance(value, (int, float)) and not isinstance(value, bool):
            year = guess_year(value)
            if year:
                lo, hi = self.years.get(path, (year, year))
                self.years[path] = (min(lo, year), max(hi, year))


def guess_year(n):
    for scale in (1, 1000):  # seconds, milliseconds
        secs = n / scale
        if 1262304000 <= secs <= 2051222400:  # 2010..2035
            return datetime.fromtimestamp(secs, tz=timezone.utc).year
    return None


def iter_files(root: Path):
    if root.is_file() and zipfile.is_zipfile(root):
        with zipfile.ZipFile(root) as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                data = zf.read(info) if info.filename.endswith(".json") else None
                yield info.filename, info.file_size, data
    elif root.is_dir():
        for p in sorted(root.rglob("*")):
            if p.is_file():
                rel = str(PurePosixPath(*p.relative_to(root).parts))
                yield rel, p.stat().st_size, p.read_bytes() if p.suffix == ".json" else None
    else:
        sys.exit(f"not a zip or directory: {root}")


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    root = Path(sys.argv[1])
    groups = defaultdict(lambda: {"files": 0, "bytes": 0, "schema": None, "errors": 0})

    for name, size, data in iter_files(root):
        g = groups[normalize(name)]
        g["files"] += 1
        g["bytes"] += size
        if data is None:
            continue
        g["schema"] = g["schema"] or Schema()
        try:
            g["schema"].walk(json.loads(data))
        except (ValueError, UnicodeDecodeError):
            g["errors"] += 1

    print(f"# export shape: {len(groups)} distinct paths\n")
    print("## file tree (normalized)")
    for path in sorted(groups):
        g = groups[path]
        print(f"{g['files']:>6} file(s) {g['bytes']:>12,} B  {path}")

    print("\n## json schemas")
    for path in sorted(groups):
        s = groups[path]["schema"]
        if not s:
            continue
        print(f"\n### {path}")
        if groups[path]["errors"]:
            print(f"  !! {groups[path]['errors']} file(s) failed to parse")
        print(f"  strings: {s.strings}, with latin-1 mojibake pattern: {s.mojibake_strings}")
        for (key, kind), count in sorted(s.types.items()):
            years = s.years.get(key) if kind in ("int", "float") else None
            extra = f"  years {years[0]}-{years[1]}" if years else ""
            print(f"  {key}: {kind} x{count}{extra}")


if __name__ == "__main__":
    main()
