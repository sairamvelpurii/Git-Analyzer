import mongoose from 'mongoose';
import { INDEXING_STATUSES } from '../utils/constants.js';

/**
 * Repository Schema (`repositories` collection)
 *
 * Tracks public GitHub repositories connected by a user along with indexing metadata.
 * Every query MUST include `userId` to enforce per-user tenant isolation.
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
    htmlUrl: {
      type: String,
      default: '',
      trim: true,
    },
    defaultBranch: {
      type: String,
      required: true,
      default: 'main',
    },
    language: {
      type: String,
      default: null,
    },
    languages: {
      type: [String],
      default: [],
    },
    stars: {
      type: Number,
      default: 0,
      min: 0,
    },
    isPrivate: {
      type: Boolean,
      required: true,
      default: false,
    },
    indexingStatus: {
      type: String,
      enum: INDEXING_STATUSES,
      default: 'pending',
      index: true,
    },
    indexingError: {
      type: String,
      default: null,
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

repositorySchema.index({ userId: 1, githubId: 1 }, { unique: true });

repositorySchema.pre('validate', function syncDerivedFields() {
  if (this.owner && this.name && !this.fullName) {
    this.fullName = `${this.owner}/${this.name}`;
  }
  if (this.fullName && !this.htmlUrl) {
    this.htmlUrl = `https://github.com/${this.fullName}`;
  }
});

export const Repository =
  mongoose.models.Repository || mongoose.model('Repository', repositorySchema);
