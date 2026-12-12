import { clozeSegments, evaluate } from '../answers.js';
import { cls, h } from '../dom.js';
import { answerText } from '../export.js';
import { choiceType, grade, round } from '../grading.js';
import { t } from '../i18n.js';
import { CONFIDENCE } from '../review.js';
import { finishSession, isAnswered, pageMode } from '../session.js';
import { getSet } from '../sets.js';
import { addAttempt, load, remove, save } from '../store.js';
import { clickLayer, clickResults } from './clickGraph.js';
import { renderGraph } from './graphView.js';
import { math, plainMath } from './math.js';
import { rich } from './rich.js';
import { sourceNote } from './sourceNote.js';

let justStarted = false;

// After answering: a tick or a cross (and "missed" for a correct option left unticked), so the
// verdict never relies on colour alone.
const mark = (right, missed) =>
  h(
    'span',
    { class: cls('mark', right ? 'right' : 'wrong') },
    h('span', { 'aria-hidden': 'true' }, right ? '✓' : '✗'),
    h('span', { class: missed ? 'tag' : 'sr-only' }, t(missed ? 'quiz.missed' : right ? 'quiz.right' : 'quiz.wrong')),
  );

export function startQuiz(session) {
  justStarted = true;
  save('session', session);
  location.hash = '#/quiz';
}

// With a note under every option, the highlighted options already show the correct answer.
// [cloze] marks every blank with its correct option, and [recall] shows the model answer.
const allNoted = (q) =>
  q.type === 'cloze' || q.type === 'recall' || (!['order', 'number'].includes(q.type) && (q.type === 'click' || q.options.every((_, i) => q.notes?.[i])));

