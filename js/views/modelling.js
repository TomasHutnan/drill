import { check, download, h } from '../dom.js';
import { formatDate, t } from '../i18n.js';
import { cleanProgress, plantumlUrl, reviewPrompt, selfCheck, weakSpots } from '../modelling.js';
import { getTask, tasksOf, allCourses } from '../sets.js';
import { sourceText } from '../sources.js';
import { load, save } from '../store.js';
import { courseNotice } from './home.js';

const progressOf = () => cleanProgress(load('modelling', {}));
const saveProgress = (id, patch) => {
  const all = progressOf();
  save('modelling', { ...all, [id]: { ...all[id], ...patch } });
};
const taskHref = (task) => `#/task/${encodeURIComponent(task.id)}`;

// Inline `code` and **bold**; everything goes through text nodes.
function inline(text) {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((part) => {
    if (/^`[^`]+`$/.test(part)) return h('code', null, part.slice(1, -1));
    if (/^\*\*[^*]+\*\*$/.test(part)) return h('strong', null, part.slice(2, -2));
    return part;
  });
}

// The small Markdown subset tasks use: paragraphs, - and 1. lists, ``` blocks.
export function markdown(text) {
  const blocks = [];
  let lines = [];
  let fence = null;
  const flush = () => {
    if (!lines.length) return;
    if (lines.every((line) => /^\s*-\s/.test(line))) {
      blocks.push(h('ul', null, lines.map((line) => h('li', null, inline(line.replace(/^\s*-\s+/, ''))))));
    } else if (lines.every((line) => /^\s*\d+\.\s/.test(line))) {
      blocks.push(h('ol', null, lines.map((line) => h('li', null, inline(line.replace(/^\s*\d+\.\s+/, ''))))));
    } else {
      blocks.push(h('p', null, inline(lines.join(' '))));
    }
    lines = [];
  };
  for (const line of text.split('\n')) {
    if (fence) {
      if (line.startsWith('```')) {
        blocks.push(h('pre', null, fence.join('\n')));
        fence = null;
      } else fence.push(line);
    } else if (line.startsWith('```')) {
      flush();
      fence = [];
    } else if (!line.trim()) flush();
    else lines.push(line);
  }
  flush();
  if (fence) blocks.push(h('pre', null, fence.join('\n')));
  return blocks;
}

async function copy(text, button) {
  const label = button.dataset.label ?? (button.dataset.label = button.textContent);
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = t('model.copied');
  } catch {
    button.textContent = t('model.copyFailed');
  }
  setTimeout(() => (button.textContent = label), 2000);
}

// PlantUML source with Copy and an opt-in rendering from plantuml.com.
function diagram(source) {
  const figure = h('div', { class: 'diagram' });
  const copyButton = h('button', { class: 'button', type: 'button', onClick: (e) => copy(source, e.target) }, t('model.copy'));
  const renderButton = h('button', {
    class: 'button', type: 'button',
    onClick: async () => {
      renderButton.disabled = true;
      try {
        const img = h('img', { src: await plantumlUrl(source), alt: t('model.diagramAlt') });
        img.addEventListener('error', () => (renderButton.disabled = false));
        figure.replaceChildren(img);
      } catch (error) {
        console.error(error);
        renderButton.disabled = false;
      }
    },
  }, t('model.render'));
  return h('div', { class: 'stack' }, h('pre', null, source), h('div', { class: 'row' }, copyButton, renderButton), figure);
}

const scoreText = (check) => `${check.passed.length} / ${check.total}`;

export function modellingView(courseId) {
  const course = allCourses().find((c) => c.id === courseId);
  const tasks = tasksOf(courseId);
  if (!course || !tasks.length) {
    location.hash = '#/';
    return null;
  }
  const progress = progressOf();
  const weak = weakSpots(tasks, progress);
  return h(
    'div', { class: 'stack' },
    h('a', { class: 'muted', href: '#/' }, `← ${t('nav.back')}`),
    h('h1', null, t('model.title', { course: course.title })),
    courseNotice(course),
    h('p', null, t('model.intro')),
    weak.length > 0 && h(
      'section', { class: 'card stack' },
      h('h2', null, t('model.weak')),
      h('ul', null, weak.slice(0, 6).map(([category, misses, checks]) =>
        h('li', null, t('model.weakItem', { category, misses, checks })))),
    ),
    h('div', { class: 'grid' }, tasks.map((task) => {
      const last = progress[task.id]?.history?.at(-1);
      return h(
        'a', { class: 'card set-card', href: taskHref(task) },
        h('h2', null, task.title),
        h('p', { class: 'muted' }, t('model.meta', { diagram: task.diagram, minutes: task.minutes })),
        h('p', { class: 'muted' }, last ? t('model.last', { score: scoreText(last), date: formatDate(last.date) }) : t('model.notTried')),
      );
    })),
  );
}

function checklist(task, saved) {
  const boxes = task.checklist.map((item, i) => {
    const catalogue = task.course.sources;
    return h(
      'li', null,
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: saved?.passed.includes(item.text) }),
        h('span', null, h('span', { class: 'badge' }, item.category), ' ', inline(item.text),
          item.source && h('small', { class: 'muted' }, ` (${sourceText(item.source, catalogue, t)})`))),
    );
  });
  const result = h('p', { class: 'muted' });
  const saveButton = h('button', {
    class: 'button primary', type: 'button',
    onClick: () => {
      const passed = task.checklist.filter((_, i) => boxes[i].querySelector('input').checked).map((item) => item.text);
      const entry = selfCheck(task, passed);
      const history = [...(progressOf()[task.id]?.history ?? []), entry].slice(-50);
      saveProgress(task.id, { history });
      result.textContent = t('model.saved', { score: scoreText(entry) });
    },
  }, t('model.saveCheck'));
  return h('div', { class: 'stack' }, h('p', null, t('model.checkHint')), h('ul', { class: 'checklist' }, boxes), saveButton, result);
}

