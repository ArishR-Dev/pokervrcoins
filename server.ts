import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function main() {
  const isDevCommand = process.env.npm_lifecycle_event === 'dev';
  const builtEntry = path.resolve(process.cwd(), 'dist-server', 'bootstrap.mjs');
  const preferBuiltBundle =
    !isDevCommand &&
    fs.existsSync(builtEntry) &&
    (process.env.NODE_ENV === 'production' ||
      process.env.npm_lifecycle_event === 'start' ||
      Boolean(process.env.RENDER) ||
      Boolean(process.env.RAILWAY_ENVIRONMENT) ||
      Boolean(process.env.FLY_APP_NAME) ||
      process.env.DISABLE_HMR !== 'true');

  if (preferBuiltBundle) {
    const { startServer } = await import(pathToFileURL(builtEntry).href);
    await startServer();
    return;
  }

  try {
    const tsxApi = await import('tsx/esm/api');
    if (typeof tsxApi.register === 'function') {
      tsxApi.register();
    }
  } catch {
    // Already running inside tsx or native loader
  }

  const { startServer } = await import('./server/bootstrap.ts');
  await startServer();
}

main().catch((err) => {
  console.error('Failed to start CHIPORA server:', err);
  process.exit(1);
});
