import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export function containsCredential(text, passwords) {
  return (
    passwords
      .filter(Boolean)
      .some(
        (value) =>
          text.includes(value) ||
          text.includes(JSON.stringify(value).slice(1, -1)),
      ) ||
    /eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(text) ||
    /(?:accessToken|refreshToken)(?:\\?"|\s)*[:=](?:\\?"|\s)*[A-Za-z0-9_.%-]{20,}/i.test(
      text,
    )
  );
}

export async function assertReportSafe(directory, passwords) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await assertReportSafe(path, passwords);
    else if (
      containsCredential((await readFile(path)).toString("utf8"), passwords)
    ) {
      throw new Error(
        `Report publication blocked: credential-like content in ${entry.name}`,
      );
    }
  }
}
