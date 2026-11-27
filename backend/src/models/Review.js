import mongoose from 'mongoose';
import {
  FINDING_CATEGORIES,
  RISK_LEVELS,
  SEVERITY_LEVELS,
} from '../utils/constants.js';

const findingSchema = new mongoose.Schema(
  {
    severity: {
      type: String,
      enum: SEVERITY_LEVELS,
      required: true,
    },
    category: {
      type: String,
      enum: FINDING_CATEGORIES,
      required: true,
    },
    file: {
      type: String,
      required: true,
    },
    line: {
      type: Number,
      required: true,
      min: 1,
    },
    endLine: {
      type: Number,
      min: 1,
      default: null,
    },
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    suggestion: {
      type: String,
      default: '',
    },
    confidence: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
  },
  { _id: false },
);

/**
 * Review Schema (`reviews` collection)
 *
 * Immutable AI-generated pull request review report. A `pre('validate')` hook
 * automatically computes `stats` from `findings[]` so summary badges stay accurate.
 */
const reviewSchema = new mongoose.Schema(
  {
    pullRequestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PullRequest',
      required: true,
      index: true,
    },
    repositoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    summary: {
      type: String,
      required: true,
    },
    overallRisk: {
      type: String,
      enum: RISK_LEVELS,
      default: 'low',
    },
    findings: {
      type: [findingSchema],
      default: [],
    },
    stats: {
      total: { type: Number, default: 0, min: 0 },
      critical: { type: Number, default: 0, min: 0 },
      high: { type: Number, default: 0, min: 0 },
      medium: { type: Number, default: 0, min: 0 },
      low: { type: Number, default: 0, min: 0 },
    },
    model: {
      type: String,
      required: true,
    },
    latencyMs: {
      type: Number,
      required: true,
      min: 0,
    },
    publishedToGitHub: {
      type: Boolean,
      default: false,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    githubReviewId: {
      type: Number,
      default: null,
    },
    githubReviewUrl: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

// Keep aggregate counts strictly synchronized with `findings[]`
reviewSchema.pre('validate', function syncStatsFromFindings() {
  const counts = { total: 0, critical: 0, high: 0, medium: 0, low: 0 };
  for (const item of this.findings || []) {
    counts.total += 1;
    if (item.severity && Object.hasOwn(counts, item.severity)) {
      counts[item.severity] += 1;
    }
  }
  this.stats = counts;
});

export const Review = mongoose.model('Review', reviewSchema);
