import { check, field, h, select } from '../dom.js';
import { percent } from '../grading.js';
import { formatDate, t } from '../i18n.js';
import { dayOf, daysBetween, formatDay, isDay, reviewState, scheduleSummary } from '../review.js';
import { DEFAULTS, STYLES, createSession, examKey, hasBothStyles, inParts, mistakes } from '../session.js';
import { deleteImported, getSet } from '../sets.js';
import { attemptsOf, clearAttempts, examOf, load, save, setExam } from '../store.js';
import { exportPanel } from './exportPanel.js';
import { courseNotice } from './home.js';
import { startQuiz } from './quiz.js';

const number = (name, value, props) => h('input', { type: 'number', name, value, min: 0, ...props });

function readOptions(form) {
  const data = new FormData(form);
  const cfg = form.elements.part ? { parts: data.getAll('part') } : {};
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    if (typeof fallback === 'boolean') cfg[key] = data.has(key);
    else if (typeof fallback === 'number') cfg[key] = Math.max(0, Number(data.get(key)) || 0);
    else cfg[key] = data.get(key) ?? fallback;
  }
  return cfg;
}

// Checkboxes for the parts (files) of a multi-file set, grouped by their first tag.
// A group's own checkbox switches all its parts.
function partsPicker(set, chosen) {
  const groups = Map.groupBy(set.parts, (part) => part.tags[0] ?? '');
  return h(
    'fieldset',
    { class: 'parts' },
    h('legend', null, t('setup.parts')),
    [...groups].map(([tag, parts]) => {
      const boxes = parts.map((part) =>
        h('input', { type: 'checkbox', name: 'part', value: part.file, checked: !chosen || chosen.includes(part.file) }),
      );
      const all = h('input', {
        type: 'checkbox',
        onChange: (event) => boxes.forEach((box) => (box.checked = event.target.checked)),
      });
      const sync = () => {
        all.checked = boxes.every((box) => box.checked);
        all.indeterminate = !all.checked && boxes.some((box) => box.checked);
      };
      boxes.forEach((box) => box.addEventListener('change', sync));
      sync();
      return h(
        'div',
        { class: 'part-group' },
        h('label', { class: 'check part-tag' }, all, h('span', null, tag || t('setup.other'))),
        h(
          'div',
          { class: 'checks' },
          parts.map((part, i) => h('label', { class: 'check' }, boxes[i], h('span', null, `${part.title} (${part.count})`))),
        ),
      );
    }),
  );
}

const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));

function savedOptions(set) {
  const saved = load('options', {})[set.id];
  const chosen = set.parts && saved?.parts?.filter((file) => set.parts.some((part) => part.file === file));
  const style = hasBothStyles(set.questions) && STYLES.includes(saved?.style) ? saved.style : 'all';
  return { saved, chosen: chosen?.length ? chosen : null, style };
}

// Exam date, today's spaced-repetition counts and one-click review sessions, for the chosen topics.
function schedule(set, attempts, summary) {
  const key = examKey(set);
  const exam = examOf(key);
  const today = dayOf(Date.now());
  const left = exam && daysBetween(today, exam);
  const start = (pool) => {
    const { saved, chosen, style } = savedOptions(set);
    const cfg = { ...DEFAULTS, ...set.options, ...saved, parts: set.parts ? chosen ?? undefined : undefined, style, pool };
    startQuiz(createSession(set, cfg, attempts, { exam }));
  };
  const date = h('input', {
    type: 'date',
    name: 'exam',
    value: exam ?? '',
    onChange: (event) => {
      const value = event.target.value;
      if (value && !isDay(value)) return;
      setExam(key, value || null);
      refresh();
    },
  });
  return h(
    'section',
    { class: 'card schedule' },
    h('header', { class: 'card-head' }, h('span', null, t('sched.title')), exam && h('span', { class: 'muted' }, `${formatDay(exam)} · ${examText(left)}`)),
    h(
      'div',
      { class: 'card-body stack' },
      h(
        'dl',
        { class: 'counts' },
        [
          ['due', summary.due],
          ['new', summary.new],
          ['learning', summary.learning],
          ['known', summary.known],
        ].map(([name, n]) => h('div', null, h('dt', null, t(`sched.${name}`)), h('dd', null, String(n)))),
      ),
      summary.sureWrong > 0 && h('p', { class: 'sure-wrong' }, t('sched.sureWrong', { n: summary.sureWrong })),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'button primary', type: 'button', disabled: !summary.due, onClick: () => start('due') }, t('sched.review', { n: summary.due })),
        h('button', { class: 'button', type: 'button', disabled: !summary.new, onClick: () => start('new') }, t('sched.learnNew', { n: summary.new })),
      ),
      h('div', { class: 'fields' }, field(t('sched.exam'), date)),
      h('p', { class: 'muted' }, t(exam ? 'sched.hint' : 'sched.hintNoExam')),
    ),
  );
}

