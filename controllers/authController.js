const User = require('../models/user');

const login = async (req, res) => {
  try {
    // Update last login time
    await User.findByIdAndUpdate(req.user._id, { 
      last_login_at: new Date() 
    });

    res.json({
      success: true,
      user: req.user,
      message: 'User logged in and synced successfully'
    });
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Server Error',
      message: error.message 
    });
  }
};

const logout = (req, res) => {
  // Since we use stateless JWTs, the client handles the actual logout 
  // by discarding the token. This endpoint can be used for any 
  // server-side cleanup or logging if needed in the future.
  
  res.json({
    success: true,
    message: 'Logged out successfully'
  });
};

const getMe = (req, res) => {
  res.json({
    success: true,
    user: req.user
  });
};

module.exports = {
  login,
  logout,
  getMe
};

