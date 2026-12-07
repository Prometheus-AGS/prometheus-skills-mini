import { existsSync } from 'node:fs';
import path from 'node:path';

/** Walk up from `cwd` looking for `.kbd-orchestrator`. Returns null when none found. */
export function findKbdRoot(cwd) {
  let dir = path.resolve(cwd);
  for (;;) {
    if (existsSync(path.join(dir, '.kbd-orchestrator'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
