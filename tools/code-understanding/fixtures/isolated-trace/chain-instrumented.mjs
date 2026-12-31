// Instrumented mirror of evals/schnee-learn/fixtures/chain.ts.
// This fixture is used only inside the approved isolated trace runner.
function traceCase(readings) {
  const events = [];
  const filtered = readings.filter((value, index) => {
    const keep = value > 0;
    events.push({ op: 'filter', index, value, keep });
    return keep;
  });
  const scaled = filtered.map((value, index) => {
    const result = value * (index + 1);
    events.push({ op: 'map', index, value, result });
    return result;
  });
  return {
    input: [...readings],
    events,
    filtered: [...filtered],
    scaled: [...scaled],
    readingsAfter: [...readings],
  };
}

const results = [
  traceCase([4, 0, 7]),
  traceCase([]),
  traceCase([0, -1]),
];
console.log(JSON.stringify(results));
