import type { ReadStream } from "node:tty";

export const MAX_SECRET_BYTES = 512;
export type MaskedTerminal = Pick<
  ReadStream,
  "isTTY" | "isRaw" | "setRawMode" | "on" | "off" | "pause" | "resume"
>;

export function readMasked(
  terminal: MaskedTerminal,
  prompt: () => void,
  textInput = false,
): Promise<Buffer | undefined> {
  return new Promise((resolve) => {
    const buffer = Buffer.alloc(textInput ? 8192 : MAX_SECRET_BYTES);
    const previousMode = terminal.isRaw;
    let length = 0;
    let invalid = false;
    let finished = false;

    function finish(value?: Buffer): void {
      if (finished) return;
      finished = true;
      terminal.off("data", onData);
      terminal.off("end", finishOnEnd);
      terminal.off("error", finishOnEnd);
      buffer.fill(0);
      try {
        terminal.pause();
        terminal.setRawMode(previousMode);
        resolve(value);
      } catch {
        value?.fill(0);
        resolve(undefined);
      }
    }

    function finishOnEnd(): void {
      finish();
    }

    function onData(part: unknown): void {
      if (!Buffer.isBuffer(part)) return finish();
      try {
        for (const byte of part) {
          if (byte === 3 || byte === 4 || byte === 26) return finish();
          if (byte === 10 || byte === 13)
            return finish(invalid ? undefined : Buffer.from(buffer.subarray(0, length)));
          if (invalid) continue;
          if (byte === 8 || byte === 127) {
            if (length > 0) buffer[--length] = 0;
            continue;
          }
          if (byte < 32 || (!textInput && byte > 126) || length === buffer.length) {
            invalid = true;
            buffer.fill(0);
            continue;
          }
          buffer[length++] = byte;
        }
      } finally {
        part.fill(0);
      }
    }

    try {
      terminal.setRawMode(true);
      terminal.on("data", onData);
      terminal.on("end", finishOnEnd);
      terminal.on("error", finishOnEnd);
      prompt();
      if (!finished) terminal.resume();
    } catch {
      finish();
    }
  });
}
