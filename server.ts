async function main() {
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
