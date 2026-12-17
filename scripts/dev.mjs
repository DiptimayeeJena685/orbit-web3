import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const argument = (names, fallback) => {
  const index = args.findIndex(value => names.includes(value));
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
// Adapt the preview runner's standard flags to the Next.js CLI.
const hostname = argument(['--host', '--hostname'], '127.0.0.1');
const port = argument(['--port', '-p'], process.env.PORT || '3000');
const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--hostname', hostname, '--port', port], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', code => process.exit(code ?? 0));
