export function collectPairs(rows) {
  const seen = [];
  let visited = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.skip) continue;
    for (let j = 0; j < row.values.length; j += 1) {
      visited += 1;
      const value = row.values[j];
      if (value < 0) break;
      seen.push(`${i}:${j}:${value}`);
    }
  }
  return { seen, visited };
}
