const mongoose = require('mongoose');
const User = require('../models/user');
const Transaction = require('../models/transaction');

/**
 * Deducts credits from a user's account atomically.
 * @param {string} userId - The ID of the user.
 * @param {number} amount - The amount of credits to deduct (positive integer).
 * @param {string} description - Description of the transaction.
 * @param {object} metadata - Additional metadata for the transaction.
 * @returns {Promise<object>} - The result of the transaction.
 * @throws {Error} - If insufficient funds or other error.
 */
async function deductCredits(userId, amount, description, metadata = {}) {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const user = await User.findOne({ user_id: userId }).session(session);

    if (!user) {
      throw new Error('User not found');
    }

    if (user.credits < amount) {
      throw new Error('Insufficient credits');
    }

    user.credits -= amount;
    await user.save({ session });

    const transaction = new Transaction({
      user_id: userId,
      amount: -amount,
      type: 'usage',
      description,
      metadata
    });

    await transaction.save({ session });

    await session.commitTransaction();
    session.endSession();

    return { success: true, newBalance: user.credits, transactionId: transaction._id };
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    throw error;
  }
}

/**
 * Adds credits to a user's account atomically.
 * @param {string} userId - The ID of the user.
 * @param {number} amount - The amount of credits to add (positive integer).
 * @param {string} type - Transaction type (purchase, bonus, refund, adjustment).
 * @param {string} description - Description of the transaction.
 * @param {object} metadata - Additional metadata (e.g., payment provider info).
 * @param {string} currency - Currency code (e.g. 'usd') for purchases.
 * @returns {Promise<object>} - The result of the transaction.
 */
async function addCredits(userId, amount, type, description, metadata = {}, currency = null) {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const user = await User.findOne({ user_id: userId }).session(session);

    if (!user) {
      throw new Error('User not found');
    }

    user.credits += amount;
    await user.save({ session });

    const transactionData = {
      user_id: userId,
      amount: amount,
      type: type || 'purchase',
      description,
      metadata
    };

    if (currency) {
      transactionData.currency = currency;
    }

    const transaction = new Transaction(transactionData);

    await transaction.save({ session });

    await session.commitTransaction();
    session.endSession();

    return { success: true, newBalance: user.credits, transactionId: transaction._id };
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    throw error;
  }
}

module.exports = {
  deductCredits,
  addCredits
};
