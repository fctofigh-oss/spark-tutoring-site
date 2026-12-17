// Local dev runner: builds the site, applies DB migrations, starts `wrangler dev`.
// Windows can't open SQLite files on paths over 260 chars, so when this project
// lives in a deeply nested folder the local database is kept in the temp folder.
import { spawnSync, spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(path.dirname(fileURLToPath(import.meta.url)));

const persist = process.cwd().length > 110
  ? path.join(os.tmpdir(), 'spark-tutoring-dev-state')
  : path.join(process.cwd(), '.wrangler', 'state');
const port = process.env.PORT || '8787';
const run = (args) => spawnSync('npx', args, { stdio: 'inherit', shell: true });

if (spawnSync(process.execPath, ['build.mjs'], { stdio: 'inherit' }).status !== 0) process.exit(1);
run(['wrangler', 'd1', 'migrations', 'apply', 'spark-bookings', '--local', '--persist-to', `"${persist}"`]);
const watch = process.argv.includes('--watch');
if (watch) spawn(process.execPath, ['build.mjs', '--watch'], { stdio: 'inherit' });
const dev = spawn('npx', ['wrangler', 'dev', '--port', port, '--persist-to', `"${persist}"`, '--ip', '127.0.0.1'], { stdio: 'inherit', shell: true });
dev.on('exit', (code) => process.exit(code ?? 0));
