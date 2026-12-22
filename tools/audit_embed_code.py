#!/usr/bin/env python3
"""
tools/audit_embed_code.py — Embeds all verbatim files from reports/audit_code/
directly into the latest reports/chennai_audit_*.md report.
"""
from __future__ import annotations

from pathlib import Path

ROOT = Path.cwd()
REPORTS = ROOT / "reports"
CODE_DIR = REPORTS / "audit_code"
BT3 = "`" * 3
BT4 = "`" * 4


def main() -> None:
    report_path = sorted(REPORTS.glob("chennai_audit_*.md"))[-1]
    text = report_path.read_text(encoding="utf-8")

    marker = "\n---\n\nREPORT_PATH:"
    if marker in text:
        text = text.split(marker)[0].rstrip()

    sec11 = "\n---\n\n## 11. Verbatim Code Dumps"
    if sec11 in text:
        text = text.split(sec11)[0].rstrip()

    lang_map = {
        "package.json.txt": "json",
        "index.html.txt": "html",
        "index.css.txt": "css",
        "build.log": "text",
        "process_3d_models_sections.txt": "python",
    }

    parts = ["\n\n---\n\n## 11. Verbatim Code Dumps (Full Inline Contents)\n"]
    count = 0
    for fp in sorted(CODE_DIR.iterdir()):
        if not fp.is_file():
            continue
        body = fp.read_text(encoding="utf-8", errors="replace")
        lang = lang_map.get(fp.name, "ts")
        fence = BT4 if BT3 in body else BT3
        parts.append(
            f"### 11.{count + 1} `{fp.name}` ({fp.stat().st_size:,} bytes)\n\n"
            f"{fence}{lang}\n{body.rstrip()}\n{fence}\n"
        )
        count += 1

    parts.append(f"\n---\n\nREPORT_PATH: {report_path.resolve()}\n")
    report_path.write_text(text + "\n".join(parts), encoding="utf-8")

    all_files = [p for p in REPORTS.rglob("*") if p.is_file()]
    total_bytes = sum(p.stat().st_size for p in all_files)
    with open(report_path, "a", encoding="utf-8") as f:
        f.write(f"TOTAL_REPORTS_BYTES: {total_bytes}\n")

    idx_lines = [
        "# AUDIT INDEX",
        "",
        "| File | Bytes | Description |",
        "|---|---|---|",
    ]
    for p in sorted(REPORTS.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(ROOT).as_posix()
        desc = (
            "Main forensic audit report (with all verbatim code inline)"
            if p == report_path
            else "Audit artifact"
        )
        idx_lines.append(f"| `{rel}` | {p.stat().st_size:,} | {desc} |")
    idx_lines.extend(["", f"Total reports/ size: {total_bytes:,} bytes"])
    (REPORTS / "AUDIT_INDEX.md").write_text("\n".join(idx_lines) + "\n", encoding="utf-8")

    print(f"Embedded {count} files inline into {report_path.name}")
    print(f"REPORT_BYTES={report_path.stat().st_size}")
    print(f"TOTAL_REPORTS_BYTES={total_bytes}")


if __name__ == "__main__":
    main()
