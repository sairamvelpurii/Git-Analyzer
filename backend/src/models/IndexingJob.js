import mongoose from 'mongoose';
import { JOB_STAGES, JOB_STATUSES } from '../utils/constants.js';

/**
 * IndexingJob Schema (`indexing_jobs` collection)
 *
 * Mirrors live BullMQ `repo-indexing` worker progress in MongoDB so the frontend
 * can poll job status reliably even after page reloads.
 */
const indexingJobSchema = new mongoose.Schema(
  {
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
    bullJobId: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: JOB_STATUSES,
      default: 'queued',
      index: true,
    },
    stage: {
      type: String,
      enum: JOB_STAGES,
      default: 'queued',
    },
    progress: {
      totalFiles: { type: Number, default: 0, min: 0 },
      processedFiles: { type: Number, default: 0, min: 0 },
      totalChunks: { type: Number, default: 0, min: 0 },
    },
    commitSha: {
      type: String,
      required: true,
      match: /^[0-9a-f]{40}$/i,
    },
    branch: {
      type: String,
      default: 'main',
    },
    error: {
      type: String,
      default: null,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

export const IndexingJob = mongoose.model('IndexingJob', indexingJobSchema);
