(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WingoHistoryParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function normalizeText(value) {
    return String(value || '').replace(/[\u00a0\s]+/g, ' ').trim();
  }

  function colourFor(number) {
    if (number === 0) return 'Red+Violet';
    if (number === 5) return 'Green+Violet';
    return [1, 3, 7, 9].includes(number) ? 'Green' : 'Red';
  }

  // Parses one history-row text fragment, without assuming HTML table tags.
  function parseRowText(rawText) {
    const text = normalizeText(rawText);
    if (!text || text.length > 240) return null;

    const periodMatches = [...text.matchAll(/\b(20\d{9,13})\b/g)];
    if (periodMatches.length !== 1) return null;

    const periodMatch = periodMatches[0];
    const period = periodMatch[1];
    const tail = text.slice(periodMatch.index + period.length);
    const bsMatch = /\b(Big|Small)\b/i.exec(tail);
    if (!bsMatch) return null;

    // The number is the last standalone digit between the period and Big/Small.
    const beforeSize = tail.slice(0, bsMatch.index);
    const digitMatches = [...beforeSize.matchAll(/(?:^|[^0-9])([0-9])(?=[^0-9]|$)/g)];
    if (!digitMatches.length) return null;
    const number = Number(digitMatches[digitMatches.length - 1][1]);
    const bigSmall = bsMatch[1].toLowerCase() === 'big' ? 'Big' : 'Small';

    // Guard against inconsistent visible labels; keep the number as the source of truth.
    const expected = number >= 5 ? 'Big' : 'Small';
    return {
      period,
      number,
      bigSmall,
      colour: colourFor(number),
      sizeLabelConsistent: expected === bigSmall,
      rawText: text
    };
  }

  function rowsFromTexts(texts) {
    const best = new Map();
    for (const raw of texts || []) {
      const parsed = parseRowText(raw);
      if (!parsed) continue;
      const prev = best.get(parsed.period);
      if (!prev || parsed.rawText.length < prev.rawText.length) best.set(parsed.period, parsed);
    }
    return [...best.values()].map(({ rawText, ...row }) => row);
  }

  return { normalizeText, colourFor, parseRowText, rowsFromTexts };
});
