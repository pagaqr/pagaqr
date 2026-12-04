import { parse } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";

/** Inspect the script elements parsed by the HTML tokenizer. Comments and text are not elements. */
export function documentScriptNonces(html: string): readonly (string | undefined)[] {
  const nonces: (string | undefined)[] = [];
  const pending: DefaultTreeAdapterTypes.Node[] = [parse(html)];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node) break;
    if ("tagName" in node && node.tagName === "script") {
      nonces.push(node.attrs.find(({ name }) => name === "nonce")?.value);
    }
    if ("childNodes" in node) {
      for (const child of [...node.childNodes].reverse()) pending.push(child);
    }
  }
  return nonces;
}
