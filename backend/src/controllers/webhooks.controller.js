import * as pullRequestsService from '../services/pullRequests.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * POST /api/webhooks/github
 * Verifies HMAC-SHA256 signature via middleware, handles idempotent event dispatch,
 * and acknowledges within GitHub's strict 10-second webhook timeout budget.
 */
export const receiveGitHubWebhook = asyncHandler(async (req, res) => {
  const event = req.get('X-GitHub-Event') || 'unknown';
  const deliveryId = req.get('X-GitHub-Delivery') || '';

  const outcome = await pullRequestsService.handleGitHubWebhookEvent(
    event,
    deliveryId,
    req.body,
  );

  return sendSuccess(res, {
    statusCode: outcome.statusCode || 200,
    data: {
      received: true,
      event,
      ...outcome,
    },
    message: `Webhook event '${event}' processed`,
  });
});
