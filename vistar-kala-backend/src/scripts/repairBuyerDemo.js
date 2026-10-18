const path = require('path');
const { sequelize, User, BuyerProfile } = require('../models');
const bcrypt = require('bcryptjs');

const TARGET_PHONE = '8888888888';
const TARGET_USER_ID = '519cc61d-d2be-413b-bc9e-7c6cb3e9f66f';
const EXPECTED_PASSWORD = process.env.DEMO_BUYER_PASSWORD;
if (!EXPECTED_PASSWORD) {
  throw new Error('DEMO_BUYER_PASSWORD is not configured.');
}
if (!EXPECTED_PASSWORD) {
  throw new Error('DEMO_BUYER_PASSWORD is not configured.');
}
// Safety Guard 1: Canonical Database Path Verification
const EXPECTED_DB_PATH = path.resolve(__dirname, '..', '..', 'data', 'vistarkala.sqlite').toLowerCase();

async function repairBuyerDemo() {
  console.log('=== TARGETED REPAIR: BUYER DEMO CREDENTIALS & PROFILE ===\n');

  // Verify resolved storage path before any connection or write
  const resolvedStorage = path.resolve(sequelize.options.storage || '').toLowerCase();
  console.log(`Target database:   ${EXPECTED_DB_PATH}`);
  console.log(`Resolved database: ${resolvedStorage}`);

  if (resolvedStorage !== EXPECTED_DB_PATH) {
    throw new Error(
      `[SAFETY ABORT] Database path mismatch!\n` +
      `  Expected: ${EXPECTED_DB_PATH}\n` +
      `  Resolved: ${resolvedStorage}\n` +
      `Aborting repair to prevent writing to unintended database.`
    );
  }

  await sequelize.authenticate();
  console.log('✓ Database connection authenticated.');

  await sequelize.transaction(async (t) => {
    // Safety Guard 2: Strict identity, role, and ID validation
    const user = await User.findOne({
      where: { phone: TARGET_PHONE },
      transaction: t,
    });

    if (!user) {
      throw new Error(`[SAFETY ABORT] User with phone ${TARGET_PHONE} not found.`);
    }
    if (user.id !== TARGET_USER_ID) {
      throw new Error(`[SAFETY ABORT] User ID mismatch! Expected ${TARGET_USER_ID}, found ${user.id}.`);
    }
    if (user.role !== 'buyer') {
      throw new Error(`[SAFETY ABORT] User role mismatch! Expected 'buyer', found '${user.role}'.`);
    }

    console.log(`✓ Safety identity checks passed for user "${user.name}" (${user.id})`);

    // Safety Guard 3: Compute valid bcrypt hash with work factor 12
    const newHash = await bcrypt.hash(EXPECTED_PASSWORD, 12);
    user.passwordHash = newHash;
    await user.save({ transaction: t });
    console.log(`✓ Updated passwordHash for ${TARGET_PHONE} using bcrypt(12)`);

    // Safety Guard 4: Create BuyerProfile ONLY if missing; never overwrite existing
    const existingProfile = await BuyerProfile.findOne({
      where: { userId: user.id },
      transaction: t,
    });

    if (!existingProfile) {
      const profile = await BuyerProfile.create({
        userId: user.id,
        companyName: 'Demo B2B Buyer Org',
        buyerType: 'retailer',
        location: 'National Capital Region, India',
      }, { transaction: t });
      console.log(`✓ Created missing BuyerProfile (ID: ${profile.id}) with companyName and buyerType`);
    } else {
      console.log(`ℹ BuyerProfile already exists (ID: ${existingProfile.id}); left unmodified.`);
    }
  });

  // Post-transaction verification (labeled strictly as password-hash verification)
  const verifiedUser = await User.findByPk(TARGET_USER_ID, {
    include: [{ model: BuyerProfile, as: 'buyerProfile' }],
  });
  const isMatch = await bcrypt.compare(EXPECTED_PASSWORD, verifiedUser.passwordHash);

  console.log('\n--- POST-REPAIR DATABASE VERIFICATION ---');
  console.log(`Password-hash verification test ('${EXPECTED_PASSWORD}'):`, isMatch ? 'VALID (Matches bcrypt hash)' : 'FAILED (Hash mismatch)');
  console.log('BuyerProfile linked in database:', !!verifiedUser.buyerProfile);
  console.log('=== REPAIR COMPLETED SAFELY ===');
}

module.exports = repairBuyerDemo;

if (require.main === module) {
  repairBuyerDemo()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err.message || err);
      process.exit(1);
    });
}
