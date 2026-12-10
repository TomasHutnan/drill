// Source lines (`@ L04 s12`, `@ B1 p7-9`) and their display text.

const LOCATION = /^([sp])(\d+(?:[-–]\d+)?)$/;

// `s12` -> slide 12, `p7-9` -> pages 7-9; anything else is shown as written.
export function locationText(loc, t) {
  // A list of single slides (or pages) reads better as one plural: "slides 9, 10, 12".
  const parts = loc.split(/\s*,\s*/).filter(Boolean);
  const singles = parts.map((part) => part.match(/^([sp])(\d+)$/));
  if (parts.length > 1 && singles.every((m) => m && m[1] === singles[0][1])) {
    return t(singles[0][1] === 's' ? 'source.slides' : 'source.pages', { n: singles.map((m) => m[2]).join(', ') });
  }
  return parts
    .filter(Boolean)
    .map((part) => {
      const match = part.match(LOCATION);
      if (!match) return part;
      const range = /[-–]/.test(match[2]);
      const key = match[1] === 's' ? (range ? 'source.slides' : 'source.slide') : range ? 'source.pages' : 'source.page';
      return t(key, { n: match[2].replace('-', '–') });
    })
    .join(', ');
}

export function sourceText({ doc, loc }, catalogue, t) {
  const title = catalogue?.[doc]?.title ?? doc;
  return loc ? `${title}, ${locationText(loc, t)}` : title;
}

// True when every source is a book: such questions are marked, since lectures are the primary
// source. A course whose primary source is the book (`"primary": "book"` in sets/index.json)
// never marks them.
export const bookOnly = (sources, catalogue, primary) =>
  primary !== 'book' && sources.length > 0 && sources.every(({ doc }) => catalogue?.[doc]?.kind === 'book');
