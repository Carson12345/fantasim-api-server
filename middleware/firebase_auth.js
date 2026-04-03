const admin = require('../config/firebase');
const User = require('../models/user');

/**
 * Middleware to verify Firebase ID Token and populate req.user
 * with both Firebase data (req.user.firebase) and MongoDB data (req.user)
 */
const verify_token = async (req, res, next) => {
  try {
    const auth_header = req.headers.authorization;

    if (!auth_header || !auth_header.startsWith('Bearer ')) {
      return res.status(401).json({ 
        error: 'Unauthorized', 
        message: 'No token provided' 
      });
    }

    const token = auth_header.split(' ')[1];

    // 1. Verify Firebase Token
    const decoded_token = await admin.auth().verifyIdToken(token);

    // 2. Check if user exists in MongoDB
    // Updated to check auth_info.firebase_uid based on new schema
    let user = await User.findOne({ 'auth_info.firebase_uid': decoded_token.uid });

    // 3. If user doesn't exist in MongoDB, create them (Sync)
    if (!user) {
      console.log(`Creating new MongoDB user for Firebase UID: ${decoded_token.uid}`);

      const signup_merchant_id = req.body.merchant_id || req.query.merchant_id || null;
      console.log('Signup merchant ID:', signup_merchant_id);

      const newUserData = {
        user_id: decoded_token.uid, // Using Firebase UID as user_id
        name: decoded_token.name || 'Anonymous',
        role: 'user', // Default role
        auth_info: {
          firebase_uid: decoded_token.uid,
          email: decoded_token.email,
          email_verified: decoded_token.email_verified,
          providers: [decoded_token.firebase.sign_in_provider],
          photo_url: decoded_token.picture,
          last_login_at: new Date()
        },
        signup_merchant_id: signup_merchant_id
      };

      try {
        user = await User.create(newUserData);
      } catch (createError) {
        // Handle race condition if parallel requests try to create user
        if (createError.code === 11000) {
          user = await User.findOne({ 'auth_info.firebase_uid': decoded_token.uid });
        } else {
          throw createError;
        }
      }
    } else {
      // Optional: Update last login
      // user.auth_info.last_login_at = new Date();
      // await user.save();
    }

    // 4. Attach to req.user
    req.user = user;
    req.user.firebase = decoded_token;

    next();
  } catch (error) {
    console.error('Auth Middleware Error:', error);
    
    if (error.code === 'auth/id-token-expired') {
      return res.status(401).json({ error: 'Unauthorized', message: 'Token expired' });
    }
    
    return res.status(401).json({ error: 'Unauthorized', message: 'Invalid token' });
  }
};

module.exports = verify_token;
