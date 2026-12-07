import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { canonicalBytes } from './canonical-bytes.mjs';

/** Digest the generated package's relative paths and bytes in deterministic traversal order. */
export function packageDigest(directory) {
  const hash = createHash('sha256');
  function walk(folder) {
    for (const name of fs.readdirSync(folder).sort()) {
      const file = path.join(folder, name);
      const stat = fs.lstatSync(file);
      hash.update(path.relative(directory, file).split(path.sep).join('/') + '\0');
      if (stat.isDirectory()) walk(file);
      else if (stat.isFile()) hash.update(canonicalBytes(file));
      else throw Error('Unexpected non-file in generated package: ' + file);
    }
  }
  walk(directory);
  return 'dir:' + hash.digest('hex');
}
