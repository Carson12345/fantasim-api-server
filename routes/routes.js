const express = require('express');
const router = express.Router();
const multer = require('multer');

// Middleware
const firebaseAuth = require('../middleware/firebase_auth');

// Controllers
const authController = require('../controllers/authController');
const userController = require('../controllers/userController');
const experimentController = require('../controllers/experimentController');
const livingBeingsController = require('../controllers/livingBeingsController');
const gameController = require('../controllers/gameController');
const dashboardController = require('../controllers/dashboardController');
const gameRunController = require('../controllers/gameRunController');
const featureWishController = require('../controllers/featureWishController');
const creditsController = require('../controllers/creditsController');
const characterController = require('../controllers/characterController');
const characterSnapshotController = require('../controllers/characterSnapshotController');
const categoryController = require('../controllers/categoryController');
// ==============================================================================
// Configuration
// ==============================================================================

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedMimeTypes = [
        'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/wave', 'audio/x-wav', 'audio/ogg', 'audio/webm',
        'audio/mp4', 'audio/x-m4a', 'audio/aac',
        'application/pdf', 'text/plain',
        'image/jpeg', 'image/png', 'image/webp', 'image/gif'
    ];
    if (allowedMimeTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Supported formats: Audio, PDF, Text, Image'));
    }
  }
});

// Admin Auth Middleware & Controller
const adminAuth = require('../middleware/adminAuth');
const adminAuthController = require('../controllers/adminAuthController');

// Admin API Key Middleware & Controller
const adminApiKeyAuth = require('../middleware/adminApiKeyAuth');
const adminApiController = require('../controllers/adminApiController');

// ==============================================================================
// Admin Routes (New DB & Auth Check)
// ==============================================================================
router.post('/admin/auth/login', adminAuth, adminAuthController.login);
router.get('/admin/auth/me', adminAuth, adminAuthController.getMe);

// ==============================================================================
// Admin API Routes (API Key Auth)
// ==============================================================================
router.get('/admin-api/help', adminApiKeyAuth, adminApiController.help);
router.get('/admin-api/games', adminApiKeyAuth, adminApiController.getAllGames);
router.get('/admin-api/games/:game_id/runs', adminApiKeyAuth, adminApiController.getGameRuns);
router.get('/admin-api/runs/:run_id/details', adminApiKeyAuth, adminApiController.getRunDetails);
router.post('/admin-api/character-snapshots/generate', adminApiKeyAuth, characterSnapshotController.generateSnapshots);


// ==============================================================================
// Admin Category Routes (Firebase Admin Auth)
// ==============================================================================
router.get('/admin/categories', adminAuth, categoryController.adminList);
router.post('/admin/categories', adminAuth, categoryController.adminCreate);
router.put('/admin/categories/:id', adminAuth, categoryController.adminUpdate);
router.delete('/admin/categories/:id', adminAuth, categoryController.adminDelete);

// ==============================================================================
// Admin Game Routes (Firebase Admin Auth)
// ==============================================================================
router.get('/admin/games', adminAuth, gameController.adminList);
router.put('/admin/games/:id', adminAuth, gameController.adminUpdate);
router.delete('/admin/games/:id', adminAuth, gameController.adminDelete);

// ==============================================================================
// User Routes
// ==============================================================================

router.get('/users', firebaseAuth, userController.getAllUsers);
router.get('/users/me', firebaseAuth, userController.getMe);
router.get('/users/:user_id', firebaseAuth, userController.getUserById);
router.post('/users', firebaseAuth, userController.createUser);
router.put('/users/:user_id', firebaseAuth, userController.updateUser);
router.delete('/users/:user_id', firebaseAuth, userController.deleteUser);


// ==============================================================================
// Auth Routes
// ==============================================================================

router.post('/auth/login', firebaseAuth, authController.login);
router.post('/auth/logout', firebaseAuth, authController.logout);
router.get('/auth/me', firebaseAuth, authController.getMe);

// ==============================================================================
// Experiment Routes (optional auth for tracking credits if logged in)
// ==============================================================================

const optionalFirebaseAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return firebaseAuth(req, res, next);
  }
  next();
};

router.get('/features', experimentController.getFeatures);
router.post('/experiments/transcribe', upload.single('audio'), experimentController.transcribe);
router.post('/experiments/tts', optionalFirebaseAuth, experimentController.tts);
router.post('/experiments/chat', optionalFirebaseAuth, experimentController.chat);

// Living Beings experiment - Require Auth for Credits
router.post('/experiments/generate-character', firebaseAuth, upload.single('image'), livingBeingsController.generateCharacter);
router.post('/experiments/place-character', firebaseAuth, upload.single('image'), livingBeingsController.placeCharacter);

