import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// The `beam` binary this server shells out to (https://github.com/whyashthakker/beam-cli).
// Overridable for tests/dev, e.g. BEAM_BIN=./beam-cli/dist/cli.js.
const BEAM_BIN = process.env.BEAM_BIN || "beam";
const EXEC_TIMEOUT_MS = 15_000;
const MAX_BUFFER_BYTES = 5 * 1024 * 1024;

export class BeamCliNotFoundError extends Error {
  constructor() {
    super(
      `'${BEAM_BIN}' was not found on PATH. Install the Beam CLI first: ` +
        `npm install -g beam (https://github.com/whyashthakker/beam-cli).`,
    );
    this.name = "BeamCliNotFoundError";
  }
}

/**
 * Runs the `beam` CLI as a subprocess with a fixed argv array (never a shell string, so
 * user-controlled values in `args` cannot be interpreted as shell syntax) and a bounded
 * timeout/output size. This is the only way this server touches the local machine outside
 * of reading its own config files.
 */
export async function runBeamCli(args: string[]): Promise<{ stdout: string; stderr: string }> {
  try {
    return await execFileAsync(BEAM_BIN, args, {
      timeout: EXEC_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
      env: process.env,
    });
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
    if (err.code === "ENOENT") throw new BeamCliNotFoundError();
    // execFile rejects on non-zero exit; surface the CLI's own stderr rather than a generic message.
    const detail = err.stderr?.trim() || err.stdout?.trim() || err.message;
    throw new Error(`beam ${args[0]} failed: ${detail}`);
  }
}
