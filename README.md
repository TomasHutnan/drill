# Drill

A static test drill website in plain HTML, CSS and JavaScript.

> **Unofficial.** The course question sets (PB007 Software Engineering at FI MUNI, and BPE_MIE1 Mikroekonomie 1 at ESF MUNI in preparation, both based on the Podzim 2026 / Autumn 2026 materials) are a student's own study notes. They are not affiliated with the courses or their teachers, and they contain no real exam questions. There is no build step and no runtime dependency, and all progress stays in the browser's `localStorage`.

## Running

The site uses ES modules and `fetch`, so it must be served over HTTP rather than opened as a file.

```sh
mise run dev    # http://localhost:3000
mise run test   # unit tests
```

## Deployment

The site is served by GitHub Pages from the root of `main` at https://drill.hutnan.dev. The `CNAME` file holds the custom domain, and `.nojekyll` turns off Jekyll processing.

1. Add a DNS record `drill CNAME tomashutnan.github.io`. In Cloudflare, set it to "DNS only".
2. In the repository, open Settings → Pages, deploy from the `main` branch and `/ (root)`, and set the custom domain to `drill.hutnan.dev`.
3. Turn on "Enforce HTTPS" once GitHub has issued the certificate.

## Review schedule

Every answer can be rated **sure**, **unsure** or **guess** before it is checked (a setup option, on by default). The results page counts the ratings, and a wrong or partly right answer rated "sure" is flagged as a likely misconception.

Each set page shows a spaced-repetition schedule computed from the saved attempts (`js/review.js`, Leitner boxes):

- A right answer moves a question up one box, so it comes back after 1, 3, 7, 14 and then 30 days. It only counts when the question was due: answering again the same day does not promote it.
- "Unsure" keeps the question in its box, and "guess" sends it back to box 1, as does a wrong or partly right answer (due tomorrow). Skipped questions do not count.
- Due questions start with the confident mistakes, then the longest overdue. A question count keeps the most urgent ones.
- With an exam date (stored per course, included in backups), the gap is at most half the days left, so every answered question comes up again before the exam.

The question pools are all questions, due for review, never answered, and mistakes (last answer not right).

## Adding a question set

1. Add a text file to `sets/`, or to `sets/<course>/` for a course.
2. List it in `sets/index.json`: under `sets`, or under its course in `courses`.

```json
{
  "sets": ["my-set.txt"],
  "courses": [
    {
      "id": "pb007", "title": "PB007 Software Engineering", "semester": "Podzim 2026 (Autumn 2026)",
      "sets": [
        { "id": "pb007/exam", "title": "PB007 Software Engineering – exam practice",
          "files": ["pb007/exam/L01.txt", "pb007/exam/L02.txt", "pb007/exam/D01.txt"] }
      ]
    }
  ]
}
```

Each course is shown as its own group with an "unofficial study notes" notice naming the semester. A plain list of filenames still works for an index without courses.

A course set is either one file or `{ id, title, files }`: one set built from several files, which keeps a large set easy to edit. Each file is a part with its own `title:` and `tags:` lines. Before starting, the user picks which parts to practise; parts are grouped by their first tag, and a tag's checkbox switches all its parts (for example `tags: Theory` for lectures and `tags: UML` for notation questions). History and statistics belong to the whole set. Settings come from the first file that sets them.

### Sources

A course has `sets/<course>/sources.json`, which maps source ids to public titles:

```json
{ "L04": { "title": "Lecture 4 – Analysis and design", "kind": "lecture" },
  "B1": { "title": "Sommerville, Software Engineering, 10th ed., ch. 1 – Introduction", "kind": "book" } }
```

Questions cite them with `@` lines (see below). The source is shown under the explanation, and a question whose sources are all `"kind": "book"` is marked "book only", because lectures are PB007's primary source. A course whose primary source is the book sets `"primary": "book"` in `sets/index.json` (BPE_MIE1), and then nothing is marked.

A course with `"draft": true` in `sets/index.json` is left out of the site but still checked by `check-set.js`: use it while a course's chapters are still empty.

```sh
node scripts/check-set.js pb007          # sources and graphs of every question
node scripts/check-set.js pb007 --list   # also print where each cited slide is in the corpus
```

