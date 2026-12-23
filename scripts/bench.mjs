// Runs the local performance probes with NODE_ENV=production, so the numbers match the
// shipped bundle instead of React's development build. The environment has to be set
// before vite-node starts, so the probes run as child processes.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const viteNode = path.join(here, '..', 'node_modules', 'vite-node', 'vite-node.mjs');

for (const probe of ['bench-audit.ts', 'bench-render.tsx']) {
  const result = spawnSync(process.execPath, [viteNode, path.join(here, probe)], {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
