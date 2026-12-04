# Drill

A static test drill website in plain HTML, CSS and JavaScript.

> **Unofficial.** The course question sets (currently PB007 Software Engineering at FI MUNI, based on the Podzim 2026 / Autumn 2026 materials) are a student's own study notes. They are not affiliated with the courses or their teachers, and they contain no real exam questions. There is no build step and no runtime dependency, and all progress stays in the browser's `localStorage`.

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

Questions cite them with `@` lines (see below). The source is shown under the explanation, and a question whose sources are all `"kind": "book"` is marked "book only".

```sh
node scripts/check-sources.js pb007          # every question has a known source
node scripts/check-sources.js pb007 --list   # also print where each cited slide is in the corpus
```

The check covers the sets inside `sets/<course>/`. If the private, gitignored `corpus/<course>/` exists, it also checks that each cited slide or page exists there. Without the corpus that part is skipped.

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

`## Given` is optional. Each checklist item has a category in parentheses (used for weak spots) and a source (`@ task` when it only follows from the requirements). `check-sources.js` checks the task and checklist sources too.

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
- `[order]` lists its items with `-` in the correct order. They are always shuffled when shown.
- `[exact]` (exact fit) and `[sum]` (sum of options) are scored like the PB007 exam, 3.5 points per question, whatever the set's `mode`, `points` and `penalty`:
  - `[exact]`: 3.5 points only for exactly the correct set of options, otherwise 0.
  - `[sum]`: +3.5 is shared equally by the correct options and −3.5 by the wrong ones (4 options with 2 correct: ±1.75 each). The exam rounds the shares to 0.5 steps (±2 and ±1.5) and assigns the larger ones arbitrarily; the app uses the exact shares, which are the average of what the exam can give. Each ticked option adds its share; unticked options score 0, so a question can go below zero unless `floor` is on.
- An indented `>` line right after an option explains that option. It is shown under the option once the question is checked, and the results page lists the notes of the options answered wrongly. Unindented `>` lines after the options explain the whole question.
- `@ <id> <location>` lines cite a source and may appear anywhere in a question. Locations are `s12` (slide), `s12-14`, `p7` (page) or `p7-9`, separated by commas; anything else is shown as written.
- Question text may continue on the following lines, up to the first answer.
- Editing a question's text, answers or type makes it a new question, so its previous statistics no longer apply to it. Changing its explanations, option notes or `@` sources does not.

### Settings

Before the first question a file may also have `title:` and `tags:` (comma-separated; used by multi-file sets, see above), and may preset any of these settings. They only pre-fill the options form: people can still change them, and each set then remembers the last values used.

| Setting | Values |
| --- | --- |
| `time` | seconds per question, `0` for no limit |
| `count` | number of questions, `0` for all |
| `feedback` | `end` or `immediate` |
| `shuffleQuestions`, `shuffleAnswers` | `yes` or `no` |
| `mode` | `question` (all or nothing) or `answer` (per answer) |
| `points` | points for a correct question or answer |
| `penalty` | points lost for a wrong question or answer |
| `floor` | `yes` to stop a question scoring below zero |

With `mode: answer`, an incomplete question counts as partly correct when at least one answer is right and its sum before `floor` is not negative. Otherwise it counts as wrong.

## Adding a language

1. Copy `locales/en.json` to `locales/<code>.json` and translate it. Missing keys fall back to English.
2. Add the language to `LANGS` in `js/i18n.js`.

## Project layout

| Path | Purpose |
| --- | --- |
| `js/parser.js` | Question format parser |
| `js/modelling.js` | Modelling tasks: parser, LLM review prompt, PlantUML links, weak spots |
| `js/sources.js` | Source citations and their display text |
| `scripts/check-sources.js` | Checks that course questions cite known sources |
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
