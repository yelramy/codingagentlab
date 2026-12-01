# Latency report

`report(lines)` reads access log lines and returns latency numbers for each path.

A line looks like this:

    GET /api/users 200 123ms

## Rules

- Blank lines are skipped.
- `p50` and `p95` use the nearest rank method. Sort the values from low to high, then take the value at position `ceil(p / 100 * count)`, counting from 1.
- `percentile(values, p)` does not change the order of the array it is given.
- Paths appear in the order they are first seen.

## Test

    node --test
