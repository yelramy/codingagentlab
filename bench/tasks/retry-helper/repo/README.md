# Retry helper

`retry(fn, options)` calls an async function and tries again when it throws.

## Rules

- `fn` receives the try number, starting at 1.
- `options.retries` is how many times to try again after the first failure. The default is 3.
- Before retry number `n`, counting from 1, wait `options.baseMs * options.factor ** (n - 1)` milliseconds. The defaults are `baseMs: 100` and `factor: 2`.
- Waiting is done by calling `options.sleep(ms)`. The default waits with a timer.
- If an error has `retryable === false`, throw it at once and do not try again.
- When every try fails, throw the last error.
- When a try works, return its value.

## Test

    node --test
