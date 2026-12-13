const mongoose = require('mongoose');

let listenersRegistered = false;

/**
 * Connect to MongoDB Atlas using Mongoose ODM.
 * Handles connection events, reconnection logging, and graceful shutdown.
 */
const connectDB = async () => {
  const uri = process.env.MONGODB_URI;

  if (!uri || uri === 'your_mongodb_atlas_connection_string') {
    throw new Error(
      'MONGODB_URI is missing or still set to the placeholder value in backend/.env. ' +
      'Please provide a valid MongoDB Atlas connection string.'
    );
  }

  if (!listenersRegistered) {
    mongoose.connection.on('connected', () => {
      console.log(`[MongoDB Atlas] Connected to host: ${mongoose.connection.host}`);
    });

    mongoose.connection.on('reconnected', () => {
      console.log('[MongoDB Atlas] Reconnected to cluster.');
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('[MongoDB Atlas] Connection lost / disconnected.');
    });

    mongoose.connection.on('error', (err) => {
      console.error('[MongoDB Atlas] Connection error:', err.message);
    });

    listenersRegistered = true;
  }

  const conn = await mongoose.connect(uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });

  return conn;
};

/**
 * Gracefully close the MongoDB connection on process termination.
 */
const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
    console.log('[MongoDB Atlas] Connection closed gracefully.');
  }
};

module.exports = { connectDB, disconnectDB };
