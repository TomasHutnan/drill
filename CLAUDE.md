# CLAUDE.md

Drill is a static test-drill site (plain HTML, CSS, ES modules, no build step, progress in `localStorage`), public at https://drill.hutnan.dev (GitHub Pages from `main`). The owner is reworking it into an exam-study tool for their university courses, starting with PB007 Software Engineering at FI MUNI, semester **Podzim 2026** (Autumn 2026). More courses will follow.

Read `README.md` for the question format, settings and layout. If `CLAUDE.local.md` exists, read it too: it holds private rules and the current plan.

## Rules

- **Unofficial.** The site and every course set say clearly that they are unofficial study notes, not affiliated with the course or its teachers, and name the semester the material is based on (Podzim 2026).
- **Every question cites its source**: at least the document, ideally the slide or page. Lecture slides are the primary source. The book is secondary: cite it only next to a lecture or for a topic no lecture covers, and mark book-only questions as such.
- **Own words only.** Write questions and explanations yourself. Short quotes with a citation are fine. Never copy slides, the book, or official exam handouts and assignments wholesale onto the site.
- **Never add questions remembered from a real exam**, not even reworded: the course forbids sharing exam assignments in exact or reproduced form.
- **The converted course text in `corpus/` is private** (gitignored) and so is `references/` (symlinks to the owner's documents and notes). Never commit either.
- Code, comments, docs and the PB007 questions are in English.

## Workflow

- Work on a branch. Commit freely; **never push without the owner's review**.
- **Merging into `main` needs a passing review by Gemini Hydrogen.** Write the prompt to a file (`.review-<name>.prompt`, deleted afterwards) and run `python scripts/agy-readonly.py gemini-4-hydrogen-high <prompt-file> <out-file>`. The prompt asks for `severity file:line — issue` lines and a final `VERDICT: PASS|FAIL`. Fix blocker and major findings and re-run until PASS. Check every finding before acting on it: Gemini is often wrong.
- Run Gemini only through `scripts/agy-readonly.py` or `scripts/agy-write.py <model> <prompt> <out> --write <dir>`, never with `--dangerously-skip-permissions` and never with plain `agy`. Both run agy under bubblewrap with the filesystem read-only (`agy-write.py` makes only `--write` writable) and deny the shell and MCP: agy's own allow-list does not confine it (see `scripts/agy_sandbox.py`). Reads through the `references/` symlinks work. Run `git status` after every run.
- Tests: `mise run test` (`node --test`). Dev server: `mise run dev` (http://localhost:3000).
- Agents commit unsigned (owner, 2026-12-03): the repo-local config sets `commit.gpgsign=false`. Never wait for a GPG prompt.
