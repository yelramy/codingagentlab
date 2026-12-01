export function parseLine(line) {
  const [method, path, status, duration] = line.trim().split(' ');
  return { method, path, status: Number(status), ms: parseInt(duration, 10) };
}

export function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(Math.ceil((p / 100) * sorted.length), 1) - 1];
}

export function report(lines) {
  const byPath = new Map();
  for (const line of lines) {
    if (!line.trim()) continue;
    const { path, ms } = parseLine(line);
    byPath.set(path, [...(byPath.get(path) ?? []), ms]);
  }
  return [...byPath].map(([path, values]) => ({
    path,
    count: values.length,
    p50: percentile(values, 50),
    p95: percentile(values, 95),
  }));
}
