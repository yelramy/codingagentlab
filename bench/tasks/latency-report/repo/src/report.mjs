export function parseLine(line) {
  const [method, path, status, duration] = line.split(' ');
  return { method, path, status: Number(status), ms: parseInt(duration, 10) };
}

export function percentile(values, p) {
  const sorted = values.sort();
  return sorted[Math.floor((p / 100) * sorted.length)];
}

export function report(lines) {
  const byPath = {};
  for (const line of lines) {
    const { path, ms } = parseLine(line);
    (byPath[path] ??= []).push(ms);
  }
  return Object.entries(byPath).map(([path, values]) => ({
    path,
    count: values.length,
    p50: percentile(values, 50),
    p95: percentile(values, 95),
  }));
}
