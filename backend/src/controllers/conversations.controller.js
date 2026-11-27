import * as conversationsService from '../services/conversations.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * GET /api/conversations
 */
export const listConversations = asyncHandler(async (req, res) => {
  const query = req.validated?.query || {};
  const result = await conversationsService.listConversations(req.user._id, query);

  return sendSuccess(res, {
    statusCode: 200,
    data: { conversations: result.conversations },
    pagination: result.pagination,
    message: 'Conversations retrieved',
  });
});

/**
 * POST /api/conversations
 */
export const createConversation = asyncHandler(async (req, res) => {
  const conversation = await conversationsService.createConversation(
    req.user._id,
    req.body,
  );

  return sendSuccess(res, {
    statusCode: 201,
    data: { conversation },
    message: 'Conversation created',
  });
});

/**
 * GET /api/conversations/:id
 */
export const getConversation = asyncHandler(async (req, res) => {
  const result = await conversationsService.getConversationWithMessages(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Conversation history retrieved',
  });
});

/**
 * DELETE /api/conversations/:id
 */
export const deleteConversation = asyncHandler(async (req, res) => {
  const result = await conversationsService.deleteConversation(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Conversation deleted',
  });
});

/**
 * POST /api/conversations/:id/messages
 */
export const postMessage = asyncHandler(async (req, res) => {
  const result = await conversationsService.askQuestionInConversation(
    req.user,
    req.params.id,
    req.body,
  );

  return sendSuccess(res, {
    statusCode: 201,
    data: result,
    message: 'Answer generated',
  });
});

/**
 * POST /api/conversations/:id/messages/stream
 */
export const streamMessage = asyncHandler(async (req, res) => {
  await conversationsService.streamQuestionInConversation(
    req.user,
    req.params.id,
    req.body,
    res,
  );
});

/**
 * POST /api/ai/chat
 */
export const quickAiChat = asyncHandler(async (req, res) => {
  const result = await conversationsService.chatWithRepository(req.user, req.body);

  return sendSuccess(res, {
    statusCode: 201,
    data: result,
    message: 'Answer generated',
  });
});
