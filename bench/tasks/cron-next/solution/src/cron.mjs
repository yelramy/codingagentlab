const ranges = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 6],
];

function parseField(text, [lowest, highest]) {
  const values = new Set();
  for (const item of text.split(',')) {
    const match = /^(?:\*|(\d+)-(\d+))(?:\/(\d+))?$|^(\d+)$/.exec(item);
    if (!match) throw new RangeError(`Not a valid cron item: "${item}"`);
    const [, rangeStart, rangeEnd, stepText, single] = match;
    const from = Number(single ?? rangeStart ?? lowest);
    const to = Number(single ?? rangeEnd ?? highest);
    const step = stepText === undefined ? 1 : Number(stepText);
    if (step < 1 || from < lowest || to > highest || from > to) {
      throw new RangeError(`Not a valid cron item: "${item}"`);
    }
    for (let value = from; value <= to; value += step) values.add(value);
  }
  return values;
}

export function nextRun(expression, after) {
  const parts = expression.split(' ');
  if (parts.length !== 5) throw new RangeError('A cron expression has five fields');
  const [minutes, hours, days, months, weekdays] = parts.map((part, index) => parseField(part, ranges[index]));
  const eitherDay = parts[2] !== '*' && parts[4] !== '*';

  const time = new Date(after.getTime());
  time.setUTCSeconds(0, 0);
  time.setUTCMinutes(time.getUTCMinutes() + 1);
  const limit = new Date(after.getTime());
  limit.setUTCFullYear(limit.getUTCFullYear() + 12);

  while (time <= limit) {
    const dayOfMonth = days.has(time.getUTCDate());
    const dayOfWeek = weekdays.has(time.getUTCDay());
    if (!months.has(time.getUTCMonth() + 1)) {
      time.setUTCMonth(time.getUTCMonth() + 1, 1);
      time.setUTCHours(0, 0, 0, 0);
    } else if (!(eitherDay ? dayOfMonth || dayOfWeek : dayOfMonth && dayOfWeek)) {
      time.setUTCDate(time.getUTCDate() + 1);
      time.setUTCHours(0, 0, 0, 0);
    } else if (!hours.has(time.getUTCHours())) {
      time.setUTCHours(time.getUTCHours() + 1, 0, 0, 0);
    } else if (!minutes.has(time.getUTCMinutes())) {
      time.setUTCMinutes(time.getUTCMinutes() + 1);
    } else {
      return time;
    }
  }
  return null;
}
