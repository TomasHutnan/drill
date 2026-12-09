// [click] questions: the graph's `region` and `target` elements become answers.
// Before checking, targets carry neutral names ("Area 1", "Point 2"): their option texts would
// give the answer away. After checking, the chosen ones get ✓ or ✗ and a missed correct one is hatched.
import { cls, h, svg } from '../dom.js';
import { t } from '../i18n.js';

const HIT_RADIUS = 22; // viewBox units; the graph is drawn at least ~300 px wide, so ≥ 20 px on phones

// extra(layout, prefix) for renderGraph: the clickable layer.
// q: the question; item: { answer, checked }; onPick(option, selected).
export function clickLayer(q, item, onPick, multiple) {
  return (layout, prefix) => {
    const chosen = item.answer ?? [];
    let regions = 0;
    let points = 0;
    const nodes = layout.items
      .filter((el) => el.target && q.targets.includes(el.target))
      .map((el) => {
        const option = q.targets.indexOf(el.target);
        const isRegion = el.cls === 'region';
        const name = isRegion ? t('click.area', { n: ++regions }) : t('click.point', { n: ++points });
        const selected = chosen.includes(option);
        const right = q.correct.includes(option);
        const state = item.checked && (selected ? (right ? 'right' : 'wrong') : right ? 'missed' : null);
        const toggle = () => onPick(option, multiple ? !selected : true, el.target);
        const shape = isRegion
          ? svg('path', { d: el.attrs.d, class: 'shape', style: state === 'missed' ? `fill: url(#${prefix}-h1)` : null })
          : [
              svg('circle', { cx: el.attrs.cx, cy: el.attrs.cy, r: HIT_RADIUS, class: 'hit' }),
              state === 'missed' && svg('circle', { cx: el.attrs.cx, cy: el.attrs.cy, r: 10, class: 'ring' }),
              svg('circle', { cx: el.attrs.cx, cy: el.attrs.cy, r: 5, class: 'shape' }),
            ];
        const [x, y] = el.center;
        const mark =
          state &&
          state !== 'missed' &&
          svg('text', { x: Math.round(x), y: Math.round(isRegion ? y + 6 : y - 10), 'text-anchor': 'middle', class: 'click-mark' }, state === 'right' ? '✓' : '✗');
        const label = item.checked ? `${name}: ${q.options[option]}` : name;
        return svg(
          'g',
          {
            class: cls('click-target', isRegion ? 'is-region' : 'is-point', selected && 'chosen', state),
            'clip-path': isRegion ? `url(#${prefix}-c${el.panel})` : null,
            'data-target': el.target,
            role: multiple ? 'checkbox' : 'radio',
            'aria-checked': String(selected),
            'aria-label': label,
            'aria-disabled': item.checked ? 'true' : null,
            tabindex: item.checked ? null : 0,
            onClick: item.checked ? null : toggle,
            onKeydown: item.checked
              ? null
              : (event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  toggle();
                },
          },
          svg('title', null, label),
          shape,
          mark,
        );
      });
    return svg('g', { class: 'click-targets', role: multiple ? 'group' : 'radiogroup', 'aria-label': t('click.group') }, nodes);
  };
}

// After checking: every option with its verdict and note, so the learner sees what each target was.
export function clickResults(q, item, mark, noteOf, multiple) {
  const chosen = item.answer ?? [];
  return h(
    'ul',
    { class: 'click-results' },
    q.options.map((text, option) => {
      const selected = chosen.includes(option);
      const right = q.correct.includes(option);
      const missed = multiple && right && !selected;
      return h(
        'li',
        { class: cls(right && 'correct', selected && !right && 'wrong') },
        h('span', { class: 'option-text' }, h('span', { class: 'option-label' }, text), noteOf(option)),
        (right || selected) && mark(right, missed),
      );
    }),
  );
}
