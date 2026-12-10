import { createApp } from './app';
import { seedInitialData } from './db/seed';
import { createStore } from './db/store';

async function main() {
  const store = createStore();
  await store.init();
  await seedInitialData(store);

  const app = createApp(store);
  const port = Number(process.env.PORT) || 3001;

  const server = app.listen(port, () => {
    console.log(`Ajaia Docs server listening on http://localhost:${port} (storage: ${store.driver})`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await store.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
