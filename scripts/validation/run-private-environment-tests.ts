import { spawnSync } from 'node:child_process';
import { privateEnvironmentInputs, loadPrivateMapFixture } from '../../src/test/private-environment-inputs.js';

if (process.env.GREEN_CIRCLE_PRIVATE_ENVIRONMENT_ALLOW_CONTROLLER !== '1') {
  throw new Error('Explicit GREEN_CIRCLE_PRIVATE_ENVIRONMENT_ALLOW_CONTROLLER=1 is required: this suite preserves local controller ON/OFF lifecycle tests.');
}
privateEnvironmentInputs();
for (const name of ['reference', 'current', 'platform'] as const) loadPrivateMapFixture(name);
console.log('PRIVATE ENVIRONMENT suite: explicit exact inputs; controller lifecycle is included.');
const child = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.private.environment.config.ts', ...process.argv.slice(2)], { stdio: 'inherit', windowsHide: true });
if (child.error) throw child.error;
process.exitCode = child.status ?? 1;
