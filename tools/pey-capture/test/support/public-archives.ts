import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packPublicPackage, publishablePackages } from "../../../../tools/public-pack.js";

export function inspectPublicArchives(): { name: string; files: number; contamination: string[] }[] {
  return publishablePackages().map((entry) => {
    using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-public-"));
    const archive = packPublicPackage(entry, scratch.path);
    const contamination = archive.files.flatMap((name) => {
      const signature = /capture_|pey-capture/i;
      if (signature.test(name)) return [name + " (path)"];
      return signature.test(readFileSync(join(archive.unpacked, name)).toString("latin1"))
        ? [name + " (content)"]
        : [];
    });
    return { name: archive.name, files: archive.files.length, contamination };
  });
}
