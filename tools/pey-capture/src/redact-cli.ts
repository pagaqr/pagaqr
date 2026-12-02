import { redactFile } from "./offline.js";

async function main(args: string[]): Promise<void> {
  const [input, keyPath, output] = args;
  if (args.length !== 3 || !input || !keyPath || !output) {
    process.stderr.write("Usage: node dist/redact-cli.js ENCRYPTED_EXPORT PRIVATE_KEY OUTPUT\n");
    process.exitCode = 2;
    return;
  }
  await redactFile(input, keyPath, output);
}

void main(process.argv.slice(2)).catch(() => {
  process.stderr.write("Unable to redact capture. No fixture was approved.\n");
  process.exitCode = 1;
});
