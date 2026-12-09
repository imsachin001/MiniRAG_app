export type RelevantSpan = {
  start: number;
  end: number;
  score: number;
};

export function bestRelevantPassage(
  text: string,
  spans: RelevantSpan[] | undefined,
): string | undefined {
  const span = spans?.filter(({ start, end, score }) =>
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    end > start &&
    Number.isFinite(score),
  ).sort((left, right) => right.score - left.score)[0];
  if (!span) return undefined;
  return Array.from(text).slice(span.start, span.end).join('') || undefined;
}
