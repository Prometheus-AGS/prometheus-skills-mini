// Print an inspectable adapter fragment. The operator controls host installation.
import { renderAdapter } from '../lib/kbd/execution-gate/adapters.mjs';

const [harness, version = 'v1'] = process.argv.slice(2);
try {
  if (!harness || !['v1', 'v2'].includes(version)) throw new Error('Usage: kbd-vlbv-adapter.mjs <harness> [v1|v2]');
  process.stdout.write(renderAdapter(harness, { version }) + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
