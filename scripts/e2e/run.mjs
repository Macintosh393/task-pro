import { execFileSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { runProcess } from "./process.mjs";
import { assertReportSafe } from "./report-safety.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const frontend = resolve(root, "frontend");
const lock = resolve(frontend, ".e2e-lock");
const environment = process.env.E2E_ENV ?? "dev";
const abort = new AbortController();
let ownsLock = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => abort.abort());

function run(command, args, env = process.env) {
  return runProcess(command, args, {
    cwd: frontend,
    env,
    signal: abort.signal,
  });
}

try {
  const required = (await readFile(resolve(frontend, ".nvmrc"), "utf8")).trim();
  if (process.versions.node !== required)
    throw new Error(`Use Node ${required}; current ${process.versions.node}`);
  if (!["dev", "stage", "prod"].includes(environment))
    throw new Error("E2E_ENV must be dev, stage or prod");
  for (const name of [
    "E2E_EMAIL",
    "E2E_PASSWORD",
    "E2E_OTHER_EMAIL",
    "E2E_OTHER_PASSWORD",
  ]) {
    if (!process.env[name])
      throw new Error(
        `Set ${name} for the dedicated ${environment} test accounts`,
      );
  }
  const configuredURL =
    process.env[`TASKPRO_${environment.toUpperCase()}_URL`] ||
    (environment === "dev" ? "https://dev.task-pro.click" : undefined);
  if (!configuredURL)
    throw new Error(
      `Set TASKPRO_${environment.toUpperCase()}_URL before running ${environment}`,
    );
  const url = new URL(configuredURL);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error(
      "The target must be an HTTPS origin without credentials, path, query or fragment",
    );
  await mkdir(lock);
  ownsLock = true;
  for (const name of [
    "allure-results",
    "allure-report",
    "test-results/e2e",
    ".e2e",
  ])
    await rm(resolve(frontend, name), { recursive: true, force: true });
  await mkdir(resolve(frontend, ".e2e"));
  const health = await fetch(`${url.origin}/api/health`, {
    signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
    redirect: "error",
  });
  if (!health.ok) throw new Error(`Target health returned ${health.status}`);
  const sha = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  const branch =
    process.env.GITHUB_HEAD_REF ||
    process.env.GITHUB_REF_NAME ||
    execFileSync("git", ["branch", "--show-current"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
  const runURL = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : "local";
  const testEnv = {
    ...process.env,
    E2E_ENV: environment,
    E2E_BASE_URL: url.origin,
    E2E_SHA: sha,
    E2E_BRANCH: branch,
    E2E_RUN_URL: runURL,
  };
  const args = process.argv.slice(2);
  if (!args.some((arg) => arg.startsWith("--project")))
    args.push("--project=desktop-chromium");
  console.log(`Testing ${environment}: ${url.origin}`);
  const testCode = await run(
    process.execPath,
    [
      "node_modules/@playwright/test/cli.js",
      "test",
      "--config=playwright.e2e.config.ts",
      ...args,
    ],
    testEnv,
  );
  if (process.env.CI || process.env.E2E_PRIVATE_TRACE !== "1") {
    await assertReportSafe(resolve(frontend, "allure-results"), [
      process.env.E2E_PASSWORD,
      process.env.E2E_OTHER_PASSWORD,
    ]);
  }
  const reportCode = await run(process.execPath, [
    "node_modules/allure/cli.js",
    "generate",
    "./allure-results",
  ]);
  await writeFile(
    resolve(frontend, ".e2e/run.json"),
    JSON.stringify(
      {
        testSha: sha,
        branch,
        environment,
        target: url.origin,
        runURL,
        testCode,
        reportCode,
      },
      null,
      2,
    ),
  );
  process.exitCode = testCode || reportCode;
} catch (error) {
  console.error(error.message);
  process.exitCode = abort.signal.aborted ? 130 : 1;
} finally {
  if (ownsLock) await rm(lock, { recursive: true, force: true });
}
