"""Convert a slide or book PDF to Markdown, one heading per PDF page.

Usage: python scripts/slides2md.py <pdf> <out.md> [--title T] [--unit Slide|Page] [--page-offset K] [--drop REGEX]...

--page-offset K heads PDF page n as `## Page n+K` (printed page numbers in books).

Uses `pdftotext -layout` page by page so headings match PDF pages. Bullets
(●○▪■•➢◦) become nested `-` items by indentation, wrapped lines are joined,
lone page numbers and repeated footers (--drop) are removed, and common
ligatures are fixed. Tables and diagrams come out as rough text: review them.
"""
import argparse
import re
import subprocess

BULLETS = "●○▪■•➢◦►▸✓✧◼▱❖◆◇▫□–"
LIGATURES = {"ﬁ": "fi", "ﬂ": "fl", "ﬀ": "ff", "ﬃ": "ffi", "ﬄ": "ffl", "­": "", " ": " "}


def page_count(pdf):
    out = subprocess.run(["pdfinfo", pdf], capture_output=True, text=True, check=True).stdout
    return int(re.search(r"^Pages:\s+(\d+)", out, re.M).group(1))


def page_text(pdf, n):
    return subprocess.run(["pdftotext", "-layout", "-f", str(n), "-l", str(n), pdf, "-"],
                          capture_output=True, text=True, check=True).stdout


def clean_page(raw, drops):
    for a, b in LIGATURES.items():
        raw = raw.replace(a, b)
    lines = [l.rstrip() for l in raw.replace("\f", "").split("\n")]
    lines = [l for l in lines if not re.fullmatch(r"\s*\d{1,3}\s*", l)]  # page numbers
    lines = [l for l in lines if not any(re.search(d, l) for d in drops)]

    items = []  # (kind, indent, text); kind: "b" bullet, "t" text, "" blank
    for l in lines:
        if not l.strip():
            items.append(("", 0, ""))
            continue
        indent = len(l) - len(l.lstrip())
        s = l.strip()
        s = re.sub(r"\s{3,}\d{1,3}$", "", s)  # slide number at the end of a line
        if (s[0] in BULLETS or 0xE000 <= ord(s[0]) <= 0xF8FF) and (len(s) == 1 or s[1] == " "):
            if s[1:].strip():  # skip empty bullets (their text is usually an image)
                items.append(("b", indent, s[1:].strip()))
        elif items and items[-1][0] == "b" and indent > items[-1][1]:
            k, i, t = items[-1]  # continuation of a wrapped bullet
            items[-1] = (k, i, t + " " + s)
        else:
            items.append(("t", indent, s))

    # Nesting: rank distinct bullet indents.
    levels = sorted({i for k, i, _ in items if k == "b"})
    out, blank = [], False
    for k, i, t in items:
        if not k:
            blank = True
            continue
        if blank and out:
            out.append("")
        blank = False
        if k == "b":
            depth = levels.index(i)
            out.append("  " * depth + "- " + t)
        else:
            out.append(t)
    # Drop blank lines between consecutive bullets.
    res = []
    for j, l in enumerate(out):
        if l == "" and res and res[-1].lstrip().startswith("- ") and j + 1 < len(out) and out[j + 1].lstrip().startswith("- "):
            continue
        res.append(l)
    return "\n".join(res).strip()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("pdf")
    p.add_argument("out")
    p.add_argument("--title", default="")
    p.add_argument("--unit", default="Slide")
    p.add_argument("--drop", action="append", default=[])
    p.add_argument("--page-offset", type=int, default=0)
    a = p.parse_args()
    n = page_count(a.pdf)
    parts = [f"# {a.title}\n"] if a.title else []
    for i in range(1, n + 1):
        body = clean_page(page_text(a.pdf, i), a.drop)
        parts.append(f"## {a.unit} {i + a.page_offset}\n\n{body or '_(no text: image only)_'}\n")
    with open(a.out, "w") as f:
        f.write("\n".join(parts))


if __name__ == "__main__":
    main()
