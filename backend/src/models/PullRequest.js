import mongoose from 'mongoose';
import { ANALYSIS_STATUSES, PR_STATES } from '../utils/constants.js';

/**
 * PullRequest Schema (`pull_requests` collection)
 *
 * Stores GitHub Pull Request metadata synchronized via Octokit or webhooks.
 */
const pullRequestSchema = new mongoose.Schema(
  {
    repositoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    githubPrNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    author: {
      type: String,
      required: true,
    },
    baseBranch: {
      type: String,
      required: true,
    },
    headBranch: {
      type: String,
      required: true,
    },
    headSha: {
      type: String,
      default: null,
    },
    state: {
      type: String,
      enum: PR_STATES,
      default: 'open',
    },
    changedFiles: {
      type: Number,
      default: 0,
      min: 0,
    },
    additions: {
      type: Number,
      default: 0,
      min: 0,
    },
    deletions: {
      type: Number,
      default: 0,
      min: 0,
    },
    url: {
      type: String,
      required: true,
      match: /^https?:\/\/.+/,
    },
    analysisStatus: {
      type: String,
      enum: ANALYSIS_STATUSES,
      default: 'pending',
    },
    lastAnalyzedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// Enables atomic upsert on webhook delivery without creating duplicate PR rows.
pullRequestSchema.index({ repositoryId: 1, githubPrNumber: 1 }, { unique: true });

export const PullRequest = mongoose.model('PullRequest', pullRequestSchema);
