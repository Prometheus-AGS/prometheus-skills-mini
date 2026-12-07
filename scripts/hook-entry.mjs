// The single file `hooks/hooks.json` names. The harness starts it as
// `node scripts/hook-entry.mjs --hook <id> --harness <name>` in exec form, so no
// shell is ever in the path — that is what C1 and C3 require and what the
// exec-form probe confirmed on this harness.
//
// Dispatch is in-process: the id selects a loader from a STATIC map. The map is
// static rather than a computed `await import()` because a static map is what
// makes the manifest test expressible — it can assert that every id in
// hooks.json has an entry without executing dispatch. The source pack once
// shipped a payload whose entry file was never packaged, which broke every hook
// in Node's loader before any of its own code ran; only a check that reads the
// manifest catches that, and only a static map lets the check see the ids.
import { readFileSync, fstatSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Keys are the `--hook` argument, NEVER the matcher-level `id`. `id` is a
// property of the matcher, and a matcher holds 1-6 hooks, so it cannot address
// an individual hook: upstream it is present on 4 of 14 matcher entries while
// all 31 hooks carry `--hook`. The two spellings also differ
// (`sessionstart:kbd-control` vs `sessionstart-kbd-control`).
export const HOOK_MODULES = {
  'pretool-vlbv-gate': () => import('../lib/hooks/pretool-vlbv-gate.mjs'),
  'sessionstart-kbd-control': () => import('../lib/hooks/sessionstart-kbd-control.mjs'),
  'sessionstart-detect-project-context': () =>
    import('../lib/hooks/sessionstart-detect-project-context.mjs'),
  'sessionstart-vlbv': () => import('../lib/hooks/sessionstart-vlbv.mjs'),
  'posttool-write-position-reminder': () =>
    import('../lib/hooks/posttool-write-position-reminder.mjs'),
  'subagent-fallback-checkpoint': () => import('../lib/hooks/subagent-fallback-checkpoint.mjs'),
  'taskcompleted-kbd-receipt': () => import('../lib/hooks/taskcompleted-kbd-receipt.mjs'),
  'precompact-kbd-control': () => import('../lib/hooks/precompact-kbd-control.mjs'),
  'subagentstart-learning': () => import('../lib/hooks/subagentstart-learning.mjs'),
};

const valueAfter = (args, flag) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};

// The harness delivers JSON on stdin; the orchestrator path delivers nothing.
// Both are normal, so neither may throw and neither may hang.
//
// What fd 0 is depends on who started the hook, and it was probed rather than
// assumed (macOS, 2026-10-04, a hook recording `fstatSync(0)`):
//
//  - Claude Code 2.1.289 hands every command hook a SOCKET (mode 0140444), in
//    exec form and shell form alike, writes the payload and closes it.
//  - codex-cli 0.158.0 hands its hooks a FIFO.
//  - Node child stdin is a socket on POSIX and a pipe on Windows.
//  - `node --test` gives each test file a socket that is never closed.
//
// An earlier guard read only FIFOs and regular files, which kept the last case
// from hanging and silently dropped the first: every hook ran under Claude Code
// with `{}` as its input. POSIX FIFOs and files are read to EOF, and a socket
// (and a Windows pipe) is read until EOF, an idle gap, or a byte cap — the
// harness closes it at once, and one that never closes costs one idle gap, not
// the hook's timeout. A terminal, or anything else, yields no input, which
// parseInput already treats as the ordinary empty case.
export const SOCKET_IDLE_MS = 500;
export const SOCKET_MAX_BYTES = 16 * 1024 * 1024;

const readSocket = (stream, { idleMs, maxBytes }) =>
  new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let timer;
    const finish = () => {
      clearTimeout(timer);
      stream.off('data', onData);
      stream.off('end', finish);
      stream.off('error', finish);
      // Stop reading and drop the handle's hold on the event loop, so a socket
      // that is never closed cannot keep the process alive. Not destroy(): that
      // closes fd 0, and a later open() in the same process could reuse it.
      stream.pause();
      stream.unref?.();
      resolve(Buffer.concat(chunks, size).toString('utf8'));
    };
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(finish, idleMs);
    };
    function onData(chunk) {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= maxBytes) finish();
      else arm();
    }
    stream.on('data', onData);
    stream.once('end', finish);
    stream.once('error', finish);
    arm();
  });

