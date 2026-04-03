const admin = require('firebase-admin');
try {
  // Get service account from environment variable
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT environment variable is not defined');
  }
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

  // Initialize Firebase Admin SDK
  // Check if already initialized to avoid errors in hot reload/testing
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    console.log('🔥 Firebase Admin Initialized successfully');
  }
} catch (error) {
  console.error('❌ Firebase Admin Initialization Error:', error);
  // Don't exit process here, allow app to start even if firebase fails (though auth won't work)
  // or throw if it's critical
}

module.exports = admin;
