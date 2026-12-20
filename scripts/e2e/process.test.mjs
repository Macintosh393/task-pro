import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { runProcess } from "./process.mjs";

test("cancellation waits for child teardown before releasing caller lock", async () => {
  const directory = await mkdtemp(join(tmpdir(), "taskpro-process-"));
  const controller = new AbortController();
  let locked = true;
  const ready = join(directory, "ready");
  const cleaned = join(directory, "cleaned");
  const script = `const fs=require('node:fs');process.on('SIGTERM',()=>setTimeout(()=>{fs.writeFileSync(${JSON.stringify(cleaned)},'done');process.exit(0)},150));fs.writeFileSync(${JSON.stringify(ready)},'ready');setInterval(()=>{},1000);`;
  const result = runProcess(process.execPath, ["-e", script], {
    signal: controller.signal,
    killAfterMs: 3000,
  }).finally(() => {
    locked = false;
  });
  const rejected = assert.rejects(result, { name: "AbortError" });
  try {
    for (let i = 0; i < 100; i++) {
      if (await readFile(ready, "utf8").catch(() => null)) break;
      await delay(10);
    }
    assert.equal(await readFile(ready, "utf8"), "ready");
    controller.abort();
    await delay(40);
    assert.equal(locked, true);
    await rejected;
    assert.equal(await readFile(cleaned, "utf8"), "done");
    assert.equal(locked, false);
    assert.throws(
      () =>
        runProcess(process.execPath, ["-e", "process.exit(0)"], {
          signal: controller.signal,
        }),
      { name: "AbortError" },
    );
  } finally {
    controller.abort();
    await rejected;
    await rm(directory, { recursive: true, force: true });
  }
});

test("preserves child nonzero exit and rejects failed spawn", async () => {
  const controller = new AbortController();
  assert.equal(
    await runProcess(process.execPath, ["-e", "process.exit(7)"], {
      signal: controller.signal,
    }),
    7,
  );
  await assert.rejects(
    runProcess("/missing-taskpro-command", [], { signal: controller.signal }),
    { code: "ENOENT" },
  );
});
