import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

test("runner blocks publication of credential-bearing results", async () => {
  const root = await mkdtemp(join(tmpdir(), "taskpro-runner-"));
  try {
    const scripts = join(root, "scripts/e2e");
    const frontend = join(root, "frontend");
    await mkdir(scripts, { recursive: true });
    await mkdir(join(frontend, "node_modules/@playwright/test"), {
      recursive: true,
    });
    await mkdir(join(frontend, "node_modules/allure"), { recursive: true });
    for (const file of ["run.mjs", "process.mjs", "report-safety.mjs"])
      await cp(
        join(dirname(fileURLToPath(import.meta.url)), file),
        join(scripts, file),
      );
    await writeFile(join(frontend, ".nvmrc"), process.versions.node);
    await writeFile(
      join(root, "health.mjs"),
      "globalThis.fetch=async()=>({ok:true,status:204});",
    );
    await writeFile(
      join(frontend, "node_modules/@playwright/test/cli.js"),
      `const fs=require('node:fs');fs.mkdirSync('allure-results');fs.writeFileSync('allure-results/result.json',JSON.stringify({message:process.env.E2E_PASSWORD}));`,
    );
    await writeFile(
      join(frontend, "node_modules/allure/cli.js"),
      `require('node:fs').writeFileSync('report-was-generated','unsafe');`,
    );
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "--allow-empty",
        "-qm",
        "Fixture",
      ],
      { cwd: root },
    );
    const result = spawnSync(
      process.execPath,
      ["--import", join(root, "health.mjs"), join(scripts, "run.mjs")],
      {
        cwd: frontend,
        encoding: "utf8",
        env: {
          ...process.env,
          CI: "1",
          E2E_ENV: "dev",
          TASKPRO_DEV_URL: "https://example.invalid",
          E2E_EMAIL: "first@example.invalid",
          E2E_PASSWORD: "fake-private-password",
          E2E_OTHER_EMAIL: "second@example.invalid",
          E2E_OTHER_PASSWORD: "fake-second-password",
        },
      },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Report publication blocked/);
    assert.doesNotMatch(result.stderr, /fake-private-password/);
    await assert.rejects(readFile(join(frontend, "report-was-generated")), {
      code: "ENOENT",
    });
    await assert.rejects(readFile(join(frontend, ".e2e-lock")), {
      code: "ENOENT",
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
