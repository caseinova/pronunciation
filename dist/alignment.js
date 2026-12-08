// Maximize matched phones, then favor contiguous runs and fewer edits.
export function align(expected, heard) {
  const columns = heard.length + 1;
  const size = (expected.length + 1) * columns;
  const step = expected.length + heard.length + 1;
  const matchValue = step * step;
  const unavailable = -1e15;
  const matching = new Float64Array(size).fill(unavailable);
  const editing = new Float64Array(size).fill(unavailable);
  const matchTrace = new Uint8Array(size);
  const editTrace = new Uint8Array(size);
  editing[0] = 0;

  for (let i = 0; i <= expected.length; i++) {
    for (let j = 0; j <= heard.length; j++) {
      const index = i * columns + j;
      if (index === 0) continue;

      if (i && j && expected[i - 1] === heard[j - 1]) {
        const previous = index - columns - 1;
        const continues = matching[previous] + step >= editing[previous];
        matching[index] = matchValue + (continues ? matching[previous] + step : editing[previous]);
        matchTrace[index] = Number(continues);
      }

      function useEdit(previous, direction) {
        const fromMatch = matching[previous] >= editing[previous];
        const score = (fromMatch ? matching[previous] : editing[previous]) - 1;
        if (score > editing[index]) {
          editing[index] = score;
          editTrace[index] = direction * 2 + Number(fromMatch);
        }
      }
      if (i && j && expected[i - 1] !== heard[j - 1]) useEdit(index - columns - 1, 0);
      if (i) useEdit(index - columns, 1);
      if (j) useEdit(index - 1, 2);
    }
  }

  let i = expected.length;
  let j = heard.length;
  let fromMatch = matching[size - 1] >= editing[size - 1];
  const operations = [];
  while (i || j) {
    const index = i * columns + j;
    if (fromMatch) {
      operations.push({ kind: 'match', expected: --i, heard: --j });
      fromMatch = Boolean(matchTrace[index]);
      continue;
    }
    const trace = editTrace[index];
    const direction = trace >> 1;
    if (direction === 0) operations.push({ kind: 'replace', expected: --i, heard: --j });
    if (direction === 1) operations.push({ kind: 'delete', expected: --i, heard: j });
    if (direction === 2) operations.push({ kind: 'insert', expected: i, heard: --j });
    fromMatch = Boolean(trace & 1);
  }
  return operations.reverse();
}

export function compare(reference, heard) {
  const operations = align(reference.phones, heard);
  const expectedMatches = new Set();
  const heardMatches = new Set();
  const affected = new Set();
  let extra = 0;

  for (const operation of operations) {
    const word = reference.owners[operation.expected];
    if (operation.kind === 'match') {
      expectedMatches.add(operation.expected);
      heardMatches.add(operation.heard);
    } else if (operation.kind === 'insert') {
      extra++;
      if (word !== undefined && word === reference.owners[operation.expected - 1]) affected.add(word);
    } else if (word !== undefined) {
      affected.add(word);
    }
  }
  return {
    reference, heard, expectedMatches, heardMatches, affected, extra,
    percentage: Math.round(100 * expectedMatches.size / Math.max(reference.phones.length, heard.length, 1)),
  };
}
