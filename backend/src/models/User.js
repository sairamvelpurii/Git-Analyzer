import mongoose from 'mongoose';
import { config } from '../config/config.js';
import { LLM_PROVIDERS, USER_ROLES } from '../utils/constants.js';

/**
 * User Schema (`users` collection)
 *
 * Stores account credentials, GitHub App linkage, and user AI defaults.
 * Security rule: `passwordHash` and `githubAccessToken` set `select: false`
 * so Mongoose never returns them in ordinary queries unless explicitly requested.
 */
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    passwordHash: {
      type: String,
      default: null,
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: 'user',
    },
    githubId: {
      type: String,
      default: undefined,
    },
    githubAccessToken: {
      type: String,
      default: null,
      select: false,
    },
    githubUsername: {
      type: String,
      default: null,
    },
    installationId: {
      type: Number,
      default: null,
    },
    avatarUrl: {
      type: String,
      default: null,
    },
    preferredLlmProvider: {
      type: String,
      enum: [...LLM_PROVIDERS, null],
      default: () => config.defaultLlmProvider || null,
    },
    preferredLlmModel: {
      type: String,
      default: () => config.defaultLlmModel || null,
    },
    connectedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// Enforce unique githubId only when a string githubId actually exists,
// allowing multiple email/password accounts with no linked GitHub ID.
userSchema.index(
  { githubId: 1 },
  {
    unique: true,
    partialFilterExpression: { githubId: { $type: 'string' } },
  },
);

// Guarantee every account has at least one authentication mechanism.
userSchema.pre('validate', function ensureAuthMethod() {
  if (!this.passwordHash && !this.githubId) {
    this.invalidate('passwordHash', 'Either passwordHash or githubId is required.');
  }
});

/**
 * Returns a client-safe projection stripping passwordHash, tokens, and __v.
 */
userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
    githubUsername: this.githubUsername,
    avatarUrl: this.avatarUrl,
    githubConnected: Boolean(this.installationId || this.githubId),
    installationId: this.installationId,
    preferredLlmProvider: this.preferredLlmProvider,
    preferredLlmModel: this.preferredLlmModel,
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model('User', userSchema);
