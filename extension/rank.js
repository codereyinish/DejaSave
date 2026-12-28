// How close a save is to a search. Shared by the search page and the invisible
// page that answers AI apps, so both rank the same way.

// A LinkedIn post keeps a list of vectors, one per piece: it scores as its
// best piece, so a match anywhere in the post counts, and that piece is kept
// to look for the answer in. A video has one vector. (A bare list is how
// posts were kept before PIECES_VERSION, until they are embedded again.)
export function best(query, vector) {
  const list = vector.pieces ?? (Array.isArray(vector) ? vector : null);
  if (!list) return { score: dot(query, vector), piece: 0 };
  const scores = list.map((v) => dot(query, v));
  const piece = scores.indexOf(Math.max(...scores));
  return { score: scores[piece], piece };
}

export function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
