const admin = require('../config/firebase');
const AdminUser = require('../models/adminUser');

/**
 * Middleware to verify Firebase ID Token for Admin users
 * Enforces @docentta.ai domain restriction
 * Checks/Creates AdminUser in the admin database
 */
const adminAuth = async (req, res, next) => {
  try {
    // 1. Get Token
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ 
        error: 'Unauthorized', 
        message: 'No token provided' 
      });
    }

    const token = authHeader.split(' ')[1];

    // 2. Verify Firebase Token
    const decodedToken = await admin.auth().verifyIdToken(token);

    // 3. Domain Restriction Check
    if (!decodedToken.email || !decodedToken.email.endsWith('@docentta.ai')) {
      console.warn(`Access denied for non-docentta email: ${decodedToken.email}`);
      return res.status(403).json({ 
        error: 'Forbidden', 
        message: 'Access restricted to @docentta.ai domain only' 
      });
    }

    // 4. Find or Create Admin User in Admin DB
    let adminUser = await AdminUser.findOne({ 'auth_info.firebase_uid': decodedToken.uid });

    if (!adminUser) {
      console.log(`Creating new Admin User for UID: ${decodedToken.uid} (${decodedToken.email})`);
      
      try {
        const newAdminData = {
          user_id: decodedToken.uid,
          name: decodedToken.name || decodedToken.email.split('@')[0],
          role: 'admin', // Default role
          auth_info: {
            firebase_uid: decodedToken.uid,
            email: decodedToken.email,
            email_verified: decodedToken.email_verified,
            providers: [decodedToken.firebase.sign_in_provider],
            photo_url: decodedToken.picture,
            last_login_at: new Date()
          }
        };

        adminUser = await AdminUser.create(newAdminData);
      } catch (createError) {
        // Handle race condition
        if (createError.code === 11000) {
          adminUser = await AdminUser.findOne({ 'auth_info.firebase_uid': decodedToken.uid });
        } else {
          console.error('Error creating admin user:', createError);
          throw createError;
        }
      }
    } else {
      // Update last login
      // We can do this async without waiting
      AdminUser.updateOne(
        { _id: adminUser._id },
        { $set: { 'auth_info.last_login_at': new Date() } }
      ).exec();
    }

    // 5. Attach to request
    req.adminUser = adminUser;
    req.firebaseUser = decodedToken;
    
    next();

  } catch (error) {
    console.error('Admin Auth Middleware Error:', error);
    
    if (error.code === 'auth/id-token-expired') {
      return res.status(401).json({ error: 'Unauthorized', message: 'Token expired' });
    }
    
    return res.status(401).json({ error: 'Unauthorized', message: 'Invalid token' });
  }
};

module.exports = adminAuth;