const clock = (seconds) => {
  const whole = Math.ceil(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export function quizView() {
  const s = load('session');
  const set = s && getSet(s.setId);
  if (set) s.items = s.items.filter((item) => set.byId.has(item.id));
  if (set) s.pos = Math.min(s.pos, s.items.length - 1);
  if (!set || !s.items.length) {
    remove('session');
    location.hash = '#/';
    return null;
  }

  // A running timer does not survive leaving the page, so coming back starts paused.
  s.paused = s.left != null && !justStarted;
  justStarted = false;

  const root = h('section', { class: 'quiz stack' });
  // page: the whole test on one page (answers shown at the end, one time limit for the test).
  // Event listeners on each card set s.pos first, so everything below can work on current().
  const page = pageMode(s.cfg);
  const immediate = !page && s.cfg.feedback === 'immediate';
  const canGoBack = !s.cfg.time && !immediate;
  const urgentAt = page ? 60 : 5;
  const persist = () => {
    save('session', s);
    if (page) refreshStatus();
  };
  const current = () => s.items[s.pos];
  // Where to look for an element of the current question (on the page layout: its card only).
  const scope = () => (page && root.querySelector(`.question[data-pos="${s.pos}"]`)) || root;
  const question = () => set.byId.get(current().id);
  const isLast = () => s.pos === s.items.length - 1;

  function finish() {
    const attempt = finishSession(s, set);
    addAttempt(attempt);
    remove('session');
    location.hash = `#/result/${encodeURIComponent(set.id)}/${attempt.id}`;
  }

  function go(pos) {
    s.pos = pos;
    s.left = s.cfg.time || null;
    persist();
    draw();
    scrollTo(0, 0);
  }

  function reveal() {
    current().checked = true;
    s.left = null;
    persist();
    draw();
  }

  const advance = () => (isLast() ? finish() : go(s.pos + 1));

  // [recall]: the model answer is shown first, then the learner ticks the key points they had.
  function showModel() {
    const item = current();
    item.answer = [];
    persist();
    draw();
  }

  const needsModel = () => question().type === 'recall' && !current().checked && !Array.isArray(current().answer);

  function primaryAction() {
    if (page) return;
    if (needsModel()) showModel();
    else if (immediate && !current().checked) reveal();
    else advance();
  }

  function setPaused(paused) {
    s.paused = paused;
    persist();
    draw();
  }

  function pick(option, selected) {
    const item = current();
    if (choiceType(question()) !== 'single') {
      const answer = (item.answer ?? []).filter((other) => other !== option);
      item.answer = selected ? [...answer, option] : answer;
    } else {
      item.answer = [option];
    }
    persist();
  }

  // [click]: the graph is redrawn to show the choice, and focus returns to the clicked target.
  function pickTarget(option, selected, target) {
    pick(option, selected);
    draw();
    scope().querySelector(`.click-target[data-target="${CSS.escape(target)}"]`)?.focus();
  }

  function clickPanel() {
    const item = current();
    const q = question();
    const context = { checked: true, decimal: set.options.decimal };
    if (!item.checked) return h('p', { class: 'click-hint' }, t(q.correct.length > 1 ? 'click.hintMany' : 'click.hintOne', { n: q.correct.length }));
    return clickResults(q, item, mark, (option) => q.notes?.[option] && h('div', { class: 'option-note' }, rich(q.notes[option], { context })), choiceType(q) === 'multi');
  }

  function setOrder(order) {
    current().answer = order;
    persist();
    draw();
  }

  function move(index, delta) {
    const item = current();
    const order = [...(item.answer ?? item.opts)];
    const key = `${order[index]}:${delta}`;
    [order[index], order[index + delta]] = [order[index + delta], order[index]];
    setOrder(order);
    scope().querySelector(`[data-move="${key}"]`)?.focus();
  }

  function drag(event) {
    const item = current();
    if (item.checked || event.button || event.target.closest('button')) return;
    const row = event.currentTarget;
    const list = row.parentElement;
    const middle = (el) => {
      const { top, height } = el.getBoundingClientRect();
      return top + height / 2;
    };

    // The siblings move around the row: moving the row itself would release the pointer capture.
    function onMove({ clientY }) {
      let other;
      while ((other = row.previousElementSibling) && clientY < middle(other)) list.insertBefore(other, row.nextElementSibling);
      while ((other = row.nextElementSibling) && clientY > middle(other)) list.insertBefore(other, row);
    }

    function onUp() {
      const order = [...list.children].map((el) => Number(el.dataset.option));
      if (order.join() === (item.answer ?? item.opts).join()) draw();
      else setOrder(order);
    }

    row.setPointerCapture(event.pointerId);
    row.classList.add('dragging');
    row.addEventListener('pointermove', onMove);
    row.addEventListener('pointerup', onUp, { once: true });
    row.addEventListener('pointercancel', draw, { once: true });
  }

  function choiceList() {
    const item = current();
    const q = question();
    const context = { checked: true, decimal: set.options.decimal };
    const graphs = !!q.optionGraphs;
    return h(
      'div',
      { class: cls('options', graphs && 'graph-options') },
      item.opts.map((option) => {
        const chosen = !!item.answer?.includes(option);
        const right = q.correct.includes(option);
        const missed = item.checked && right && !chosen && q.type !== 'single';
        const state = cls('option', item.checked && right && 'correct', missed && 'missed', item.checked && chosen && !right && 'wrong');
        const input = h('input', {
          type: q.type === 'single' ? 'radio' : 'checkbox',
          name: `answer-${s.pos}`,
          checked: chosen,
          disabled: item.checked,
          onChange: (event) => pick(option, event.target.checked),
        });
        const note = item.checked && q.notes?.[option] && h('div', { class: 'option-note' }, rich(q.notes[option], { context }));
        const verdict = item.checked && (right || chosen) && mark(right, missed);
        const graph = q.optionGraphs?.[option];
        if (graphs) {
          // The graph is outside the label (a figure is not phrasing content); clicking it picks the option.
          const figure = graph != null && renderGraph(graph.split('\n'), { checked: item.checked, decimal: set.options.decimal });
          figure?.querySelector('svg')?.addEventListener('click', () => !item.checked && input.click());
          return h(
            'div',
            { class: cls(state, 'graph-option') },
            h('label', { class: 'graph-option-head' }, input, h('span', { class: 'option-label' }, math(q.options[option])), verdict),
            figure,
            note,
          );
        }
        return h(
          'label',
          { class: state },
          input,
          h('span', { class: 'option-text' }, h('span', { class: 'option-label' }, math(q.options[option])), note),
          verdict,
        );
      }),
    );
  }

  function orderList() {
    const item = current();
    const q = question();
    const order = item.answer ?? item.opts;
    const moveButton = (option, index, delta, label, name) =>
      h(
        'button',
        {
          class: 'icon',
          type: 'button',
          disabled: !order[index + delta] && order[index + delta] !== 0,
          ariaLabel: t(name),
          title: t(name),
          'data-move': `${option}:${delta}`,
          onClick: () => move(index, delta),
        },
        label,
      );
    return h(
      'ol',
      { class: 'options' },
      order.map((option, index) =>
        h(
          'li',
          {
            class: cls('option', 'order-item', item.checked && (option === q.correct[index] ? 'correct' : 'wrong')),
            'data-option': option,
            onPointerDown: drag,
          },
          !item.checked && h('span', { class: 'handle', 'aria-hidden': 'true' }, '⠿'),
          h('span', { class: 'option-text' }, math(q.options[option])),
          item.checked && mark(option === q.correct[index], false),
          !item.checked &&
            h(
              'span',
              { class: 'moves' },
              moveButton(option, index, -1, '↑', 'quiz.moveUp'),
              moveButton(option, index, 1, '↓', 'quiz.moveDown'),
            ),
        ),
      ),
    );
  }

  function setBlank(blank, choice) {
    const item = current();
    const answer = item.answer ?? question().blanks.map(() => null);
    answer[blank] = choice;
    item.answer = answer;
    persist();
  }

  // [cloze]: the text with a dropdown for every blank; after checking, each blank gets ✓ or ✗
  // and a wrong one shows the correct option.
  function clozeText() {
    const item = current();
    const q = question();
    const paragraph = (segments) =>
      h(
        'p',
        { class: 'text cloze' },
        segments.map((segment) => {
          if (typeof segment === 'string') return math(segment);
          const blank = q.blanks[segment];
          const chosen = item.answer?.[segment] ?? null;
          const right = chosen === blank.correct;
          const select = h(
            'select',
            {
              class: cls('blank', item.checked && (right ? 'correct' : 'wrong')),
              disabled: item.checked,
              ariaLabel: t('cloze.blank', { n: segment + 1 }),
              onChange: (event) => setBlank(segment, event.target.value === '' ? null : Number(event.target.value)),
            },
            h('option', { value: '', selected: chosen === null }, '…'),
            blank.options.map((option, i) => h('option', { value: String(i), selected: chosen === i }, plainMath(option))),
          );
          if (!item.checked) return select;
          return h(
            'span',
            { class: 'blank-result' },
            select,
            mark(right, false),
            !right && h('span', { class: 'tag' }, '→ ', math(blank.options[blank.correct])),
          );
        }),
      );
    // Every line is a paragraph; a blank never spans lines.
    const paragraphs = [];
    let current_ = [];
    for (const segment of clozeSegments(q.text)) {
      if (typeof segment !== 'string') {
        current_.push(segment);
        continue;
      }
      segment.split(/\n/).forEach((part, i) => {
        if (i) {
          paragraphs.push(current_);
          current_ = [];
        }
        if (part) current_.push(part);
      });
    }
    paragraphs.push(current_);
    return h('div', { class: 'question-text' }, paragraphs.filter((p) => p.length).map(paragraph));
  }

  // [number]: a text field; expressions like 3/8 or log(3)/4 are evaluated and the value shown.
  function numberField() {
    const item = current();
    const q = question();
    const typed = item.answer?.[0] ?? '';
    const preview = h('span', { class: 'number-preview', 'aria-live': 'polite' });
    const showPreview = (text) => {
      const value = evaluate(text);
      const shown = text.trim() && Number.isFinite(value) && String(value) !== text.trim().replace(',', '.') ? `= ${+value.toPrecision(10)}` : '';
      preview.textContent = shown;
    };
    showPreview(typed);
    const right = item.checked && grade(q, item.answer, s.cfg).status === 'correct';
    return h(
      'div',
      { class: 'number-answer' },
      h(
        'label',
        { class: cls('option', item.checked && (right ? 'correct' : 'wrong')) },
        h('span', { class: 'option-label' }, t('number.label')),
        h('input', {
          type: 'text',
          inputMode: 'text',
          autocomplete: 'off',
          spellcheck: false,
          value: typed,
          disabled: item.checked,
          onInput: (event) => {
            item.answer = [event.target.value];
            persist();
            showPreview(event.target.value);
          },
          onKeyDown: (event) => event.key === 'Enter' && !page && primaryAction(),
        }),
        preview,
        item.checked && typed.trim() && mark(right, false),
      ),
      !item.checked && h('p', { class: 'click-hint' }, t('number.hint')),
    );
  }

  function tickPoint(point, ticked) {
    const item = current();
    const answer = (item.answer ?? []).filter((other) => other !== point);
    item.answer = ticked ? [...answer, point].sort((a, b) => a - b) : answer;
    persist();
  }

  // [recall]: explain first (on paper, or in the notes field), then reveal the model answer and
  // tick the key points the explanation covered.
  function recallPanel() {
    const item = current();
    const q = question();
    const context = { checked: true, decimal: set.options.decimal };
    const notes = h('textarea', {
      class: 'recall-notes',
      rows: 4,
      placeholder: t('recall.notes'),
      value: item.draft ?? '',
      disabled: Array.isArray(item.answer) || item.checked,
      onInput: (event) => {
        item.draft = event.target.value;
        persist();
      },
    });
    // Shown once the model answer was asked for, or when time ran out before that.
    if (!Array.isArray(item.answer) && !item.checked) {
      return h(
        'div',
        { class: 'recall stack' },
        h('p', { class: 'click-hint' }, t(page ? 'recall.hintPage' : 'recall.hint')),
        notes,
      );
    }
    return h(
      'div',
      { class: 'recall stack' },
      item.draft && notes,
      h('div', { class: 'model-answer' }, h('h3', null, t('recall.model')), rich(q.explanation, { context })),
      h(
        'fieldset',
        { class: 'options key-points' },
        h('legend', null, t('recall.points')),
        q.options.map((point, i) => {
          const ticked = (item.answer ?? []).includes(i);
          return h(
            'label',
            { class: cls('option', item.checked && (ticked ? 'correct' : 'correct missed')) },
            h('input', { type: 'checkbox', checked: ticked, disabled: item.checked, onChange: (event) => tickPoint(i, event.target.checked) }),
            h('span', { class: 'option-text' }, h('span', { class: 'option-label' }, math(point)), item.checked && q.notes?.[i] && h('div', { class: 'option-note' }, rich(q.notes[i], { context }))),
            item.checked && mark(ticked, !ticked),
          );
        }),
      ),
    );
  }

  // Asked before checking: how sure the learner is. Spaced repetition uses it, and a confident
  // mistake is flagged as a misconception.
  function confidencePicker() {
    const item = current();
    return h(
      'fieldset',
      { class: 'confidence' },
      h('legend', null, t('conf.legend')),
      CONFIDENCE.map((level) =>
        h(
          'label',
          null,
          h('input', {
            type: 'radio',
            name: `confidence-${s.pos}`,
            value: level,
            checked: item.confidence === level,
            onChange: () => {
              item.confidence = level;
              persist();
            },
          }),
          h('span', null, t(`conf.${level}`)),
        ),
      ),
    );
  }

  function feedback() {
    const item = current();
    const q = question();
    const { status, earned, max } = grade(q, item.answer, s.cfg);
    const sureWrong = item.confidence === 'sure' && status !== 'correct' && status !== 'skipped';
    return h(
      'div',
      { class: cls('feedback', status) },
      h('strong', null, `${t(`status.${status}`)} (${round(earned)} / ${round(max)})`),
      sureWrong && h('p', { class: 'sure-wrong' }, t('conf.sureWrong')),
      status !== 'correct' && !allNoted(q) && h('p', null, `${t('col.correct')}: `, math(answerText(q, q.correct))),
      q.type !== 'recall' && rich(q.explanation, { context: { checked: true, decimal: set.options.decimal } }),
      sourceNote(q, set),
    );
  }

  function toggleFlag() {
    const item = current();
    item.flagged = !item.flagged;
    persist();
    draw();
  }

  function questionCard() {
    const item = current();
    const q = question();
    const grading = s.phase === 'grade';
    const card = h(
      'article',
      { class: 'card question' },
      h(
        'header',
        { class: 'card-head' },
        h('span', null, page ? `${t('quiz.questionN', { n: s.pos + 1 })} · ${t(`type.${q.type}`)}` : t(`type.${q.type}`)),
        page &&
          !grading &&
          h(
            'button',
            { class: cls('flag', item.flagged && 'on'), type: 'button', ariaPressed: String(!!item.flagged), onClick: toggleFlag },
            item.flagged ? `⚑ ${t('quiz.flagged')}` : `⚐ ${t('quiz.flag')}`,
          ),
      ),
      h(
        'div',
        { class: 'card-body stack' },
        q.type === 'cloze'
          ? clozeText()
          : h(
              'div',
              { class: 'question-text' },
              rich(q.text, {
                context: {
                  checked: item.checked,
                  decimal: set.options.decimal,
                  extra: q.type === 'click' ? clickLayer(q, item, pickTarget, choiceType(q) === 'multi') : undefined,
                },
              }),
            ),
        q.type === 'order'
          ? orderList()
          : q.type === 'click'
            ? clickPanel()
            : q.type === 'number'
              ? numberField()
              : q.type === 'recall'
                ? recallPanel()
                : q.type === 'cloze'
                  ? null
                  : choiceList(),
        s.cfg.confidence && !item.checked && !grading && confidencePicker(),
        item.checked && feedback(),
      ),
    );
    if (page) {
      const pos = s.pos;
      card.dataset.pos = pos;
      card.tabIndex = -1;
      for (const type of ['pointerdown', 'focusin', 'click', 'change', 'input', 'keydown']) {
        card.addEventListener(type, () => (s.pos = pos), true);
      }
    }
    return card;
  }

  const pausedCard = () =>
    h(
      'article',
      { class: 'card paused' },
      h('h2', null, t('quiz.paused')),
      h('button', { class: 'button primary', type: 'button', onClick: () => setPaused(false) }, t('quiz.resume')),
    );

  const answeredCount = () => s.items.filter((item) => isAnswered(set.byId.get(item.id), item)).length;

  function header() {
    const showTimer = s.left != null;
    const progress = page
      ? s.phase === 'grade'
        ? t('quiz.gradeTitle')
        : t('quiz.answeredOf', { n: answeredCount(), total: s.items.length })
      : t('quiz.progress', { n: s.pos + 1, total: s.items.length });
    return h(
      'header',
      { class: 'quiz-header' },
      h('span', null, progress),
      showTimer && h('span', { class: cls('timer', s.left <= urgentAt && 'urgent'), role: 'timer' }, clock(s.left)),
      showTimer &&
        !s.paused &&
        h('button', { class: 'button', type: 'button', onClick: () => setPaused(true) }, t('quiz.pause')),
      h('progress', { max: s.items.length, value: page ? answeredCount() : s.pos + 1 }),
    );
  }

  // Page layout: a numbered button per question (filled when answered, ⚑ when flagged) that
  // jumps to it.
  function strip() {
    return h(
      'nav',
      { class: 'question-strip', ariaLabel: t('quiz.jump') },
      s.items.map((item, i) => {
        const done = isAnswered(set.byId.get(item.id), item);
        const state = [t(done ? 'quiz.answered' : 'quiz.unanswered'), item.flagged && t('quiz.flagged')].filter(Boolean).join(', ');
        return h(
          'button',
          {
            class: cls('strip-item', done && 'answered', item.flagged && 'flagged'),
            type: 'button',
            title: state,
            ariaLabel: `${i + 1}: ${state}`,
            onClick: () => {
              const card = root.querySelector(`.question[data-pos="${i}"]`);
              if (!card) return;
              // Both sticky bars (the site's and the test's) cover the top of the window.
              const covered = (document.querySelector('.navbar')?.offsetHeight ?? 0) + (root.querySelector('.page-top')?.offsetHeight ?? 0);
              scrollTo({ top: card.getBoundingClientRect().top + scrollY - covered - 8 });
              card.focus({ preventScroll: true });
            },
          },
          String(i + 1),
          item.flagged && h('span', { 'aria-hidden': 'true' }, '⚑'),
        );
      }),
    );
  }

  const top = () => h('div', { class: 'page-top' }, header(), s.phase !== 'grade' && !s.paused && strip());

  function refreshStatus() {
    root.querySelector('.page-top')?.replaceWith(top());
  }

  // Page layout: submitting stops the clock; [recall] questions then show their model answers
  // so the learner can tick the key points before the results.
  function submit(ask) {
    if (ask) {
      const open = s.items.length - answeredCount();
      if (!confirm(open ? t('quiz.submitOpen', { n: open }) : t('quiz.submitConfirm'))) return;
    }
    s.left = null;
    s.paused = false;
    const recall = s.items.filter((item) => set.byId.get(item.id).type === 'recall');
    if (!recall.length) {
      finish();
      return;
    }
    for (const item of recall) if (!Array.isArray(item.answer)) item.answer = [];
    s.phase = 'grade';
    persist();
    drawAll();
    scrollTo(0, 0);
  }

  function pageFooter() {
    const grading = s.phase === 'grade';
    return h(
      'footer',
      { class: 'quiz-footer' },
      h('span', { class: 'spacer' }),
      !s.paused &&
        h(
          'button',
          { class: 'button primary', type: 'button', onClick: () => (grading ? finish() : submit(true)) },
          t(grading ? 'quiz.finish' : 'quiz.submit'),
        ),
    );
  }

  function footer() {
    if (page) return pageFooter();
    const label = needsModel() ? 'recall.show' : immediate && !current().checked ? 'quiz.check' : isLast() ? 'quiz.finish' : 'quiz.next';
    return h(
      'footer',
      { class: 'quiz-footer' },
      h(
        'button',
        {
          class: 'button danger',
          type: 'button',
          onClick: () => confirm(t('quiz.endConfirm')) && finish(),
        },
        t('quiz.end'),
      ),
      h('span', { class: 'spacer' }),
      canGoBack &&
        s.pos > 0 &&
        h('button', { class: 'button', type: 'button', onClick: () => go(s.pos - 1) }, t('quiz.previous')),
      !s.paused && h('button', { class: 'button primary', type: 'button', onClick: primaryAction }, t(label)),
    );
  }

  // Page layout: a change redraws only the card it happened in, so the scroll position stays.
  function draw() {
    if (page && !s.paused) {
      const old = root.querySelector(`.question[data-pos="${s.pos}"]`);
      if (old) {
        old.replaceWith(questionCard());
        refreshStatus();
        return;
      }
    }
    drawAll();
  }

  function drawAll() {
    if (!page) {
      root.replaceChildren(header(), s.paused ? pausedCard() : questionCard(), footer());
      return;
    }
    const grading = s.phase === 'grade';
    const active = s.pos;
    // The test's bar sticks right below the site's bar, whatever height that has.
    document.documentElement.style.setProperty('--nav-h', `${document.querySelector('.navbar')?.offsetHeight ?? 0}px`);
    const shown = s.items.map((item, i) => i).filter((i) => !grading || set.byId.get(s.items[i].id).type === 'recall');
    const cards = s.paused
      ? [pausedCard()]
      : shown.map((i) => {
          s.pos = i;
          return questionCard();
        });
    s.pos = active;
    root.replaceChildren(...[top(), grading && h('p', { class: 'muted' }, t('quiz.gradeHint')), ...cards, pageFooter()].filter(Boolean));
  }

  function timeUp() {
    if (page) submit(false);
    else if (immediate) reveal();
    else advance();
  }

  let last = Date.now();
  const interval = setInterval(() => {
    if (!root.isConnected) {
      clearInterval(interval);
      return;
    }
    const now = Date.now();
    const elapsed = (now - last) / 1000;
    last = now;
    if (s.left == null || s.paused) return;
    s.left = Math.max(0, s.left - elapsed);
    if (s.left === 0) {
      timeUp();
      return;
    }
    save('session', s);
    const timer = root.querySelector('.timer');
    timer.textContent = clock(s.left);
    timer.classList.toggle('urgent', s.left <= urgentAt);
  }, 1000);

  drawAll();
  return root;
}
