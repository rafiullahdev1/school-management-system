/**
 * scripts/seed-admin.js
 *
 * Creates a SUPER_ADMIN user for local development.
 * Run once: node scripts/seed-admin.js
 *
 * Requires MONGODB_URI in .env.local (loaded via --env-file flag or dotenv).
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// ── Config ────────────────────────────────────────────────────────────────────

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/school-management';

const ADMIN = {
  name: 'Super Admin',
  email: 'admin@school.com',
  password: 'Admin@1234',
  role: 'SUPER_ADMIN',
};

// ── Inline User schema (avoids ESM/alias issues in a plain CJS script) ────────

const UserSchema = new mongoose.Schema(
  {
    name: String,
    email: { type: String, unique: true, lowercase: true },
    passwordHash: { type: String, select: false },
    role: String,
    schoolId: { type: mongoose.Schema.Types.ObjectId, default: null },
    isActive: { type: Boolean, default: true },
    lastLogin: { type: Date, default: null },
  },
  { timestamps: true }
);

const User = mongoose.models.User || mongoose.model('User', UserSchema);

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('Connecting to MongoDB:', MONGODB_URI);
  await mongoose.connect(MONGODB_URI);

  const existing = await User.findOne({ email: ADMIN.email });
  if (existing) {
    console.log(`\nUser already exists: ${ADMIN.email}`);
    console.log('If you forgot the password, delete the user from MongoDB and run again.');
    await mongoose.disconnect();
    return;
  }

  const passwordHash = await bcrypt.hash(ADMIN.password, 12);
  await User.create({
    name: ADMIN.name,
    email: ADMIN.email,
    passwordHash,
    role: ADMIN.role,
  });

  console.log('\n✓ Admin user created successfully!\n');
  console.log('  Email   :', ADMIN.email);
  console.log('  Password:', ADMIN.password);
  console.log('  Role    :', ADMIN.role);
  console.log('\nLogin at http://localhost:3000/auth/login\n');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
