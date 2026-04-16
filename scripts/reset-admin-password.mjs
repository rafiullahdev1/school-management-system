/**
 * scripts/reset-admin-password.mjs
 * Run with: node scripts/reset-admin-password.mjs
 *
 * Lists all users and resets the SUPER_ADMIN password.
 */

import { MongoClient } from 'mongodb';
import bcrypt from 'bcryptjs';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/school-management';
const NEW_PASSWORD = 'Admin@1234'; // Change this to whatever you want

async function main() {
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db();
  const users = db.collection('users');

  // List all users
  const allUsers = await users
    .find({}, { projection: { name: 1, email: 1, role: 1, isActive: 1 } })
    .toArray();

  console.log('\n=== All Users ===');
  allUsers.forEach((u) => {
    console.log(`  [${u.role}] ${u.name} — ${u.email} (active: ${u.isActive})`);
  });

  if (allUsers.length === 0) {
    console.log('  No users found in database!');
    await client.close();
    return;
  }

  // Reset SUPER_ADMIN password (or first user if no SUPER_ADMIN)
  const admin = allUsers.find((u) => u.role === 'SUPER_ADMIN') ?? allUsers[0];
  const hash = await bcrypt.hash(NEW_PASSWORD, 12);

  await users.updateOne({ _id: admin._id }, { $set: { passwordHash: hash } });

  console.log(`\n✓ Password reset for: ${admin.email}`);
  console.log(`  New password: ${NEW_PASSWORD}`);
  console.log('\nLogin with the email and password above, then change it.\n');

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
