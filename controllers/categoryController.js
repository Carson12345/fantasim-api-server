const Category = require('../models/category');
const Game = require('../models/game');

// ============================================================
// Admin Routes (adminAuth)
// ============================================================

exports.adminList = async (req, res) => {
  try {
    const filter = {};
    if (req.query.active !== undefined) {
      filter.active = req.query.active === 'true';
    }
    const categories = await Category.find(filter).sort({ sort_order: 1, created_at: -1 }).lean();
    res.json(categories);
  } catch (err) {
    console.error('categoryController.adminList error:', err);
    res.status(500).json({ error: 'Failed to list categories' });
  }
};

exports.adminCreate = async (req, res) => {
  try {
    const { name, slug, description, icon, sort_order, active } = req.body;
    if (!name || !slug) {
      return res.status(400).json({ error: 'name and slug are required' });
    }
    const category = await Category.create({ name, slug, description, icon, sort_order, active });
    res.status(201).json(category);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A category with this slug already exists' });
    }
    console.error('categoryController.adminCreate error:', err);
    res.status(500).json({ error: 'Failed to create category' });
  }
};

exports.adminUpdate = async (req, res) => {
  try {
    const category = await Category.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!category) return res.status(404).json({ error: 'Category not found' });
    res.json(category);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A category with this slug already exists' });
    }
    console.error('categoryController.adminUpdate error:', err);
    res.status(500).json({ error: 'Failed to update category' });
  }
};

exports.adminDelete = async (req, res) => {
  try {
    const category = await Category.findByIdAndDelete(req.params.id);
    if (!category) return res.status(404).json({ error: 'Category not found' });

    await Game.updateMany(
      { categories: req.params.id },
      { $pull: { categories: req.params.id } }
    );

    res.json({ message: 'Category deleted' });
  } catch (err) {
    console.error('categoryController.adminDelete error:', err);
    res.status(500).json({ error: 'Failed to delete category' });
  }
};

// ============================================================
// Public Routes
// ============================================================

exports.listActive = async (req, res) => {
  try {
    const categories = await Category.find({ active: true })
      .sort({ sort_order: 1, created_at: -1 })
      .lean();
    res.json(categories);
  } catch (err) {
    console.error('categoryController.listActive error:', err);
    res.status(500).json({ error: 'Failed to list categories' });
  }
};

exports.getBySlug = async (req, res) => {
  try {
    const category = await Category.findOne({ slug: req.params.slug, active: true }).lean();
    if (!category) return res.status(404).json({ error: 'Category not found' });
    res.json(category);
  } catch (err) {
    console.error('categoryController.getBySlug error:', err);
    res.status(500).json({ error: 'Failed to get category' });
  }
};

exports.listGamesByCategory = async (req, res) => {
  try {
    const category = await Category.findOne({ slug: req.params.slug, active: true }).lean();
    if (!category) return res.status(404).json({ error: 'Category not found' });

    const games = await Game.find({
      status: 'published',
      categories: category._id
    })
      .populate('categories', 'name slug icon')
      .sort({ published_at: -1 })
      .lean();

    res.json({ category, games });
  } catch (err) {
    console.error('categoryController.listGamesByCategory error:', err);
    res.status(500).json({ error: 'Failed to list games by category' });
  }
};
