const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    console.log('🔄 Connecting to MongoDB...');
    console.log(`📍 MongoDB URI: ${process.env.MONGODB_URI ? 'Configured' : 'Missing'}`);
    
    const conn = await mongoose.connect(process.env.MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });

    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
    console.log(`📊 Database: ${conn.connection.name}`);
    console.log(`🔌 Connection state: ${conn.connection.readyState}`);
  } catch (error) {
    console.error('❌ Error connecting to MongoDB:', {
      error: error.message,
      stack: error.stack,
      mongoUri: process.env.MONGODB_URI ? 'Configured' : 'Missing',
      timestamp: new Date().toISOString()
    });
    process.exit(1);
  }
};

module.exports = connectDB; 