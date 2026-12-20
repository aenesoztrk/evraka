export function levenshtein(first, second) {
  const previous = Array.from({ length: second.length + 1 }, (_value, index) => index);
  for (let row = 1; row <= first.length; row += 1) {
    let diagonal = previous[0];
    previous[0] = row;
    for (let column = 1; column <= second.length; column += 1) {
      const above = previous[column];
      previous[column] = Math.min(previous[column] + 1, previous[column - 1] + 1, diagonal + (first[row - 1] === second[column - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return previous[second.length];
}

/** 0 (tamamen farklı) ile 1 (aynı) arasında benzerlik oranı. */
export function similarity(first, second) {
  return 1 - levenshtein(first, second) / Math.max(first.length, second.length, 1);
}
