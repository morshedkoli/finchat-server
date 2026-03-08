const mongoose = require('mongoose');
const config = require('./config');
const User = require('./models/User');

async function reconcileUserIndexes() {
  let indexes = [];

  try {
    indexes = await User.collection.indexes();
  } catch (error) {
    // Fresh databases do not have the users collection yet.
    if (error?.codeName === 'NamespaceNotFound' || error?.code === 26) {
      await User.syncIndexes();
      return;
    }

    throw error;
  }

  for (const idx of indexes) {
    if (idx.name === '_id_') continue;

    const isLegacyEmail = idx.key?.email === 1;
    const isLegacyPhone = idx.key?.phone === 1;
    const isAnyGoogleIndex = idx.key?.google_id === 1;

    if (isLegacyEmail || isLegacyPhone || isAnyGoogleIndex) {
      await User.collection.dropIndex(idx.name);
    }
  }

  // Remove unusable identity values before recreating unique sparse indexes.
  await User.collection.updateMany(
    {
      $or: [
        { email: null },
        { email: '' },
        { phone: null },
        { phone: '' },
        { google_id: { $exists: true } },
      ],
    },
    {
      $unset: { email: '', phone: '', google_id: '' },
    }
  );

  await User.syncIndexes();
}

async function connectDB() {
  await mongoose.connect(config.mongo.uri);
  await reconcileUserIndexes();
  console.log('MongoDB connected');
}

module.exports = connectDB;
