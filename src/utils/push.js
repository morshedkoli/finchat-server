const admin = require('firebase-admin');
const Device = require('../models/Device');

// Initialize Firebase Admin SDK
// Place your service account key file at server/firebase-service-account.json
// or set the GOOGLE_APPLICATION_CREDENTIALS environment variable.
let firebaseInitialized = false;

function initFirebase() {
  if (firebaseInitialized) return;
  try {
    const serviceAccountPath =
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      require('path').resolve(__dirname, '../../firebase-service-account.json');

    const fs = require('fs');
    if (!fs.existsSync(serviceAccountPath)) {
      console.warn(
        'Firebase service account not found at',
        serviceAccountPath,
        '— push notifications disabled'
      );
      return;
    }

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccountPath),
    });
    firebaseInitialized = true;
    console.log('Firebase Admin SDK initialized for push notifications');
  } catch (err) {
    console.warn('Firebase Admin init failed:', err.message);
  }
}

// Initialize on module load
initFirebase();

/**
 * Send a push notification to a specific user.
 *
 * @param {string} userId - The recipient's user ID
 * @param {object} notification - { title, body }
 * @param {object} [data] - Additional data payload (all string values)
 */
async function sendPushToUser(userId, notification, data = {}) {
  if (!firebaseInitialized) return;

  try {
    const devices = await Device.find({ user_id: userId }).lean();
    if (!devices.length) return;

    // Ensure all data values are strings (FCM requirement)
    const stringData = {};
    for (const [key, value] of Object.entries(data)) {
      stringData[key] = String(value);
    }

    const tokens = devices.map((d) => d.fcm_token);

    const message = {
      notification: {
        title: notification.title,
        body: notification.body,
      },
      data: stringData,
      android: {
        priority: 'high',
        notification: {
          channelId: 'finchat_messages',
          sound: 'default',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            badge: 1,
          },
        },
      },
    };

    const response = await admin.messaging().sendEachForMulticast({
      tokens,
      ...message,
    });

    // Clean up invalid tokens
    if (response.failureCount > 0) {
      const invalidTokens = [];
      response.responses.forEach((resp, idx) => {
        if (!resp.success) {
          const code = resp.error?.code;
          if (
            code === 'messaging/invalid-registration-token' ||
            code === 'messaging/registration-token-not-registered'
          ) {
            invalidTokens.push(tokens[idx]);
          }
        }
      });
      if (invalidTokens.length > 0) {
        await Device.deleteMany({
          user_id: userId,
          fcm_token: { $in: invalidTokens },
        });
        console.log(`Removed ${invalidTokens.length} invalid FCM tokens for user ${userId}`);
      }
    }
  } catch (err) {
    console.error('Push notification failed:', err.message);
  }
}

function isFirebaseInitialized() {
  return firebaseInitialized;
}

module.exports = { sendPushToUser, isFirebaseInitialized };