function exportCard(task, textarea) {
  const includeModel = check('includeModel', t('model.includeModel'), true);
  const prompt = () => reviewPrompt(task, {
    solution: textarea.value,
    includeModel: includeModel.querySelector('input').checked,
    course: task.course.title,
  });
  const name = task.id.split('/').at(-1).replace(/\.txt$/, '');
  return h(
    'section', { class: 'card stack' },
    h('h2', null, t('model.export')),
    h('p', { class: 'muted' }, t('model.exportHint')),
    includeModel,
    h('div', { class: 'row' },
      h('button', { class: 'button primary', type: 'button', onClick: (e) => copy(prompt(), e.target) }, t('model.copyPrompt')),
      h('button', { class: 'button', type: 'button', onClick: () => download(`${name}-review.md`, prompt(), 'text/markdown') }, t('model.download'))),
  );
}

export function taskView(id) {
  const task = getTask(id);
  if (!task) {
    location.hash = '#/';
    return null;
  }
  const saved = progressOf()[id] ?? {};
  const catalogue = task.course.sources;
  const textarea = h('textarea', {
    class: 'solution', rows: 12, spellcheck: false, placeholder: t('model.solutionHint'), value: saved.solution ?? '',
    onInput: (e) => saveProgress(id, { solution: e.target.value }),
  });
  const solution = h('div', { class: 'stack', hidden: true },
    h('h3', null, t('model.solution')), diagram(task.solution), ...markdown(task.notes),
    h('h3', null, t('model.checklist')), checklist(task, saved.history?.at(-1)));
  const reveal = h('button', {
    class: 'button', type: 'button',
    onClick: () => {
      solution.hidden = !solution.hidden;
      reveal.textContent = solution.hidden ? t('model.show') : t('model.hide');
      reveal.setAttribute('aria-expanded', String(!solution.hidden));
    },
    'aria-expanded': 'false',
  }, t('model.show'));
  return h(
    'div', { class: 'stack' },
    h('a', { class: 'muted', href: `#/modelling/${encodeURIComponent(task.course.id)}` }, `← ${t('model.back')}`),
    h('h1', null, task.title),
    courseNotice(task.course),
    h('p', { class: 'muted' }, t('model.meta', { diagram: task.diagram, minutes: task.minutes }),
      task.sources.length > 0 && ` · ${t('source.label')}: ${task.sources.map((s) => sourceText(s, catalogue, t)).join('; ')}`),
    h('section', { class: 'card stack task-text' }, ...markdown(task.task)),
    task.given && h('section', { class: 'card stack' }, h('h2', null, t('model.given')), diagram(task.given)),
    h('section', { class: 'card stack' }, h('h2', null, t('model.yours')), textarea, h('div', { class: 'row' }, reveal), solution),
    exportCard(task, textarea),
    saved.history?.length > 0 && h('section', { class: 'card stack' }, h('h2', null, t('model.history')),
      h('ul', null, saved.history.toReversed().map((c) => h('li', null, `${formatDate(c.date)}: ${scoreText(c)}`)))),
  );
}
