const jwt = require("jsonwebtoken");

/**
 * Simple JWT guard for admin-only routes.
 * Expects header: Authorization: Bearer <token>
 */
module.exports = function adminAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "Missing authorization token" });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || "cityfix-secret");
    if (!["ADMIN", "DEPARTMENT_ADMIN"].includes(payload.role)) {
      return res.status(403).json({ error: "Forbidden" });
    }
    req.admin = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
};
