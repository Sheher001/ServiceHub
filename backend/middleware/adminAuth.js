const jwt = require("jsonwebtoken");

function adminAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    return res.status(401).json({ message: "Missing admin token." });
  }

  try {
    const secret = process.env.JWT_SECRET || "change_this_secret";
    const payload = jwt.verify(token, secret);
    req.admin = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired admin token." });
  }
}

module.exports = adminAuth;
