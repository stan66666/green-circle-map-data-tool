import parserConfig from '../../config/map-parser.json' with { type: 'json' };
import { prepareFriendReleaseSeed } from '../../src/modules/maps/services/friend-release-seed-service.js';

const seedRoot = process.argv[2];
if (!seedRoot) throw new Error('缺少朋友版种子目录');

const report = await prepareFriendReleaseSeed({
  seedRoot,
  parserVersion: parserConfig.parserVersion,
  profileSchemaVersion: parserConfig.profileSchemaVersion,
  builtAt: new Date().toISOString(),
});
process.stdout.write(JSON.stringify(report));
