import mongoose from 'mongoose';
import { config } from './config.js';
import { logger } from '../utils/logger.js';

/**
 * Connects Mongoose to MongoDB (local MongoDB in dev or MongoDB Atlas in production).
 * Accepts an optional URI override (used by automated tests with mongodb-memory-server).
 */
export async function connectDatabase(uriOverride) {
  const targetUri = uriOverride || config.mongodbUri;

  mongoose.set('strictQuery', true);

  try {
    await mongoose.connect(targetUri, {
      serverSelectionTimeoutMS: 10000,
    });
    logger.info('MongoDB connected', {
      host: mongoose.connection.host,
      dbName: mongoose.connection.name,
    });
    return mongoose.connection;
  } catch (err) {
    logger.error('Failed to connect to MongoDB', {
      message: err.message,
      hint: 'Verify MONGODB_URI and MongoDB Atlas Network Access settings.',
    });
    throw new Error(
      `MongoDB connection failed (${err.message}). Verify MONGODB_URI and database network access.`,
    );
  }
}

/**
 * Gracefully closes the active MongoDB connection when the server shuts down.
 */
export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}
