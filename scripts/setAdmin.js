const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { connectDB, closeDB } = require('../db/db');
const { runMigrations } = require('../db/migrate');
const { ensureAdminRecord } = require('../db/seed');
const User = require('../model/userModel');

async function run() {
    const emailArg = process.argv[2] || process.env.ADMIN_EMAIL;
    if (!emailArg) {
        console.error('Usage: npm run set-admin -- <user-email>');
        process.exit(1);
    }

    const email = emailArg.toLowerCase().trim();
    await connectDB();
    await runMigrations();

    const user = await User.setRoleByEmail(email, 'admin');

    if (!user) {
        console.error(`No user found with email: ${email}`);
        process.exitCode = 1;
    } else {
        await ensureAdminRecord(user);
        console.log(`Updated ${user.name} (${user.email}) to role: ${user.role}`);
    }

    await closeDB();
}

run().catch((err) => {
    console.error('Failed to set admin:', err.message);
    process.exit(1);
});
