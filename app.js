const env = require('./config/env');
const { connectDB } = require('./db/db');
const { runMigrations } = require('./db/migrate');
const { seedInitialData } = require('./db/seed');
const { createApp } = require('./createApp');

const app = createApp();

connectDB()
    .then(async () => {
        console.log('Neon PostgreSQL connected');
        await runMigrations();
        await seedInitialData();
        app.listen(env.port, () => {
            console.log(`Server running on port ${env.port}`);
        });
    })
    .catch((error) => {
        console.error('PostgreSQL startup failed:', error.message);
        process.exit(1);
    });