(`scripts/check-sources.js` is the old name and still works.) The check covers the sets inside `sets/<course>/`. It also checks every graph (see [Graphs](#graphs)). If the private, gitignored `corpus/<course>/` exists, it also checks that each cited slide or page exists there. Without the corpus that part is skipped.

## Modelling tasks

A course can list modelling tasks in `sets/index.json` (`"modelling": ["pb007/modelling/M01-gym.txt"]`). The course gets a "Modelling practice" card. Each task asks for one diagram; the student solves it on paper or in PlantUML, then:

- reveals the model solution and ticks a checklist (self-checks are saved, and the most-missed checklist categories are shown as weak spots), or
- copies a review prompt for an LLM: the task, the given diagram, their own solution (or a note to attach a photo), optionally the model solution, the checklist and grading instructions.

Diagrams are shown as PlantUML text; "Render" sends the text to plantuml.com and shows the image.

````text
title: Gym: class diagram
diagram: class
minutes: 40
@ D04 s10-31

## Task

Requirements, in paragraphs and `- ` or `1. ` lists, with inline `code` and **bold**.

## Given

```plantuml
@startuml
...
@enduml
```

## Model solution

```plantuml
@startuml
...
@enduml
```

Notes: decisions, acceptable alternatives, common mistakes.

## Checklist

- (multiplicity) Every association end has a multiplicity. @ D04 s24
- (requirements) A member books 0..* classes. @ task
````

`## Given` is optional. Each checklist item has a category in parentheses (used for weak spots) and a source (`@ task` when it only follows from the requirements). `check-set.js` checks the task and checklist sources too.

## Question format

```text
title: My question set
tags: Geography

# Optional default settings, before the first question:
mode: answer
penalty: 0.5

# Lines starting with # are comments.
[single] What is the capital of Slovakia?
- Prague
* Bratislava
- Vienna
> Optional explanation shown after answering.

[multi] Which of these are EU members?
* Slovakia
* Czechia
- Norway

[order] Sort from the smallest to the largest:
- Mouse
- Dog
- Elephant

[exact] Which of these are prime numbers?
@ L01 s12
* 2
* 3
- 4
- 6
> 4 = 2 × 2 and 6 = 2 × 3.

[sum] Which of these are mammals?
@ L02 s3-5, s9
@ B1 p7
* Whale
  > It breathes air and feeds its young with milk.
- Shark
  > A fish: it breathes through gills.
* Bat
- Penguin
  > A bird.
> Mammals feed their young with milk.
```

- `[single]` needs exactly one answer marked `*`; `[multi]` needs at least one.
- `[click]` answers by clicking a graph: see [Graphs](#graphs).
- `[cloze]`, `[number]` and `[recall]` have no option lines: see [Fill-in, typed and recall questions](#fill-in-typed-and-recall-questions).
- `[order]` lists its items with `-` in the correct order. They are always shuffled when shown.
- `[exact]` (exact fit) and `[sum]` (sum of options) are scored like the PB007 exam, 3.5 points per question, whatever the set's `mode`, `points` and `penalty`:
  - `[exact]`: 3.5 points only for exactly the correct set of options, otherwise 0.
  - `[sum]`: +3.5 is shared equally by the correct options and −3.5 by the wrong ones (4 options with 2 correct: ±1.75 each). The exam rounds the shares to 0.5 steps (±2 and ±1.5) and assigns the larger ones arbitrarily; the app uses the exact shares, which are the average of what the exam can give. Each ticked option adds its share; unticked options score 0, so a question can go below zero unless `floor` is on.
- An indented `>` line right after an option explains that option. It is shown under the option once the question is checked, and the results page lists the notes of the options answered wrongly. Unindented `>` lines after the options explain the whole question.
- `@ <id> <location>` lines cite a source and may appear anywhere in a question. Locations are `s12` (slide), `s12-14`, `p7` (page) or `p7-9`, separated by commas; anything else is shown as written.
- Question text may continue on the following lines, up to the first answer.
- Question text, explanations and option notes may contain tables (GFM pipe tables: lines starting with `|`, an optional `|---|--:|` row under the header) and fenced blocks (```` ``` ````). Inside a block, lines are read as they are: a `- ` line is not an answer and `#` is not a comment. In explanations and notes, prefix each block line with `>` like the rest of the text.
- Editing a question's text, answers or type makes it a new question, so its previous statistics no longer apply to it. Changing its explanations, option notes or `@` sources does not.

### Formulas

Question text, options, explanations, notes and table cells may contain TeX formulas, rendered with [KaTeX](https://katex.org) (vendored in `vendor/katex/`, MIT licence, no network access):

- `$…$` inline, `$$…$$` on its own (display). A formula ends at a blank line.
- Like Pandoc, `$` opens a formula only when a non-space follows, and closes it only when a non-space precedes and no digit follows, so "$440M in 30 minutes" stays text. Write `\$` for a literal dollar sign.
- Czech decimal commas need braces in TeX: `$0{,}4$` (otherwise KaTeX adds a space after the comma); thousands are separated with `\,`: `$12\,000$`.
- Options of a `[cloze]` dropdown cannot hold markup: a formula there is shown as plain text, with common commands turned into symbols (`$P(X \le x)$` → P(X ≤ x), `\frac{1}{2}` → 1/2). Keep such formulas simple.
- KaTeX runs with `trust` off, so imported sets cannot add links or HTML through TeX commands.

Rewriting a question's text or options with formulas makes it a new question (see above). To keep its statistics, add `# id: <old id>` under the question line: the question keeps that id. Older versions of the app read the line as a comment.

### Fill-in, typed and recall questions

```text
[cloze] Let X be {a random value|*a random variable}. Its variance is the {first|*second} moment.
> Each {…|…} is a dropdown; the option marked * is correct. \{ and \} are literal braces.

[number] What is the probability that two dice sum to 7?
= 1/6
= 0.1667 ± 0.001
> Six of the 36 pairs.

[recall] State and prove Markov's inequality.
- Statement with X ≥ 0 and t > 0
- The auxiliary variable Y = t·1[X ≥ t]
> The model answer, shown once the learner has explained it.
```

- `[cloze]` shows a dropdown for every `{…|…}` blank in the text (a blank needs a `|` and exactly one `*`). It scores like `[single]`, or per blank with `mode: answer`. After checking, every blank gets ✓ or ✗ and a wrong one shows the correct option. Blank lines separate paragraphs; a blank stays on one line.
- `[number]` takes a typed answer. `=` lines list the accepted answers: a number, a fraction or an expression (`+ - * / ^`, parentheses, `log` base 2, `log10`, `ln`, `sqrt`, `exp`, `abs`, `e`, `pi`), with an optional tolerance `± 0.01`. Without one, an answer rounded to 3 decimal places is accepted. The learner may type expressions too (`3/8`, `-(1/4)*log(1/4)`, decimal point or comma), and sees their value while typing. An `=` answer that is not a number (such as `= undef`) must be typed exactly, ignoring case.
- `[recall]` asks for an explanation (out loud, on paper, or in an optional notes field). The learner then shows the model answer (the `>` lines) and ticks the key points (`-` lines) they covered. It is self-graded: the score is the share of ticked points, never negative, and all points make it correct.

### Settings

Before the first question a file may also have `title:` and `tags:` (comma-separated; used by multi-file sets, see above), and may preset any of these settings. They only pre-fill the options form: people can still change them, and each set then remembers the last values used.

| Setting | Values |
| --- | --- |
| `time` | seconds per question, `0` for no limit |
| `count` | number of questions, `0` for all |
| `feedback` | `end` or `immediate` |
| `layout` | `one` (a question at a time) or `all` (the whole test on one page, like a paper exam) |
| `testTime` | minutes for the whole test with `layout: all`, `0` for no limit |
| `shuffleQuestions`, `shuffleAnswers` | `yes` or `no` |
| `mode` | `question` (all or nothing) or `answer` (per answer) |
| `points` | points for a correct question or answer |
| `penalty` | points lost for a wrong question or answer |
| `floor` | `yes` to stop a question scoring below zero |
| `decimal` | `dot` or `comma`: how graph ticks and coordinates are written (`1.5` or `1,5`) |

With `layout: all` every question is on one page: a strip at the top shows which are answered and flagged and jumps to them, answers are shown only after submitting (so `feedback` and `time` do not apply), and `[recall]` questions then show their model answers to tick the key points before the results.

With `mode: answer`, an incomplete question counts as partly correct when at least one answer is right and its sum before `floor` is not negative. Otherwise it counts as wrong.

### Graphs

A ```` ```graph ```` block draws a graph (inline SVG, no library). One command per line; coordinates use a decimal point whatever the `decimal` setting:

````text
```graph
x 0..4 step 1 "množství"          axis range, tick step and label (step and label optional)
y 0..12 step 3 "cena"
grid                              background grid at the ticks
line S (0,2) (4,10)               polyline, named at its last point
line D' (0,14) (4,2) dashed
curve I1 (1,10) (2,5) (4,2.5)     smooth curve through the points
point E (2,6) guides              dot; guides: dashed lines to both axes, values on the axes
label "S'" (3.6,9) nw             free text
arrow (2.6,4.2) (3.1,4.7)         e.g. a shift
area after "ztráta mrtvé váhy" (1,9) (2,6) (1,4)
panel "(b)"                       starts the next panel (2-column grid); each panel has its own x and y
```
````

- Flags after a command: `dashed`; `after` (shown only once the question is checked, so an explanation or the checked question can show the surplus or the deadweight loss); `guides` (points); a label position `n ne e se s sw w nw`.
- Areas are hatched (never colour alone) and their labels form a legend. Every graph has a generated text description ("Graph description") that screen readers also get.
- Lines starting with `#` are comments. `# check:` lines are assertions that `check-set.js` verifies, so a calculation answer matches its figure: `# check: area(R2) = 2.5` (an area or region with a name: `area A1 "label" …`), `# check: E on S D` (a point on lines or curves), `# check: x(E) = 2`, `# check: y(E) = 6`.
- The graph source is part of the question text, so changing a figure makes a new question.

**Graphs as options.** A graph block right after an option line belongs to that option, and the option text is its caption. The options are shown as a grid of graphs. Every option needs a graph.

````text
[single] Which graph shows an increase in demand?
* (a)
```graph
...
```
  > Option notes follow the graph.
- (b)
```graph
...
```
````

**`[click]` questions.** The graph in the question text declares invisible `region NAME (..) (..) (..)` polygons and `target NAME (x,y)` points; each answer names one, followed by its text:

````text
[click] Click the deadweight loss.
```graph
...
region R1 (0,9) (1,9) (1,4) (0,4)
region R2 (1,9) (2,6) (1,4)
# check: area(R2) = 2.5
```
* R2 Ztráta mrtvé váhy
- R1 Daňový příjem
````

One `*` scores like `[single]`, several like `[multi]`. Answers are never shuffled. Before checking, targets are named neutrally ("Area 1", "Point 2") and can be chosen with Tab and Enter; after checking each chosen target gets ✓ or ✗, a missed one is hatched, and every answer is listed with its note. Regions must not overlap (`check-set.js`).

**Question style.** `[click]` questions and questions with graph options are *interactive*; all others are *exam style*. When a set has both, its options offer a "Question style" filter (all, exam style only, interactive only), remembered per set; it applies to every pool and to the review schedule.

`sets/demo/graphs.txt` (not listed on the site) shows every feature.

## Adding a language

1. Copy `locales/en.json` to `locales/<code>.json` and translate it. Missing keys fall back to English.
2. Add the language to `LANGS` in `js/i18n.js`.

## Project layout

| Path | Purpose |
| --- | --- |
| `js/parser.js` | Question format parser |
| `js/math.js`, `js/views/math.js` | Splitting text into `$…$` formulas; rendering them with KaTeX |
| `vendor/katex/` | KaTeX 0.19.1 (MIT): script, stylesheet, fonts |
| `js/answers.js` | `[cloze]` blanks, `[number]` answers and the expression evaluator |
| `js/rich.js`, `js/views/rich.js` | Tables and fenced blocks in question text: splitting, plain text, rendering |
| `js/graph.js`, `js/views/graphView.js` | Graph notation: parser, layout, description; SVG rendering |
| `js/views/clickGraph.js` | Clickable targets of `[click]` questions |
| `js/graphCheck.js` | Graph assertions and overlap checks for `check-set.js` |
| `js/modelling.js` | Modelling tasks: parser, LLM review prompt, PlantUML links, weak spots |
| `js/sources.js` | Source citations and their display text |
| `scripts/check-set.js` | Checks course questions: sources, graphs and their assertions (`check-sources.js` is an alias) |
| `js/grading.js` | Scoring and per-question statistics |
| `js/review.js` | Spaced repetition: review boxes, due and new questions, exam-date intervals |
| `js/session.js` | Quiz session creation and completion |
| `js/export.js` | Statistics tables and file formats |
| `js/sets.js` | Built-in and imported sets |
| `js/store.js` | `localStorage` access |
| `js/i18n.js` | Translations |
| `js/dom.js` | DOM helpers |
| `js/app.js` | Navbar and routing |
| `js/views/` | One module per page |
| `style.css` | The "catalogue card" design: index cards with a red heading rule, light and dark (blueprint) themes |
| `icon.svg` | Logo and favicon (a drill bit on the card's red rule; switches to the blueprint version in dark mode) |
| `fonts/` | Self-hosted Source Serif 4 and IBM Plex Mono (SIL Open Font License, see `fonts/OFL-*.txt`) |
