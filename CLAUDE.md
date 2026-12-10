# CLAUDE.md

Drill is a static test-drill site (plain HTML, CSS, ES modules, no build step, progress in `localStorage`), public at https://drill.hutnan.dev (GitHub Pages from `main`). The owner is reworking it into an exam-study tool for their university courses, semester **Podzim 2026** (Autumn 2026): PB007 Software Engineering (FI MUNI) and BPE_MIE1 Mikroekonomie 1 (ESF MUNI), both live. More courses will follow: a new course starts with `"draft": true` in `sets/index.json` (hidden from the site, still checked by `check-set.js`) until the owner publishes it.

Read `README.md` for the question format, settings and layout. If `CLAUDE.local.md` exists, read it too: it holds private rules and the current plan.

## Rules

- **Unofficial.** The site and every course set say clearly that they are unofficial study notes, not affiliated with the course or its teachers, and name the semester the material is based on (Podzim 2026).
- **Every question cites its source**: at least the document, ideally the slide or page. Each course has a primary source: for PB007 the lecture slides (the book is secondary: cite it only next to a lecture or for a topic no lecture covers; book-only questions are marked), for BPE_MIE1 the textbook (Mankiw, *Zásady ekonomie*, cited by printed page; `"primary": "book"`).
- **Own words only.** Write questions and explanations yourself. Short quotes with a citation are fine. Never copy slides, the book, or official exam handouts and assignments wholesale onto the site.
- **Never add questions remembered from a real exam**, not even reworded: the course forbids sharing exam assignments in exact or reproduced form.
- **The converted course text in `corpus/` is private** (gitignored) and so is `references/` (symlinks to the owner's documents and notes). Never commit either.
- Code, comments and docs are in English. Each course's questions use the course's language: PB007 English, BPE_MIE1 Czech. UI strings stay in all four locales.

## Workflow

- Work on a branch. Commit freely; **never push without the owner's review**.
- **Merging into `main` needs a passing review by Gemini Hydrogen.** Run it with the `agy_review` MCP tool (`repo`, `base: main`, `model: gemini-4-hydrogen-high`, repo rules in `instructions`); the server diffs the branch itself and asks for `SEVERITY file:line — issue` lines and a final `VERDICT: PASS|FAIL`. Long reviews: `agy_start` with tool `agy_review`, then `agy_result(job_id, wait: 100)` until done. Fix blocker and major findings and re-run until PASS. Check every finding before acting on it: Gemini is often wrong. Pushing `main` deploys the public site (GitHub Pages); push only when the owner says so.
- Run Gemini only through the global `antigravity` MCP tools (`agy_ask`, `agy_research`, `agy_read`, `agy_write` with a dedicated `write_dir`, `agy_review`, `agy_compare`, and `agy_start`/`agy_result`/`agy_jobs` for background runs), never with plain `agy`. They run agy under bubblewrap: Gemini sees only the paths you name, writes only in `write_dir`, and has no shell (see `/mnt/data/dev/tools/mcp-servers/agy-sandbox`). Name `references/...` paths directly: symlinks inside a named folder are not followed. Run `git status` after every run.
- Tests: `mise run test` (`node --test`). Dev server: `mise run dev` (http://localhost:3000). Course sets: `node scripts/check-set.js <course>` (pb007, bpe_mie1) must report 0 errors.
- UI conventions (owner, 2026-12-04): the "catalogue card" design in `style.css` (light and blueprint-dark themes, every verdict also shown by a mark or strike, not colour alone); every UI string in all four locales; dates are **shown** as dd/mm/yyyy (`formatDate`, `formatDay`), but date **inputs** stay the browser's native picker: don't build a custom one.
- Agents commit unsigned (owner, 2026-12-03): the repo-local config sets `commit.gpgsign=false`. Never wait for a GPG prompt.
