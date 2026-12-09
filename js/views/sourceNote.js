import { h } from '../dom.js';
import { t } from '../i18n.js';
import { bookOnly, sourceText } from '../sources.js';

// "Source: Lecture 4 – Analysis and design, slide 12", shown under a question's explanation.
export function sourceNote(q, set) {
  if (!q.sources?.length) return null;
  const catalogue = set.course?.sources;
  return h(
    'p',
    { class: 'muted source' },
    `${t('source.label')}: ${q.sources.map((source) => sourceText(source, catalogue, t)).join('; ')}`,
    bookOnly(q.sources, catalogue, set.course?.primary) && h('span', { class: 'badge' }, t('source.bookOnly')),
  );
}
