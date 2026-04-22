const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const { query } = require("../config/db");
const customerResetChallenges = new Map();

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isEmail(value) {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function sanitizePhone(value) {
  if (!value) return null;
  const digits = String(value).replace(/[^\d+]/g, "");
  return digits || null;
}

function signToken(payload) {
  const secret = process.env.JWT_SECRET || "change_this_secret";
  return jwt.sign(payload, secret, { expiresIn: "7d" });
}

function isSmtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function buildSmtpTransport() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || "false").toLowerCase() === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

async function sendCustomerResetEmail({ to, code }) {
  if (!isSmtpConfigured()) {
    return { delivered: false, reason: "smtp_not_configured" };
  }

  const transporter = buildSmtpTransport();
  const from = process.env.ADMIN_OTP_FROM || process.env.SMTP_USER || "shekhar8369@gmail.com";

  await transporter.sendMail({
    from,
    to,
    subject: "Service Hub Password Reset Code",
    text: `Your Service Hub password reset code is ${code}. It is valid for 5 minutes.`
  });

  return { delivered: true };
}

async function customerRegister(req, res) {
  const { full_name, name, email, phone, password } = req.body || {};
  const safeName = (full_name || name || "").toString().trim();
  const safeEmail = (email || "").toString().trim().toLowerCase();
  if (!isNonEmptyString(safeName) || !isEmail(safeEmail) || !isNonEmptyString(password)) {
    return res.status(400).json({ message: "Full name, email and password are required." });
  }

  const existing = await query("SELECT id FROM users WHERE email = ? LIMIT 1", [safeEmail]);
  if (existing.length) {
    return res.status(409).json({ message: "Email already registered." });
  }

  const hash = await bcrypt.hash(password, 10);
  const sanitizedPhone = sanitizePhone(phone);
  const result = await query(
    "INSERT INTO users (full_name, email, phone, role, password_hash) VALUES (?, ?, ?, 'customer', ?)",
    [safeName, safeEmail, sanitizedPhone, hash]
  );

  const userId = result.insertId;
  const token = signToken({ id: userId, role: "customer", email: safeEmail, name: safeName });

  return res.status(201).json({
    token,
    user: { id: userId, role: "customer", email: safeEmail, name: safeName, phone: sanitizedPhone }
  });
}

async function customerLogin(req, res) {
  const { email, password } = req.body || {};
  const safeEmail = (email || "").toString().trim().toLowerCase();
  if (!isEmail(safeEmail) || !isNonEmptyString(password)) {
    return res.status(400).json({ message: "Valid email and password required." });
  }

  const users = await query(
    "SELECT id, full_name, email, phone, password_hash, role FROM users WHERE email = ? AND role = 'customer' LIMIT 1",
    [safeEmail]
  );
  if (!users.length) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  const user = users[0];
  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  const token = signToken({
    id: user.id,
    role: user.role,
    email: user.email,
    name: user.full_name
  });

  return res.json({
    token,
    user: { id: user.id, role: user.role, email: user.email, name: user.full_name, phone: user.phone }
  });
}

async function requestCustomerPasswordReset(req, res) {
  const { email } = req.body || {};
  const safeEmail = (email || "").toString().trim().toLowerCase();
  if (!isEmail(safeEmail)) {
    return res.status(400).json({ message: "Valid email required." });
  }

  const users = await query("SELECT id FROM users WHERE email = ? AND role = 'customer' LIMIT 1", [safeEmail]);
  if (!users.length) {
    return res.status(404).json({ message: "Customer account not found." });
  }

  const resetCode = String(Math.floor(100000 + Math.random() * 900000));
  customerResetChallenges.set(safeEmail, {
    code: resetCode,
    expiresAt: Date.now() + 5 * 60 * 1000
  });

  const delivery = await sendCustomerResetEmail({ to: safeEmail, code: resetCode }).catch(() => ({
    delivered: false,
    reason: "smtp_failed"
  }));

  const payload = {
    message: delivery.delivered ? "Reset code sent to your registered email." : "Reset code generated.",
    challengeId: safeEmail,
    resetCode: process.env.NODE_ENV === "development" ? resetCode : undefined
  };

  if (!delivery.delivered) {
    payload.delivery = delivery.reason;
  }

  return res.json(payload);
}

async function confirmCustomerPasswordReset(req, res) {
  const { email, resetCode, newPassword } = req.body || {};
  const safeEmail = (email || "").toString().trim().toLowerCase();
  if (!isEmail(safeEmail) || !isNonEmptyString(resetCode) || !isNonEmptyString(newPassword) || newPassword.trim().length < 6) {
    return res.status(400).json({ message: "Valid email, reset code and password required." });
  }

  const challenge = customerResetChallenges.get(safeEmail);
  if (!challenge) {
    return res.status(400).json({ message: "Reset code not found. Request a new code." });
  }
  if (Date.now() > challenge.expiresAt) {
    customerResetChallenges.delete(safeEmail);
    return res.status(400).json({ message: "Reset code expired. Request a new code." });
  }
  if (String(challenge.code) !== String(resetCode).trim()) {
    return res.status(400).json({ message: "Invalid reset code." });
  }

  const hash = await bcrypt.hash(newPassword.trim(), 10);
  await query("UPDATE users SET password_hash = ? WHERE email = ? AND role = 'customer'", [hash, safeEmail]);
  customerResetChallenges.delete(safeEmail);

  return res.json({ message: "Password updated successfully." });
}

module.exports = {
  customerRegister,
  customerLogin,
  requestCustomerPasswordReset,
  confirmCustomerPasswordReset
};
