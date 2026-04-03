/**
 * Extract the canonical user ID from the req.user object set by Firebase auth middleware.
 * The middleware attaches the Mongoose User document, so the Firebase UID lives at user_id.
 */
function getUserId(reqUser) {
  return reqUser.user_id || reqUser.auth_info?.firebase_uid;
}

function getUserDisplayName(reqUser) {
  return reqUser.name || reqUser.auth_info?.email || 'Player';
}

module.exports = { getUserId, getUserDisplayName };
