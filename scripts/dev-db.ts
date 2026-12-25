import EmbeddedPostgres from 'embedded-postgres';

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: '.pgdata',
    user: 'rainycart',
    password: 'rainycart',
    port: 5433,
    persistent: true,
    autoRehydrateSymlinks: true,
  });
  try {
    await pg.initialise();
  } catch (error) {
    console.log('PostgreSQL data directory already initialised.');
  }
  await pg.start();
  try {
    await pg.createDatabase('rainycart');
    console.log('Created database rainycart.');
  } catch {
    console.log('Database rainycart already exists.');
  }
  console.log('Local PostgreSQL is ready on 127.0.0.1:5433');
  const stop = async () => {
    await pg.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  setInterval(() => {}, 1 << 30);
}

main().catch((error) => {
  console.error('Could not start the local PostgreSQL server:', error);
  process.exit(1);
});
