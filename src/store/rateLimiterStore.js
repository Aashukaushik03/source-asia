/**
 * Rate Limiter Store
 *
 * Uses a fixed 1-minute window approach.
 * Each user gets a window that resets every 60 seconds from their FIRST request.
 *
 * Structure per user:
 * {
 *   windowStart: timestamp (ms),
 *   accepted: number,
 *   rejected: number (cumulative across all windows)
 * }
 */

const WINDOW_MS = 60 * 1000; // 1 minute
const MAX_REQUESTS = 5;

// Map<userId, { windowStart, accepted, rejectedTotal }>
const userWindows = new Map();

// Mutex-like mechanism using a per-user lock to ensure concurrency safety
const userLocks = new Map();

/**
 * Acquire a simple async lock for a userId.
 * Ensures concurrent requests for same user are serialized.
 */
async function acquireLock(userId) {
  while (userLocks.get(userId)) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  userLocks.set(userId, true);
}

function releaseLock(userId) {
  userLocks.delete(userId);
}

/**
 * Try to accept a request for a given userId.
 * Returns { accepted: boolean, accepted_in_window: number, rejected_total: number }
 */
async function tryAccept(userId) {
  await acquireLock(userId);
  try {
    const now = Date.now();
    let userData = userWindows.get(userId);

    if (!userData) {
      // First request from this user
      userData = { windowStart: now, accepted: 0, rejectedTotal: 0 };
      userWindows.set(userId, userData);
    }

    // Check if current window has expired
    if (now - userData.windowStart >= WINDOW_MS) {
      userData.windowStart = now;
      userData.accepted = 0;
      // rejectedTotal stays cumulative
    }

    if (userData.accepted < MAX_REQUESTS) {
      userData.accepted += 1;
      return {
        accepted: true,
        accepted_in_window: userData.accepted,
        rejected_total: userData.rejectedTotal,
      };
    } else {
      userData.rejectedTotal += 1;
      return {
        accepted: false,
        accepted_in_window: userData.accepted,
        rejected_total: userData.rejectedTotal,
      };
    }
  } finally {
    releaseLock(userId);
  }
}

/**
 * Get stats for all users.
 */
function getStats() {
  const now = Date.now();
  const stats = {};

  for (const [userId, data] of userWindows.entries()) {
    const windowExpired = now - data.windowStart >= WINDOW_MS;
    stats[userId] = {
      accepted_in_current_window: windowExpired ? 0 : data.accepted,
      rejected_total: data.rejectedTotal,
      window_resets_in_seconds: windowExpired
        ? 0
        : Math.ceil((WINDOW_MS - (now - data.windowStart)) / 1000),
    };
  }

  return stats;
}

module.exports = { tryAccept, getStats };
