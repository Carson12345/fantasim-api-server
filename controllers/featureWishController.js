const FeatureWish = require('../models/feature_wish');

exports.list = async (req, res) => {
  try {
    const wishes = await FeatureWish.find()
      .sort({ created_at: -1 })
      .limit(50)
      .lean();
    res.json(wishes);
  } catch (err) {
    console.error('featureWish list error:', err);
    res.status(500).json({ error: 'Failed to list feature wishes' });
  }
};

exports.create = async (req, res) => {
  try {
    const { title, description } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Title is required' });
    }

    const displayName = req.user.name || 'Anonymous';

    const wish = await FeatureWish.create({
      title: title.trim(),
      description: description?.trim() || '',
      submitted_by: {
        user_id: req.user._id,
        display_name: displayName
      },
      vote_count: 1,
      voters: [req.user._id]
    });

    res.status(201).json(wish);
  } catch (err) {
    console.error('featureWish create error:', err);
    res.status(500).json({ error: 'Failed to create feature wish' });
  }
};

exports.vote = async (req, res) => {
  try {
    const wish = await FeatureWish.findById(req.params.id);
    if (!wish) return res.status(404).json({ error: 'Feature wish not found' });

    const userId = req.user._id;
    const alreadyVoted = wish.voters.some(v => v.equals(userId));

    if (alreadyVoted) {
      wish.voters.pull(userId);
      wish.vote_count = wish.voters.length;
    } else {
      wish.voters.push(userId);
      wish.vote_count = wish.voters.length;
    }

    await wish.save();
    res.json(wish);
  } catch (err) {
    console.error('featureWish vote error:', err);
    res.status(500).json({ error: 'Failed to vote' });
  }
};