const readStdin = async ({
  idleMs = SOCKET_IDLE_MS,
  maxBytes = SOCKET_MAX_BYTES,
} = {}) => {
  try {
    const stat = fstatSync(0);
    if (stat.isFile()) return readFileSync(0, 'utf8');
    // Windows child pipe handles are not consistently classified as FIFOs by
    // fstat. Node's non-terminal stdin stream still reads them correctly.
    if (stat.isSocket() || (process.platform === 'win32' && !process.stdin.isTTY)) return await readSocket(process.stdin, { idleMs, maxBytes });
    if (stat.isFIFO()) return readFileSync(0, 'utf8');
    return '';
  } catch {
    return '';
  }
};

const parseInput = (raw) => {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    // Malformed input is the harness's problem, not a reason to fail the hook.
    return {};
  }
};

// A hook module that cannot be LOADED is not a degraded service: it is a plugin install that is
// missing a file it ships, and every hook that routes through the missing module is a silent
// no-op until someone reinstalls. Only a missing file INSIDE the plugin root counts: a missing
// optional package or binary is the ordinary degradation the catch below already handles.
// `pluginRoot` is injectable so a test can point it at a fixture.
const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function classifyLoadFailure(error, pluginRoot = PLUGIN_ROOT) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND') return null;
  const named = /Cannot find module '([^']+)'/.exec(String(error.message ?? ''));
  const missing = named?.[1];
  if (!missing || !path.isAbsolute(missing)) return null;
  const inside = path.relative(pluginRoot, missing);
  if (inside.startsWith('..') || path.isAbsolute(inside)) return null;
  return { code: 'PAYLOAD_INCOMPLETE', missing: inside.split(path.sep).join('/'), pluginRoot };
}

export async function dispatch(args, options = {}) {
  const modules = options.modules ?? HOOK_MODULES;
  const hookId = valueAfter(args, '--hook');

  if (!hookId) {
    process.stderr.write('hook-entry: --hook <id> is required\n');
    return 2;
  }

  const loader = modules[hookId];
  if (!loader) {
    process.stderr.write(
      `hook-entry: unknown hook id "${hookId}"; hooks.json and the import map disagree\n`,
    );
    return 2;
  }

  const payload = {
    hookId,
    harness: valueAfter(args, '--harness') ?? 'unknown',
    input: parseInput(options.stdin ?? (await readStdin())),
  };

  try {
    // Every map entry is a loader returning a module with a `run` export — the
    // same shape in tests as in production, so a test cannot pass against a
    // shape the harness never delivers.
    const loaded = await loader();
    if (typeof loaded?.run !== 'function') {
      process.stderr.write(`hook-entry: ${hookId} exports no run function\n`);
      return 0;
    }
    const result = await loaded.run(payload);
    return hookId === 'pretool-vlbv-gate' && result === 2 ? 2 : 0;
  } catch (error) {
    const incomplete = classifyLoadFailure(error, options.pluginRoot);
    if (incomplete) {
      // One actionable line instead of a bare "degraded: Cannot find module <absolute path>".
      // Exit 1 (a non-blocking error the harness surfaces), not 0: unlike a missing service this
      // never heals itself, and exit 0 is exactly what let an incomplete payload go unnoticed.
      process.stderr.write(
        `${JSON.stringify({
          status: 'HOOK_RUNTIME_ERROR',
          code: incomplete.code,
          hook: hookId,
          message:
            `the plugin payload at ${incomplete.pluginRoot} is incomplete: ${incomplete.missing} is missing, ` +
            'so this hook cannot run. Update or reinstall the plugin (/plugin), then restart this session.',
        })}\n`,
      );
      return 1;
    }
    // A hook signals; it does not gate. A missing service, an absent optional
    // binary or a throwing payload is a degradation to report, never a failed
    // hook — otherwise an optional service would become mandatory.
    process.stderr.write(`hook-entry: ${hookId} degraded: ${error.message}\n`);
    return 0;
  }
}

// Compare resolved real PATHS, not URL strings. Two independent things break a
// URL comparison here, and a wrong answer is silent: dispatch is skipped, the
// process still exits 0, and the harness reports success with every hook a no-op.
//
//  1. `file://${path}` truncates at '#' or '?' (they become a fragment or query)
//     and double-encodes '%'. Adversarial review caught this.
//  2. Even with pathToFileURL, `import.meta.url` reports the REALPATH while
//     argv[1] keeps the symlinked path — on macOS /var is a symlink to
//     /private/var, so the two differ for anything under a temp directory.
//     Found by the test written for (1), which still failed after fixing it.
//
// realpathSync collapses both. It throws only if the file vanished between spawn
// and this line, which cannot happen for the script currently executing.
const invokedDirectly = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  process.exitCode = await dispatch(process.argv.slice(2));
}