// ==============================================================================
// Category Routes (public)
// ==============================================================================
router.get('/categories', categoryController.listActive);
router.get('/categories/:slug', categoryController.getBySlug);
router.get('/categories/:slug/games', categoryController.listGamesByCategory);

// ==============================================================================
// Game Routes (public)
// ==============================================================================

router.get('/games', gameController.listPublished);
router.get('/games/:id', gameController.getById);

// ==============================================================================
// Dashboard Routes (auth required)
// ==============================================================================

router.post('/dashboard/games', firebaseAuth, dashboardController.createDraft);
router.get('/dashboard/games', firebaseAuth, dashboardController.listMyGames);
router.get('/dashboard/games/:id', firebaseAuth, dashboardController.getGame);
router.put('/dashboard/games/:id', firebaseAuth, dashboardController.updateGame);
router.post('/dashboard/games/:id/publish', firebaseAuth, dashboardController.publishGame);
router.post('/dashboard/games/:id/unpublish', firebaseAuth, dashboardController.unpublishGame);
router.post('/dashboard/games/:id/archive', firebaseAuth, dashboardController.archiveGame);
router.post('/dashboard/games/:id/duplicate', firebaseAuth, dashboardController.duplicateGame);
router.post('/dashboard/games/:id/upload', firebaseAuth, upload.single('image'), dashboardController.uploadImage);
router.post('/dashboard/games/:id/generate-image', firebaseAuth, dashboardController.generateCoverImage);
router.post('/dashboard/games/:id/suggest', firebaseAuth, dashboardController.suggestField);

// ==============================================================================
// Game Run Routes (auth required)
// ==============================================================================

router.post('/game-runs', firebaseAuth, gameRunController.create);
router.get('/game-runs/mine', firebaseAuth, gameRunController.listMine);
router.get('/game-runs/active', firebaseAuth, gameRunController.listActive);
router.post('/game-runs/join', firebaseAuth, gameRunController.join);
router.get('/game-runs/:id', firebaseAuth, gameRunController.getById);
router.post('/game-runs/:id/join', firebaseAuth, gameRunController.joinById);
router.post('/game-runs/:id/start', firebaseAuth, gameRunController.start);
router.post('/game-runs/:id/abandon', firebaseAuth, gameRunController.abandon);
router.get('/game-runs/:id/messages', firebaseAuth, gameRunController.getMessages);
router.post('/game-runs/:id/messages', firebaseAuth, gameRunController.submitMessage);

// ==============================================================================
// Character Routes (auth required)
// ==============================================================================

router.post('/characters', firebaseAuth, characterController.create);
router.get('/characters', firebaseAuth, characterController.listMine);
router.post('/characters/upload-image', firebaseAuth, upload.single('image'), characterController.uploadImage);
router.get('/characters/:id', firebaseAuth, characterController.getOne);
router.put('/characters/:id', firebaseAuth, characterController.update);
router.delete('/characters/:id', firebaseAuth, characterController.remove);
router.post('/characters/:id/regenerate-image', firebaseAuth, characterController.regenerateImage);
router.post('/characters/:id/suggest-prompt', firebaseAuth, characterController.suggestImagePrompt);
router.post('/characters/:id/accept-image', firebaseAuth, characterController.acceptPreviewImage);
router.post('/characters/:id/upload-image', firebaseAuth, upload.single('image'), characterController.uploadImage);

// ==============================================================================
// Character Life Simulation Routes (public)
// ==============================================================================

router.get('/character-life', characterSnapshotController.listPublicCharacters);
router.get('/character-life/:characterId', characterSnapshotController.getCharacterPublic);
router.get('/character-life/:characterId/snapshots', characterSnapshotController.getSnapshots);
router.get('/character-life/:characterId/snapshot-dates', characterSnapshotController.getSnapshotDates);

// ==============================================================================
// Feature Wishlist Routes
// ==============================================================================

router.get('/feature-wishes', featureWishController.list);
router.post('/feature-wishes', firebaseAuth, featureWishController.create);
router.post('/feature-wishes/:id/vote', firebaseAuth, featureWishController.vote);

// ==============================================================================
// Credits Routes
// ==============================================================================

router.get('/credits/history', firebaseAuth, creditsController.getHistory);
router.post('/credits/payment-intent', firebaseAuth, creditsController.createPaymentIntent);
router.post('/credits/confirm-payment', firebaseAuth, creditsController.confirmPayment);

// Webhooks (no auth middleware, signature verification inside controller)
router.post('/webhooks/stripe', creditsController.handleStripeWebhook);

// Error handling middleware for multer
router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Bad Request', message: 'File size must be less than 25MB' });
    }
    return res.status(400).json({ error: 'Bad Request', message: error.message });
  } else if (error) {
    return res.status(400).json({ error: 'Bad Request', message: error.message });
  }
  next();
});

module.exports = router;
