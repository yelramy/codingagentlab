import { setTimeout as wait } from 'node:timers/promises';

export async function retry(fn, { retries = 3, baseMs = 100, factor = 2, sleep = wait } = {}) {
  for (let number = 1; ; number += 1) {
    try {
      return await fn(number);
    } catch (error) {
      if (error?.retryable === false || number > retries) throw error;
      await sleep(baseMs * factor ** (number - 1));
    }
  }
}
