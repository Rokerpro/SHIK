// Quiz mode: "which part is this?" built from the scene's own parts and descriptions, no API call.
// Parts with the same name or no description can't make a fair question, so they're skipped as answers.
export function makeQuiz(parts, n = 8, rand = Math.random) {
  const shuffle = (a) => a.map((v) => [rand(), v]).sort((x, y) => x[0] - y[0]).map(([, v]) => v);
  const named = [...new Map(parts.map((p) => [p.name.toLowerCase(), p])).values()];
  if (named.length < 2) return [];
  return shuffle(named.filter((p) => p.description))
    .slice(0, n)
    .map((part) => ({ part, options: shuffle([part, ...shuffle(named.filter((p) => p !== part)).slice(0, 3)]) }));
}

// The hint: two wrong answers to grey out (fewer if there are only 2-3 options).
export const hintOut = (q) => q.options.filter((p) => p !== q.part).slice(0, q.options.length - 2);
