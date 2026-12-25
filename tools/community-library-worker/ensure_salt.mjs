import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const wrangler = (args, input) => spawnSync('npx', ['wrangler', 'secret', ...args], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });

const listed = wrangler(['list', '--format', 'json']);
if (listed.status !== 0) process.exit(1);
const names = JSON.parse(listed.stdout.slice(listed.stdout.indexOf('['))).map((x) => x.name);
if (names.includes('INSTALL_SALT')) {
  console.log('INSTALL_SALT: đã có, giữ nguyên');
} else {
  const saved = wrangler(['put', 'INSTALL_SALT'], randomBytes(32).toString('hex'));
  if (saved.status !== 0) process.exit(1);
  console.log('INSTALL_SALT: đã tạo');
}
