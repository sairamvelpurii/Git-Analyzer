import mongoose from 'mongoose';
import { config } from './config.js';
import { logger } from '../utils/logger.js';

/**
 * Connects Mongoose to MongoDB.
 * Accepts an optional URI override (used by automated tests with mongodb-memory-server).
 */
export async function connectDatabase(uriOverride) {
  const targetUri = uriOverride || config.mongodbUri;

  mongoose.set('strictQuery', true);

  await mongoose.connect(targetUri);
  logger.info('MongoDB connected', {
    host: mongoose.connection.host,
    dbName: mongoose.connection.name,
  });

  return mongoose.connection;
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
