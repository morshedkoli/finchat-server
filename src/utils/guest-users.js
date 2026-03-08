const User = require('../models/User');

function normalizePhone(phone) {
  return String(phone || '').trim();
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function normalizeName(name) {
  return String(name || '').trim();
}

async function findRegisteredByPhone(phone) {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) return null;
  return User.findOne({ phone: normalizedPhone, type: 'registered' });
}

async function findGuestByPhone(phone) {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) return null;
  return User.findOne({ phone: normalizedPhone, type: 'guest' });
}

/**
 * Return a chat target user by phone.
 * Priority: registered user -> existing guest user -> create guest user.
 */
async function findOrCreateGuestByPhone(phone, guestName) {
  const normalizedPhone = normalizePhone(phone);
  const normalizedName = normalizeName(guestName);
  if (!normalizedPhone) {
    throw new Error('Phone number is required');
  }

  let user = await findRegisteredByPhone(normalizedPhone);
  if (user) {
    return { user, createdGuest: false, isGuest: false };
  }

  user = await findGuestByPhone(normalizedPhone);
  if (user) {
    // Backfill missing guest name when provided later.
    if (!user.name && normalizedName) {
      user.name = normalizedName;
      await user.save();
    }
    return { user, createdGuest: false, isGuest: true };
  }

  if (!normalizedName) {
    const err = new Error('Guest name is required');
    err.status = 400;
    throw err;
  }

  user = await User.create({
    name: normalizedName,
    phone: normalizedPhone,
    type: 'guest',
    is_guest: true,
    is_phone_verified: false,
  });

  return { user, createdGuest: true, isGuest: true };
}

module.exports = {
  normalizePhone,
  normalizeEmail,
  normalizeName,
  findRegisteredByPhone,
  findGuestByPhone,
  findOrCreateGuestByPhone,
};