const examText = (left) => (left > 0 ? t('sched.daysLeft', { n: left }) : left === 0 ? t('sched.examToday') : t('sched.examPassed'));

// The page layout has one time limit for the whole test and always shows answers at the end,
// so it hides the per-question time and the feedback choice (disabled fields are not submitted).
function syncLayout(form) {
  const all = form.elements.layout.value === 'all';
  for (const [name, hide] of [['time', all], ['feedback', all], ['testTime', !all]]) {
    form.elements[name].disabled = hide;
    form.elements[name].closest('.field').hidden = hide;
  }
  form.querySelector('.layout-hint').hidden = !all;
}

// summary: for the saved topics (picks the default pool); whole: for the whole set (enables pools,
// since the topics can still change in the form).
function optionsForm(set, attempts, summary, whole) {
  const { saved, chosen, style } = savedOptions(set);
  const cfg = { ...DEFAULTS, ...set.options, ...saved, style, pool: summary.due ? 'due' : 'all' };
  const hasMistakes = mistakes(set, attempts).length > 0;
  const form = h(
    'form',
    {
      class: 'card stack',
      onChange: (event) => {
        event.currentTarget.querySelector('[name=pool]').setCustomValidity('');
        syncLayout(event.currentTarget);
      },
      onSubmit: (event) => {
        event.preventDefault();
        const options = readOptions(event.target);
        const session = createSession(set, options, attempts, { exam: examOf(examKey(set)) });
        if (!session.items.length) {
          // No questions in the chosen topics (or no mistakes among them).
          event.target.querySelector('[name=pool]').setCustomValidity(t('setup.noParts'));
          event.target.reportValidity();
          return;
        }
        save('options', { ...load('options', {}), [set.id]: options });
        startQuiz(session);
      },
    },
    h('h2', null, t('setup.title')),
    set.parts && partsPicker(set, chosen),
    h(
      'div',
      { class: 'fields' },
      hasBothStyles(set.questions) &&
        field(
          t('setup.style'),
          select('style', cfg.style, STYLES.map((value) => [value, t(`setup.style.${value}`)])),
        ),
      field(
        t('setup.pool'),
        select('pool', cfg.pool, [
          ['all', t('setup.poolAll')],
          ['due', t('setup.poolDue'), !whole.due],
          ['new', t('setup.poolNew'), !whole.new],
          ['wrong', t('setup.poolWrong'), !hasMistakes],
        ]),
      ),
      field(t('setup.count'), number('count', Math.min(cfg.count, set.questions.length) || '', { max: set.questions.length, placeholder: t('setup.countAll') })),
      field(
        t('setup.layout'),
        select('layout', cfg.layout, [
          ['one', t('setup.layoutOne')],
          ['all', t('setup.layoutAll')],
        ]),
      ),
      field(t('setup.time'), number('time', cfg.time || '', { placeholder: t('setup.timeOff') })),
      field(t('setup.testTime'), number('testTime', cfg.testTime || '', { placeholder: t('setup.timeOff') })),
      field(
        t('setup.feedback'),
        select('feedback', cfg.feedback, [
          ['end', t('setup.feedbackEnd')],
          ['immediate', t('setup.feedbackNow')],
        ]),
      ),
    ),
    h('p', { class: 'muted layout-hint' }, t('setup.layoutHint')),
    h(
      'div',
      { class: 'checks' },
      check('shuffleQuestions', t('setup.shuffleQuestions'), cfg.shuffleQuestions),
      check('shuffleAnswers', t('setup.shuffleAnswers'), cfg.shuffleAnswers),
      check('confidence', t('setup.confidence'), cfg.confidence),
    ),
    h('h3', null, t('setup.grading')),
    h(
      'div',
      { class: 'fields' },
      field(
        t('setup.mode'),
        select('mode', cfg.mode, [
          ['question', t('setup.modeQuestion')],
          ['answer', t('setup.modeAnswer')],
        ]),
      ),
      field(t('setup.points'), number('points', cfg.points, { step: 0.25, required: true })),
      field(t('setup.penalty'), number('penalty', cfg.penalty, { step: 0.25, required: true })),
    ),
    h('div', { class: 'checks' }, check('floor', t('setup.floor'), cfg.floor)),
    h('p', { class: 'muted' }, t('setup.modeHint')),
    h('button', { class: 'button primary', type: 'submit' }, t('setup.start')),
  );
  syncLayout(form);
  return form;
}

