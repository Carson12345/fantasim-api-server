const login = async (req, res) => {
  try {
    // The adminAuth middleware has already handled authentication and user creation/lookup
    res.json({
      success: true,
      user: req.adminUser,
      message: 'Admin login successful'
    });
  } catch (error) {
    console.error('Admin Login Controller Error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

const getMe = async (req, res) => {
  try {
    res.json({
      success: true,
      user: req.adminUser
    });
  } catch (error) {
    console.error('Get Admin Me Controller Error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

module.exports = {
  login,
  getMe
};
