/**
 * Middleware to authenticate admin API requests via a static API key.
 * Expects: Authorization: Bearer <ADMIN_API_KEY>
 */
const adminApiKeyAuth = (req, res, next) => {
  const apiKey = process.env.ADMIN_API_KEY;
  if (!apiKey) {
    console.error('ADMIN_API_KEY is not configured');
    return res.status(500).json({ error: 'Internal Server Error', message: 'Admin API is not configured' });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Missing Authorization header. Use: Bearer <ADMIN_API_KEY>' });
  }

  const token = authHeader.split(' ')[1];
  if (token !== apiKey) {
    return res.status(403).json({ error: 'Forbidden', message: 'Invalid API key' });
  }

  next();
};

module.exports = adminApiKeyAuth;
