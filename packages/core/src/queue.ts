/** Runs async functions one after another: a call that arrives while another is running waits for it. A failed call does not stop the next. */
export function queue(): <T>(fn: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (fn) => {
    const run = last.then(fn);
    last = run.catch(() => {});
    return run;
  };
}
