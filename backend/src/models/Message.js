import mongoose from 'mongoose';

const citationSchema = new mongoose.Schema(
  {
    filePath: { type: String, required: true },
    symbolName: { type: String, default: null },
    language: { type: String, default: null },
    startLine: { type: Number, required: true, min: 1 },
    endLine: { type: Number, required: true, min: 1 },
    snippet: { type: String, required: true },
    score: { type: Number, min: 0, max: 1, default: null },
    githubUrl: { type: String, default: null },
  },
  { _id: false },
);

const messageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
      minlength: 1,
      maxlength: 32000,
    },
    citations: {
      type: [citationSchema],
      default: [],
    },
    metadata: {
      tokenCount: { type: Number, min: 0, default: null },
      model: { type: String, default: null },
      provider: { type: String, default: null },
      latencyMs: { type: Number, min: 0, default: null },
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

messageSchema.index({ conversationId: 1, createdAt: 1 });

export const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);
