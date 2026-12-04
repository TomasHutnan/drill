import { cls, h } from '../dom.js';
import { isMistake, questionStats } from '../grading.js';
import { t } from '../i18n.js';
import { cleanProgress } from '../modelling.js';
import { allCourses, allSets, getSet, importSet, loadFailed, tasksOf } from '../sets.js';
import { dayOf, daysBetween, reviewState, scheduleSummary } from '../review.js';
import { examKey } from '../session.js';
import { attemptsOf, examOf, load } from '../store.js';

const EXAMPLE = `title: My question set

# Optional default settings, before the first question:
time: 60
mode: answer
points: 1
penalty: 0.5
floor: yes
feedback: immediate
shuffleQuestions: yes
shuffleAnswers: no
count: 20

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
- Elephant`;

function continueBanner() {
  const session = load('session');
  const set = session && getSet(session.setId);
  if (!set) return null;
  return h(
    'a',
    { class: 'banner', href: '#/quiz' },
    h('strong', null, t('home.continue', { title: set.title })),
    h('span', null, t('quiz.progress', { n: session.pos + 1, total: session.items.length })),
  );
}

// "Due today: 18 · Days to the exam: 14", once the set has been practised or has an exam date.
function dueLine(set, attempts) {
  const exam = examOf(examKey(set));
  const today = dayOf(Date.now());
  const { due } = scheduleSummary(set.questions, reviewState(attempts, exam), today);
  const left = exam && daysBetween(today, exam);
  const parts = [attempts.length > 0 && t('set.due', { n: due }), left > 0 && t('sched.daysLeft', { n: left })].filter(Boolean);
  return parts.length ? h('small', { class: cls('due-line', due > 0 && 'has-due') }, parts.join(' · ')) : null;
}

function setCard(set) {
  const attempts = attemptsOf(set.id);
  const stats = questionStats(attempts);
  const total = set.questions.length;
  const mastered = set.questions.filter((q) => stats.has(q.id) && !isMistake(stats.get(q.id))).length;
  return h(
    'a',
    { class: 'card set-card', href: `#/set/${encodeURIComponent(set.id)}` },
    h('h2', null, set.title),
    h(
      'p',
      { class: 'muted' },
      t('set.questions', { n: total }),
      ' · ',
      t('set.attempts', { n: attempts.length }),
      set.imported && h('span', { class: 'badge' }, t('set.imported')),
    ),
    h('progress', { max: total, value: mastered, ariaLabel: t('set.mastered', { n: mastered, total }) }),
    h('small', { class: 'muted' }, t('set.mastered', { n: mastered, total })),
    dueLine(set, attempts),
  );
}

function importPanel() {
  const errors = h('ul', { class: 'errors' });
  const input = h('input', {
    type: 'file',
    accept: '.txt,text/plain',
    hidden: true,
    onChange: async () => {
      const [file] = input.files;
      input.value = '';
      try {
        const result = await importSet(file);
        errors.replaceChildren(
          ...result.errors.map(({ line, code }) => h('li', null, t('err.line', { line, message: t(code) }))),
        );
        if (!result.errors.length) location.hash = `#/set/${encodeURIComponent(result.id)}`;
      } catch (error) {
        console.error(error);
        errors.replaceChildren(h('li', null, t('err.storage')));
      }
    },
  });
  return h(
    'section',
    { class: 'card stack' },
    h('h2', null, t('home.importTitle')),
    h('p', { class: 'muted' }, t('home.importHint')),
    input,
    h('button', { class: 'button primary', type: 'button', onClick: () => input.click() }, t('home.import')),
    errors,
    h('details', null, h('summary', null, t('home.format')), h('pre', null, EXAMPLE)),
  );
}

export const courseNotice = (course) => h('p', { class: 'notice' }, t('course.notice', { semester: course.semester }));

// A course is one catalogue card: a header strip, the title and notice, then one row per set.
function courseSection(course, sets) {
  return h(
    'section',
    { class: 'card course' },
    h('header', { class: 'card-head' }, h('span', null, course.id.toUpperCase()), h('span', { class: 'muted' }, course.semester)),
    h('div', { class: 'course-body' }, h('h2', null, course.title), courseNotice(course)),
    h('div', { class: 'course-sets' }, sets.map(setCard), modellingCard(course)),
  );
}

function modellingCard(course) {
  const tasks = tasksOf(course.id);
  if (!tasks.length) return null;
  const progress = cleanProgress(load('modelling', {}));
  const done = tasks.filter((task) => progress[task.id]?.history.length).length;
  return h(
    'a',
    { class: 'card set-card', href: `#/modelling/${encodeURIComponent(course.id)}` },
    h('h2', null, t('model.card')),
    h('p', { class: 'muted' }, t('model.cardInfo', { n: tasks.length, done })),
  );
}

export function homeView() {
  const sets = allSets();
  const courses = allCourses()
    .map((course) => [course, sets.filter((set) => set.course?.id === course.id)])
    .filter(([course, list]) => list.length || tasksOf(course.id).length);
  const other = sets.filter((set) => !set.course);
  return h(
    'div',
    { class: 'stack' },
    continueBanner(),
    h('section', { class: 'card title-card' }, h('h1', null, 'Drill'), h('p', { class: 'lined' }, t('home.tagline'))),
    loadFailed() && h('p', { class: 'errors' }, t('home.loadError')),
    courses.length > 0 && h('p', { class: 'muted' }, t('home.notice')),
    courses.map(([course, list]) => courseSection(course, list)),
    other.length > 0 && courses.length > 0 && h('h2', null, t('home.other')),
    other.length > 0 && h('div', { class: 'grid' }, other.map(setCard)),
    !sets.length && h('p', { class: 'muted' }, t('home.empty')),
    importPanel(),
  );
}
