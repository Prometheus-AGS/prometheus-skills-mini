// Packaged equivalent of the source checkout's doctor profile subcommand.
import { printProfile } from '../lib/platform/harness-profiles/inspect.mjs';

try {
  process.exitCode = printProfile(process.argv.slice(2));
} catch (error) {
  process.stderr.write('kbd-profile: ' + error.message + '\n');
  process.exitCode = 2;
}
