# Next cron run

`nextRun(expression, after)` returns the next time a cron expression matches, as a `Date`.

    nextRun('*/15 9-17 * * 1-5', new Date('2026-01-01T12:07:00Z'))
    // 2026-01-01T12:15:00.000Z

## Rules

1. All times are UTC.
2. The result is later than `after`, never equal to it. Its seconds and milliseconds are zero.
3. An expression has five fields with one space between them: minute (0 to 59), hour (0 to 23), day of month (1 to 31), month (1 to 12), and day of week (0 to 6, where 0 is Sunday).
4. A field is a list of one or more items with commas between them. An item is one of these forms:
   - `*` for every value of the field
   - `*/n` for every nth value, counting from the lowest value of the field
   - `a` for one value
   - `a-b` for every value from `a` to `b`, where `a` is not greater than `b`
   - `a-b/n` for every nth value from `a` to `b`, counting from `a`
5. `n` is a whole number of 1 or more.
6. The two day fields work together. When neither one is exactly `*`, a day matches if either field matches it. In every other case a day must match both fields.
7. If the expression is not valid, throw a `RangeError`. That covers the wrong number of fields, a value outside the range of its field, and an item that is not one of the forms above.
8. If no time matches in the 12 years after `after`, return `null`.

## Test

    node --test
