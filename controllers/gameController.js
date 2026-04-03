const Game = require('../models/game');

exports.listPublished = async (req, res) => {
  try {
    const filter = { status: 'published' };
    if (req.query.category) {
      const Category = require('../models/category');
      const cat = await Category.findOne({ slug: req.query.category, active: true }).lean();
      if (cat) filter.categories = cat._id;
    }
    const games = await Game.find(filter)
      .populate('categories', 'name slug icon')
      .sort({ published_at: -1 })
      .lean();
    res.json(games);
  } catch (err) {
    console.error('listPublished error:', err);
    res.status(500).json({ error: 'Failed to list games' });
  }
};

exports.getById = async (req, res) => {
  try {
    const game = await Game.findById(req.params.id)
      .populate('categories', 'name slug icon')
      .lean();
    if (!game) return res.status(404).json({ error: 'Game not found' });
    res.json(game);
  } catch (err) {
    console.error('getById error:', err);
    res.status(500).json({ error: 'Failed to get game' });
  }
};

// Admin endpoints
exports.adminList = async (req, res) => {
  try {
    const games = await Game.find()
      .populate('categories', 'name slug')
      .sort({ created_at: -1 })
      .lean();
    res.json(games);
  } catch (err) {
    console.error('adminList games error:', err);
    res.status(500).json({ error: 'Failed to list games' });
  }
};

exports.adminUpdate = async (req, res) => {
  try {
    const { status, categories, voice_enabled } = req.body;
    const updateData = {};
    if (status !== undefined) updateData.status = status;
    if (categories !== undefined) updateData.categories = categories;
    if (voice_enabled !== undefined) updateData.voice_enabled = voice_enabled;

    const game = await Game.findByIdAndUpdate(
      req.params.id,
      { $set: updateData },
      { new: true }
    ).populate('categories', 'name slug');
    
    if (!game) return res.status(404).json({ error: 'Game not found' });
    res.json(game);
  } catch (err) {
    console.error('adminUpdate game error:', err);
    res.status(500).json({ error: 'Failed to update game' });
  }
};

exports.adminDelete = async (req, res) => {
  try {
    const game = await Game.findByIdAndDelete(req.params.id);
    if (!game) return res.status(404).json({ error: 'Game not found' });
    res.json({ success: true });
  } catch (err) {
    console.error('adminDelete game error:', err);
    res.status(500).json({ error: 'Failed to delete game' });
  }
};

