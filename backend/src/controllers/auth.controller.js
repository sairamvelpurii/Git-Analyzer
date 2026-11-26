import * as authService from '../services/auth.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * POST /api/auth/register
 */
export const register = asyncHandler(async (req, res) => {
  const result = await authService.registerUser(req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data: result,
    message: 'Account created successfully',
  });
});

/**
 * POST /api/auth/login
 */
export const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.body);
  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Login successful',
  });
});

/**
 * POST /api/auth/logout
 */
export const logout = asyncHandler(async (req, res) => {
  authService.logoutUser(req.authToken);
  return sendSuccess(res, {
    statusCode: 200,
    data: null,
    message: 'Logged out successfully',
  });
});

/**
 * GET /api/auth/me
 */
export const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    statusCode: 200,
    data: {
      user: req.user.toSafeJSON(),
    },
    message: 'User profile retrieved',
  });
});

/**
 * PATCH /api/auth/me
 */
export const updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateCurrentUser(req.user._id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    data: { user },
    message: 'Profile updated successfully',
  });
});
