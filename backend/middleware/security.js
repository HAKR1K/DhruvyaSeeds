const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const RATE_LIMIT_MESSAGE = "Too many requests. Please wait a few minutes and try again.";

function jsonLimitHandler(_req, res) {
  res.status(429).json({ error: RATE_LIMIT_MESSAGE });
}

// Every API call: generous enough for normal use (a dashboard loads several sections),
// strict enough to stop a script hammering the database.
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: jsonLimitHandler,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
});

// Sign-in and registration: these are the endpoints a password guesser would target.
// Successful sign-ins do not count against the limit.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: jsonLimitHandler,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
});

// Stops a request that never finishes from holding a database connection open.
function requestTimeout(ms) {
  return (req, res, next) => {
    req.setTimeout(ms);
    const timer = setTimeout(() => {
      if (!res.headersSent) {
        res.status(503).json({ error: "The server took too long to respond. Please try again." });
      }
    }, ms);
    res.on("finish", () => clearTimeout(timer));
    res.on("close", () => clearTimeout(timer));
    next();
  };
}

// Signed-in data is private. Authentication responses are never stored. Other API responses
// may be stored privately, but must be checked with the server again (ETag, 304 when unchanged).
function apiCacheHeaders(req, res, next) {
  if (req.path.startsWith("/auth")) {
    res.set("Cache-Control", "no-store");
  } else if (req.method === "GET") {
    res.set("Cache-Control", "private, no-cache");
  } else {
    res.set("Cache-Control", "no-store");
  }
  next();
}

// Security headers for API responses. Browsers must not guess content types or embed the API in frames.
function securityHeaders(_req, res, next) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  });
  next();
}

module.exports = {
  apiLimiter,
  authLimiter,
  requestTimeout,
  apiCacheHeaders,
  securityHeaders,
  RATE_LIMIT_MESSAGE,
};
