import { clozeSegments } from '../answers.js';
import { cls, h } from '../dom.js';
import { answerText, questionText } from '../export.js';
import { percent, round } from '../grading.js';
import { formatDate, t } from '../i18n.js';
import { createSession, mistakes } from '../session.js';
import { getSet } from '../sets.js';
import { attemptsOf } from '../store.js';
import { exportPanel } from './exportPanel.js';
import { renderGraph } from './graphView.js';
import { math } from './math.js';
import { rich } from './rich.js';
import { sourceNote } from './sourceNote.js';
import { startQuiz } from './quiz.js';

// Notes of the options this answer got wrong: wrongly ticked or wrongly left out.
function missedNotes(q, item, set) {
  if (q.type === 'order' || !q.notes?.length) return null;
  const chosen = item.answer ?? [];
  const missed = q.options
    .map((_, i) => i)
    .filter((i) => q.notes[i] && chosen.includes(i) !== q.correct.includes(i));
  if (!missed.length) return null;
  return h(
    'ul',
    { class: 'option-notes' },
    missed.map((i) => h('li', null, h('strong', null, math(q.options[i])), ' – ', rich(q.notes[i], { tag: 'span', context: { checked: true, decimal: set.options.decimal } }))),
  );
}

// For graph options: the chosen and the correct graphs, captioned, so "(b)" means something here.
function optionGraphs(q, item, set) {
  if (!q.optionGraphs) return null;
  const shown = q.options.map((_, i) => i).filter((i) => q.optionGraphs[i] != null && (q.correct.includes(i) || item.answer?.includes(i)));
  return h(
    'div',
    { class: 'review-graphs' },
    shown.map((i) => {
      const role = [q.correct.includes(i) && t('col.correct'), item.answer?.includes(i) && t('col.answer')].filter(Boolean).join(' · ');
      return renderGraph(q.optionGraphs[i].split('\n'), { checked: true, decimal: set.options.decimal, caption: `${q.options[i]} – ${role}` });
    }),
  );
}

// [cloze]: the text once, every blank showing the chosen option with ✓ or ✗ (and struck through
// when wrong), followed by the correct option for a wrong or empty blank.
function clozeReview(q, item) {
  const answer = item.answer ?? [];
  const blank = (index) => {
    const { options, correct } = q.blanks[index];
    const chosen = answer[index] ?? null;
    const right = chosen === correct;
    const chip = h(
      'span',
      { class: cls('blank-review', right ? 'right' : 'wrong') },
      chosen === null
        ? h('span', { class: 'empty' }, h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'sr-only' }, t('quiz.unanswered')))
        : h('span', { class: 'chosen' }, math(options[chosen])),
      h('span', { class: 'verdict', 'aria-hidden': 'true' }, right ? '✓' : '✗'),
      h('span', { class: 'sr-only' }, ` ${t(right ? 'quiz.right' : 'quiz.wrong')}`),
    );
    if (right) return chip;
    const fix = h(
      'span',
      { class: 'blank-review right fix' },
      h('span', { 'aria-hidden': 'true' }, '→\u00a0'),
      h('span', { class: 'sr-only' }, `${t('col.correct')}: `),
      math(options[correct]),
    );
    return [chip, ' ', fix];
  };
  const paragraphs = [[]];
  for (const segment of clozeSegments(q.text)) {
    if (typeof segment !== 'string') paragraphs.at(-1).push(blank(segment));
    else
      segment.split(/\n/).forEach((part, i) => {
        if (i) paragraphs.push([]);
        if (part) paragraphs.at(-1).push(math(part));
      });
  }
  return h('div', { class: 'review-question' }, paragraphs.filter((p) => p.length).map((p) => h('p', { class: 'cloze-review' }, p)));
}

function reviewItem(q, item, set) {
  const cloze = q.type === 'cloze';
  return h(
    'li',
    { class: cls('review', item.status) },
    h(
      'p',
      { class: 'muted' },
      `#${q.number} · ${t(`status.${item.status}`)} · ${round(item.earned)} / ${round(item.max)}`,
      item.confidence && ` · ${t(`conf.${item.confidence}`)}`,
    ),
    isSureWrong(item) && h('p', { class: 'sure-wrong' }, t('conf.sureWrong')),
    cloze
      ? clozeReview(q, item)
      : h('div', { class: 'review-question' }, rich(questionText(q), { context: { checked: true, decimal: set.options.decimal } })),
    item.status !== 'correct' &&
      !cloze &&
      h('p', null, `${t('col.answer')}: `, math(answerText(q, item.answer) || (item.status === 'skipped' ? t('status.skipped') : '—'))),
    item.status !== 'correct' && !cloze && h('p', null, `${t('col.correct')}: `, math(answerText(q, q.correct))),
    item.status !== 'correct' && optionGraphs(q, item, set),
    item.status !== 'correct' && missedNotes(q, item, set),
    q.explanation && h('div', { class: 'muted' }, rich(q.explanation, { context: { checked: true, decimal: set.options.decimal } })),
    sourceNote(q, set),
  );
}

const isSureWrong = (item) => item.confidence === 'sure' && item.status !== 'correct' && item.status !== 'skipped';

// "Sure: 8 (2 wrong) · Unsure: 3 · Guess: 1", when the learner rated their answers.
function confidenceTally(items) {
  const rated = items.filter((item) => item.confidence);
  if (!rated.length) return null;
  const n = (level) => rated.filter((item) => item.confidence === level).length;
  return h(
    'span',
    { class: 'muted' },
    t('results.confidence', { sure: n('sure'), sureWrong: rated.filter(isSureWrong).length, unsure: n('unsure'), guess: n('guess') }),
  );
}

export function resultsView(setId, attemptId) {
  const set = getSet(setId);
  const attempts = attemptsOf(setId);
  const attempt = attempts.find(({ id }) => id === Number(attemptId));
  if (!set || !attempt) {
    location.hash = '#/';
    return null;
  }

  const count = (status) => attempt.items.filter((item) => item.status === status).length;
  const hasMistakes = mistakes(set, attempts, attempt.cfg.parts, attempt.cfg.style).length > 0;
  const known = attempt.items.filter((item) => set.byId.has(item.id));
  const retryMistakes = () => {
    const cfg = { ...attempt.cfg, pool: 'wrong', count: 0 };
    startQuiz(createSession(set, cfg, attempts));
  };

  return h(
    'div',
    { class: 'stack' },
    h('a', { class: 'muted', href: `#/set/${encodeURIComponent(setId)}` }, `← ${set.title}`),
    h('h1', null, t('results.title')),
    h('p', { class: 'muted' }, formatDate(attempt.date)),
    h(
      'section',
      { class: 'card score' },
      h('strong', { class: 'score-value' }, `${percent(attempt.score, attempt.max)}%`),
      h('span', null, t('results.points', { score: attempt.score, max: attempt.max })),
      h(
        'span',
        { class: 'muted' },
        ['correct', 'partial', 'wrong', 'skipped']
          .filter(count)
          .map((status) => `${t(`status.${status}`)}: ${count(status)}`)
          .join(' · '),
      ),
      confidenceTally(attempt.items),
      hasMistakes && h('button', { class: 'button primary', type: 'button', onClick: retryMistakes }, t('results.retry')),
    ),
    h('section', { class: 'card stack' }, h('h2', null, t('export.title')), exportPanel(set, attempt)),
    h('h2', null, t('results.review')),
    h(
      'ol',
      { class: 'review-list' },
      known.map((item) => reviewItem(set.byId.get(item.id), item, set)),
    ),
  );
}
