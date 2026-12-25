const jwt = require("jsonwebtoken");

function getAccessSecret() {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) {
    throw new Error("JWT_ACCESS_SECRET environment variable is not configured");
  }
  return secret;
}

function extractBearerToken(req) {
  const authHeader = req.headers["authorization"];
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim() || null;
  }
  return null;
}

function authenticateToken(req, res, next) {
  const token = extractBearerToken(req);

  if (!token) {
    return res.status(401).json({ success: false, message: "Access token required" });
  }

  let secret;
  try {
    secret = getAccessSecret();
  } catch (err) {
    console.error("Auth configuration error:", err.message);
    return res.status(500).json({ success: false, message: "Authentication service unavailable" });
  }

  jwt.verify(token, secret, { algorithms: ["HS256"] }, (err, decoded) => {
    if (err) {
      return res.status(403).json({ success: false, message: "Invalid or expired access token" });
    }
    req.user = decoded;
    next();
  });
}

function optionalAuthenticateToken(req, res, next) {
  const token = extractBearerToken(req);

  if (!token) {
    req.user = null;
    return next();
  }

  let secret;
  try {
    secret = getAccessSecret();
  } catch {
    req.user = null;
    return next();
  }

  jwt.verify(token, secret, { algorithms: ["HS256"] }, (err, decoded) => {
    if (!err) {
      req.user = decoded;
    } else {
      req.user = null;
    }
    next();
  });
}

module.exports = {
  authenticateToken,
  optionalAuthenticateToken,
};
