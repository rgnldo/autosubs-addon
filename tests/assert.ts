/** Tiny zero-dependency assertions so tests run offline and need no lockfile. */

export function assert(condition: unknown, message = "assertion failed"): asserts condition {
  if (!condition) throw new Error(message);
}

function stable(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value instanceof Set) return JSON.stringify(Array.from(value).sort());
  return JSON.stringify(value);
}

export function assertEquals<T>(actual: T, expected: T, message = "values differ"): void {
  const a = stable(actual);
  const e = stable(expected);
  if (a !== e) throw new Error(`${message}\n  actual:   ${a}\n  expected: ${e}`);
}

export function assertIncludes(haystack: string, needle: string, message?: string): void {
  if (!String(haystack).includes(needle)) {
    throw new Error(message ?? `expected to find ${JSON.stringify(needle)} in output`);
  }
}

export function assertNotIncludes(haystack: string, needle: string, message?: string): void {
  if (String(haystack).includes(needle)) {
    throw new Error(message ?? `expected NOT to find ${JSON.stringify(needle)} in output`);
  }
}

export async function assertRejects(
  fn: () => Promise<unknown> | unknown,
  pattern?: RegExp,
): Promise<Error> {
  try {
    await fn();
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    if (pattern && !pattern.test(err.message)) {
      throw new Error(`expected rejection matching ${pattern}, got: ${err.message}`);
    }
    return err;
  }
  throw new Error("expected function to throw/reject, but it resolved");
}

export function assertThrows(fn: () => unknown, pattern?: RegExp): Error {
  try {
    fn();
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    if (pattern && !pattern.test(err.message)) {
      throw new Error(`expected throw matching ${pattern}, got: ${err.message}`);
    }
    return err;
  }
  throw new Error("expected function to throw, but it returned");
}
