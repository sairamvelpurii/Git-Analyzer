import mongoose from 'mongoose';
import { INDEXING_STATUSES } from '../utils/constants.js';

/**
 * Repository Schema (`repositories` collection)
 *
 * Tracks GitHub repositories connected by a user along with indexing telemetry.
 * Every query MUST include `userId` to prevent cross-tenant repository access.
 */
const repositorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    githubId: {
      type: Number,
      required: true,
      min: 1,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      match: /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    owner: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    defaultBranch: {
      type: String,
      required: true,
      default: 'main',
    },
    indexedBranches: {
      type: [String],
      default: [],
    },
    autoPublishPrReviews: {
      type: Boolean,
      default: false,
    },
    language: {
      type: String,
      default: null,
    },
    languages: {
      type: [String],
      default: [],
    },
    isPrivate: {
      type: Boolean,
      required: true,
      default: false,
    },
    installationId: {
      type: Number,
      required: true,
      min: 1,
    },
    indexingStatus: {
      type: String,
      enum: INDEXING_STATUSES,
      default: 'pending',
      index: true,
    },
    lastIndexedAt: {
      type: Date,
      default: null,
    },
    lastIndexedCommit: {
      type: String,
      default: null,
      match: /^[0-9a-f]{40}$/i,
    },
    totalFiles: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalChunks: {
      type: Number,
      default: 0,
      min: 0,
    },
    connectedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

// Prevent the same user from connecting the same GitHub repository twice.
repositorySchema.index({ userId: 1, githubId: 1 }, { unique: true });

export const Repository = mongoose.model('Repository', repositorySchema);
