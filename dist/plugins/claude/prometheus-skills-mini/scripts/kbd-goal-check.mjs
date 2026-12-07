// Portable goal evaluator. An explicit --record writes the decision before the harness yields.
import { parseArgs } from 'node:util';
import { writeFileSync } from 'node:fs';
import { checkGoal } from '../lib/kbd/goal/check.mjs';

try {
  const { values } = parseArgs({ options: {
    phase: { type: 'string' }, project: { type: 'string' }, record: { type: 'boolean' },
    job: { type: 'string' }, observation: { type: 'string' }, 'check-id': { type: 'string' },
    'job-finished': { type: 'boolean' }, 'awaiting-owner': { type: 'string' }, help: { type: 'boolean' },
    'prepare-owner-decision': { type: 'string' }, 'owner-decision': { type: 'string' },
    'manifest-out': { type: 'string' }, approver: { type: 'string' }, signature: { type: 'string' }
  } });
  if (values.help) {
    console.log('kbd-goal-check --phase <id> [--project <root>] [--record [--awaiting-owner <decision> | --job <id> (--observation <text> [--check-id <receipt>] | --job-finished)]]');
    console.log('Owner: --prepare-owner-decision resume|close-unmet --approver <principal> --manifest-out <new file>, then --record --owner-decision <same action> --approver <principal> --signature <detached signature>');
  } else {
    const jobOptions = values.observation || values['check-id'] || values['job-finished'];
    if ((values.job || values['awaiting-owner'] || jobOptions) && !values.record) throw new Error('Recording a job or owner decision needs --record.');
    if (jobOptions && !values.job) throw new Error('A job observation requires --job.');
    if (values['job-finished'] && (values.observation || values['check-id'])) throw new Error('Supply a running observation or --job-finished.');
    const prepare = values['prepare-owner-decision'];
    const resolve = values['owner-decision'];
    if (prepare || resolve) {
      if (!['resume', 'close-unmet'].includes(prepare || resolve) || !values.approver || (prepare && resolve)
        || values.job || values['awaiting-owner']) throw new Error('Specify one owner decision with an approver.');
      if (prepare && (values.record || values.signature)) throw new Error('Prepare the manifest before recording an owner decision.');
      if (resolve && (!values.signature || !values.record)) throw new Error('Applying an owner decision requires --signature and --record.');
    } else if (values.approver || values.signature) throw new Error('Specify the owner decision.');
    if (values['manifest-out'] && !prepare) throw new Error('--manifest-out requires --prepare-owner-decision.');
    const result = checkGoal({ ...values, prepare, resolve, pending: values['awaiting-owner'], check: values['check-id'], finished: values['job-finished'] });
    if (prepare) {
      if (values['manifest-out']) writeFileSync(values['manifest-out'], result, { flag: 'wx' });
      else process.stdout.write(result);
    } else {
      console.log([result.result, result.reason].filter(Boolean).join(' '));
      console.log(JSON.stringify(result));
    }
  }
} catch (error) {
  process.stderr.write(`kbd-goal-check: ${error.message}\n`);
  process.exitCode = 1;
}
