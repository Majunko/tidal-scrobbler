export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Write a progress line in place when stdout is a TTY.
 *
 * The original CLI crashed on redirected output because `clearLine` is
 * undefined there; this version falls back to plain writes.
 */
export const printSameLine = (text: string): void => {
  const { stdout } = process;
  if (typeof stdout.clearLine === 'function' && typeof stdout.cursorTo === 'function') {
    stdout.clearLine(0);
    stdout.cursorTo(0);
  }
  stdout.write(text);
};

export const progressLine = (done: number, total: number, extra = ''): void => {
  printSameLine(`Processing ${done}/${total}${extra ? ` ${extra}` : ''}...`);
};
