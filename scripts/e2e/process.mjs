import { spawn } from "node:child_process";

export function runProcess(
  command,
  args,
  { signal, killAfterMs = 30000, ...options },
) {
  signal.throwIfAborted();
  return new Promise((accept, reject) => {
    let error;
    let timer;
    const child = spawn(command, args, { stdio: "inherit", ...options });
    const stop = () => {
      child.kill("SIGTERM");
      timer = setTimeout(() => child.kill("SIGKILL"), killAfterMs);
      timer.unref();
    };
    signal.addEventListener("abort", stop, { once: true });
    child.once("error", (cause) => {
      error = cause;
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      if (signal.aborted) reject(signal.reason);
      else if (error) reject(error);
      else accept(code ?? 1);
    });
    if (signal.aborted) stop();
  });
}
