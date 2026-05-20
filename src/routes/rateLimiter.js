const express = require("express");
const router = express.Router();
const { tryAccept, getStats } = require("../store/rateLimiterStore");

/**
 * POST /request
 *
 * Body: { user_id: string, payload: any }
 * Success: 201 Created
 * Rate limited: 429 Too Many Requests
 * Invalid input: 400 Bad Request
 */
router.post("/request", async (req, res) => {
  const { user_id, payload } = req.body;

  // Validate input
  if (payload === undefined || payload === null) {
    return res.status(400).json({
      error: "Bad Request",
      message: "Field 'payload' is required",
    });
  }

  if (!user_id || typeof user_id !== "string" || user_id.trim() === "") {
    return res.status(400).json({
      error: "Bad Request",
      message: "Field 'user_id' is required and must be a non-empty string",
    });
  }

  const trimmedUserId = user_id.trim();
  const result = await tryAccept(trimmedUserId);

  if (result.accepted) {
    return res.status(201).json({
      status: "accepted",
      message: "Request accepted successfully",
      user_id: trimmedUserId,
      accepted_in_current_window: result.accepted_in_window,
      remaining_in_window: 5 - result.accepted_in_window,
    });
  } else {
    return res.status(429).json({
      error: "Too Many Requests",
      message:
        "Rate limit exceeded. Maximum 5 requests per user per 1-minute window.",
      user_id: trimmedUserId,
      accepted_in_current_window: result.accepted_in_window,
      remaining_in_window: 0,
    });
  }
});

/**
 * GET /stats
 *
 * Returns per-user statistics.
 *
 * Schema:
 * {
 *   stats: {
 *     [user_id]: {
 *       accepted_in_current_window: number,
 *       rejected_total: number,          // cumulative across all windows
 *       window_resets_in_seconds: number
 *     }
 *   },
 *   total_users_tracked: number
 * }
 */
router.get("/stats", (req, res) => {
  const stats = getStats();
  return res.status(200).json({
    stats,
    total_users_tracked: Object.keys(stats).length,
  });
});

module.exports = router;