function history(set, attempts) {
  if (!attempts.length) return null;
  const rows = attempts.toReversed().map((attempt) =>
    h(
      'tr',
      null,
      h('td', null, h('a', { href: `#/result/${encodeURIComponent(set.id)}/${attempt.id}` }, formatDate(attempt.date))),
      h('td', null, `${attempt.score} / ${attempt.max}`),
      h('td', null, `${percent(attempt.score, attempt.max)}%`),
    ),
  );
  return h(
    'section',
    { class: 'card stack' },
    h('h2', null, t('set.history')),
    h('div', { class: 'scroll' }, h('table', null, h('tbody', null, rows))),
    h('h3', null, t('export.title')),
    exportPanel(set, null),
    h(
      'button',
      {
        class: 'button danger',
        type: 'button',
        onClick: () => {
          if (!confirm(t('set.clearConfirm'))) return;
          clearAttempts(set.id);
          refresh();
        },
      },
      t('set.clear'),
    ),
  );
}

const hasExamTypes = (set) => set.questions.some((q) => q.type === 'exact' || q.type === 'sum');

export function setView(id) {
  const set = getSet(id);
  if (!set) {
    location.hash = '#/';
    return null;
  }
  const attempts = attemptsOf(id);
  const { chosen, style } = savedOptions(set);
  const state = reviewState(attempts, examOf(examKey(set)));
  const today = dayOf(Date.now());
  const summary = scheduleSummary(inParts(set, chosen ?? undefined, style), state, today);
  const whole = chosen || style !== 'all' ? scheduleSummary(set.questions, state, today) : summary;
  return h(
    'div',
    { class: 'stack' },
    h('a', { class: 'muted', href: '#/' }, `← ${t('nav.back')}`),
    h('h1', null, set.title),
    set.course && courseNotice(set.course),
    h('p', { class: 'muted' }, t('set.questions', { n: set.questions.length })),
    hasExamTypes(set) && h('p', { class: 'muted' }, t('setup.examHint', { floor: t('setup.floor') })),
    schedule(set, attempts, summary),
    optionsForm(set, attempts, summary, whole),
    history(set, attempts),
    set.imported &&
      h(
        'button',
        {
          class: 'button danger',
          type: 'button',
          onClick: () => {
            if (!confirm(t('set.deleteConfirm'))) return;
            deleteImported(id);
            location.hash = '#/';
          },
        },
        t('set.delete'),
      ),
  );
}
