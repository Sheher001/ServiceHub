const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("crypto");
const nodemailer = require("nodemailer");
const { pool, query } = require("../config/db");
const { isEmail, isNonEmptyString, sanitizePhone } = require("../utils/validators");
const { generateOtp } = require("../utils/otp");

const OTP_TTL_MINUTES = 5;
const resetChallenges = new Map();
const customerResetChallenges = new Map();

function normalizeHash(hash) {
  if (typeof hash !== "string") return hash;
  if (hash.startsWith("$2y$")) {
    return `$2b$${hash.slice(4)}`;
  }
  return hash;
}

function signToken(payload) {
  const secret = process.env.JWT_SECRET || "change_this_secret";
  return jwt.sign(payload, secret, { expiresIn: "7d" });
}

function normalizeEmailInput(value) {
  return (value || "").toString().trim().toLowerCase();
}

function getDevelopmentOtpKey(key) {
  return (process.env.NODE_ENV || "development") === "development" ? key : undefined;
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

async function ensureDefaultAdmin() {
  const email = process.env.ADMIN_DEFAULT_EMAIL || "admin@servicehub.com";
  const password = process.env.ADMIN_DEFAULT_PASSWORD || "admin123";
  const name = process.env.ADMIN_DEFAULT_NAME || "Admin User";
  const existing = await query("SELECT id FROM admins WHERE email = ? LIMIT 1", [email]);
  if (existing.length) return;
  const hash = await bcrypt.hash(password, 10);
  await query("INSERT INTO admins (full_name, email, password_hash) VALUES (?, ?, ?)", [name, email, hash]);
}

async function adminLogin(req, res) {
  const { email, password, identifier, username } = req.body || {};
  const loginId = isNonEmptyString(email)
    ? normalizeEmailInput(email)
    : normalizeEmailInput(username || identifier);
  if (!isEmail(loginId) || !isNonEmptyString(password)) {
    return res.status(400).json({ message: "Valid email and password required." });
  }

  const admins = await query("SELECT id, full_name, email, password_hash FROM admins WHERE email = ? LIMIT 1", [loginId]);
  if (!admins.length) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  const admin = admins[0];
  const hash = normalizeHash(admin.password_hash);
  const match = await bcrypt.compare(password, hash);
  if (!match) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  const otp = generateOtp();
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);
  await query(
    "INSERT INTO admin_otp (admin_id, otp_code, expires_at, used) VALUES (?, ?, ?, 0)",
    [admin.id, otp, expiresAt]
  );

  const payload = {
    requiresOtp: true,
    challengeId: admin.email,
    delivery: "email",
    email: admin.email,
    admin: {
      id: admin.id,
      email: admin.email,
      username: admin.email,
      name: admin.full_name,
      role: "admin"
    },
    name: admin.full_name,
    expiresAt
  };

  const developmentOtp = getDevelopmentOtpKey(otp);
  if (developmentOtp) {
    payload.demoOtp = developmentOtp;
    payload.otp = developmentOtp;
  }

  return res.json(payload);
}

async function adminVerifyOtp(req, res) {
  const { email, otp, challengeId } = req.body || {};
  const loginId = normalizeEmailInput(email || challengeId);
  if (!isEmail(loginId) || !isNonEmptyString(otp)) {
    return res.status(400).json({ message: "Valid email and OTP required." });
  }

  const admins = await query("SELECT id, full_name, email FROM admins WHERE email = ? LIMIT 1", [loginId]);
  if (!admins.length) {
    return res.status(401).json({ message: "Invalid admin." });
  }

  const admin = admins[0];
  const records = await query(
    "SELECT id, otp_code, expires_at, used FROM admin_otp WHERE admin_id = ? ORDER BY id DESC LIMIT 1",
    [admin.id]
  );
  if (!records.length) {
    return res.status(400).json({ message: "OTP not found. Please login again." });
  }

  const record = records[0];
  if (record.used) {
    return res.status(400).json({ message: "OTP already used. Please login again." });
  }

  const now = Date.now();
  const expiresAt = new Date(record.expires_at).getTime();
  if (now > expiresAt) {
    return res.status(400).json({ message: "OTP expired. Please login again." });
  }

  if (String(record.otp_code) !== String(otp).trim()) {
    return res.status(400).json({ message: "Invalid OTP." });
  }

  await query("UPDATE admin_otp SET used = 1 WHERE id = ?", [record.id]);

  const token = signToken({
    id: admin.id,
    role: "admin",
    email: admin.email,
    name: admin.full_name
  });

  return res.json({
    token,
    user: { id: admin.id, role: "admin", email: admin.email, name: admin.full_name },
    admin: { id: admin.id, role: "admin", email: admin.email, username: admin.email, name: admin.full_name }
  });
}

async function requestAdminPasswordReset(req, res) {
  const { email, username, identifier } = req.body || {};
  const loginId = normalizeEmailInput(email || username || identifier);
  if (!isEmail(loginId)) {
    return res.status(400).json({ message: "Valid email required." });
  }

  const admins = await query("SELECT id, full_name, email FROM admins WHERE email = ? LIMIT 1", [loginId]);
  if (!admins.length) {
    return res.status(404).json({ message: "Admin account not found." });
  }

  const admin = admins[0];
  const resetCode = generateOtp();
  const expiresAt = Date.now() + OTP_TTL_MINUTES * 60 * 1000;
  resetChallenges.set(admin.email, {
    code: String(resetCode),
    expiresAt
  });

  const payload = {
    message: "Reset code generated.",
    delivery: "email",
    challengeId: admin.email,
    expiresAt: new Date(expiresAt).toISOString()
  };

  const developmentCode = getDevelopmentOtpKey(resetCode);
  if (developmentCode) {
    payload.resetCode = developmentCode;
  }

  return res.json(payload);
}

async function confirmAdminPasswordReset(req, res) {
  const { email, username, identifier, resetCode, newPassword } = req.body || {};
  const loginId = normalizeEmailInput(email || username || identifier);
  if (!isEmail(loginId) || !isNonEmptyString(resetCode) || !isNonEmptyString(newPassword) || newPassword.trim().length < 6) {
    return res.status(400).json({ message: "Valid email, reset code and password required." });
  }

  const admins = await query("SELECT id, email FROM admins WHERE email = ? LIMIT 1", [loginId]);
  if (!admins.length) {
    return res.status(404).json({ message: "Admin account not found." });
  }

  const challenge = resetChallenges.get(loginId);
  if (!challenge) {
    return res.status(400).json({ message: "Reset code not found. Request a new code." });
  }

  if (Date.now() > challenge.expiresAt) {
    resetChallenges.delete(loginId);
    return res.status(400).json({ message: "Reset code expired. Request a new code." });
  }

  if (String(challenge.code) !== String(resetCode).trim()) {
    return res.status(400).json({ message: "Invalid reset code." });
  }

  const hash = await bcrypt.hash(newPassword.trim(), 10);
  await query("UPDATE admins SET password_hash = ? WHERE email = ?", [hash, loginId]);
  resetChallenges.delete(loginId);

  return res.json({ message: "Password updated successfully." });
}

async function customerRegister(req, res) {
  const { full_name, email, phone, password } = req.body || {};
  if (!isNonEmptyString(full_name) || !isEmail(email) || !isNonEmptyString(password)) {
    return res.status(400).json({ message: "Full name, email and password are required." });
  }

  const existing = await query("SELECT id FROM users WHERE email = ? LIMIT 1", [email.trim().toLowerCase()]);
  if (existing.length) {
    return res.status(409).json({ message: "Email already registered." });
  }

  const hash = await bcrypt.hash(password, 10);
  const sanitizedPhone = sanitizePhone(phone);
  const result = await query(
    "INSERT INTO users (full_name, email, phone, role, password_hash) VALUES (?, ?, ?, 'customer', ?)",
    [full_name.trim(), email.trim().toLowerCase(), sanitizedPhone, hash]
  );

  const userId = result.insertId;
  const token = signToken({ id: userId, role: "customer", email: email.trim().toLowerCase(), name: full_name.trim() });

  return res.status(201).json({
    token,
    user: { id: userId, role: "customer", email: email.trim().toLowerCase(), name: full_name.trim() }
  });
}

async function providerRegister(req, res) {
  const {
    full_name,
    email,
    phone,
    password,
    category,
    business_name,
    experience_years,
    address,
    profile_photo_name,
    document_names
  } = req.body || {};

  if (
    !isNonEmptyString(full_name) ||
    !isEmail(email) ||
    !isNonEmptyString(phone) ||
    !isNonEmptyString(password) ||
    password.trim().length < 6 ||
    !isNonEmptyString(category) ||
    !isNonEmptyString(business_name) ||
    !isNonEmptyString(address)
  ) {
    return res.status(400).json({
      message: "Full name, email, phone, password, category, business name and address are required."
    });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const sanitizedPhone = sanitizePhone(phone);
  const providerId = randomUUID();
  const providerName = business_name.trim();
  const experience = isNonEmptyString(experience_years) ? String(experience_years).trim() : "0";
  const profileImageName = isNonEmptyString(profile_photo_name) ? profile_photo_name.trim() : null;
  const documentNames = Array.isArray(document_names)
    ? document_names.map((item) => String(item || "").trim()).filter(Boolean)
    : [];

  const existingUser = await query("SELECT id FROM users WHERE email = ? LIMIT 1", [normalizedEmail]);
  if (existingUser.length) {
    return res.status(409).json({ message: "Email already registered." });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const hash = await bcrypt.hash(password.trim(), 10);
    const userResult = await connection.execute(
      "INSERT INTO users (full_name, email, phone, role, password_hash) VALUES (?, ?, ?, 'provider', ?)",
      [full_name.trim(), normalizedEmail, sanitizedPhone, hash]
    );

    await connection.execute(
      `
        INSERT INTO providers
          (
            id, name, business_name, email, phone, category, area, experience, description,
            address_line, document_names, profile_image_name, document_status, verification_status,
            onboarding_stage, active, can_serve_customers, submitted_to_admin_at
          )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        providerId,
        providerName,
        providerName,
        normalizedEmail,
        sanitizedPhone,
        category.trim(),
        address.trim(),
        experience,
        `${full_name.trim()} registered ${providerName} for ${category.trim()}.`,
        address.trim(),
        JSON.stringify(documentNames),
        profileImageName,
        documentNames.length ? "Uploaded" : "Pending Check",
        "Pending Admin Approval",
        "Sent to Admin Verification",
        0,
        0,
        new Date()
      ]
    );

    await connection.commit();

    const token = signToken({
      id: userResult[0].insertId,
      role: "provider",
      email: normalizedEmail,
      name: full_name.trim()
    });

    return res.status(201).json({
      message: "Provider account created successfully.",
      token,
      user: {
        id: userResult[0].insertId,
        role: "provider",
        email: normalizedEmail,
        name: full_name.trim()
      },
      provider: {
        id: providerId,
        name: providerName,
        email: normalizedEmail,
        category: category.trim(),
        area: address.trim(),
        verificationStatus: "Pending Admin Approval"
      }
    });
  } catch (err) {
    await connection.rollback();
    if (err?.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email already registered." });
    }
    throw err;
  } finally {
    connection.release();
  }
}

async function customerLogin(req, res) {
  const { email, password } = req.body || {};
  if (!isEmail(email) || !isNonEmptyString(password)) {
    return res.status(400).json({ message: "Valid email and password required." });
  }

  const users = await query(
    "SELECT id, full_name, email, password_hash, role FROM users WHERE email = ? AND role = 'customer' LIMIT 1",
    [email.trim().toLowerCase()]
  );
  if (!users.length) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  const user = users[0];
  const hash = normalizeHash(user.password_hash);
  const match = await bcrypt.compare(password, hash);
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
    user: { id: user.id, role: user.role, email: user.email, name: user.full_name }
  });
}

async function requestCustomerPasswordReset(req, res) {
  const { email } = req.body || {};
  const loginId = normalizeEmailInput(email);
  if (!isEmail(loginId)) {
    return res.status(400).json({ message: "Valid email required." });
  }

  const users = await query("SELECT id, full_name, email FROM users WHERE email = ? AND role = 'customer' LIMIT 1", [
    loginId
  ]);
  if (!users.length) {
    return res.status(404).json({ message: "Customer account not found." });
  }

  const user = users[0];
  const resetCode = generateOtp();
  const expiresAt = Date.now() + OTP_TTL_MINUTES * 60 * 1000;
  customerResetChallenges.set(user.email, {
    code: String(resetCode),
    expiresAt
  });

  const delivery = await sendCustomerResetEmail({ to: user.email, code: resetCode }).catch(() => ({
    delivered: false,
    reason: "smtp_failed"
  }));

  const payload = {
    message: delivery.delivered ? "Reset code sent to your registered email." : "Reset code generated.",
    challengeId: user.email,
    expiresAt: new Date(expiresAt).toISOString()
  };

  const developmentCode = getDevelopmentOtpKey(resetCode);
  if (developmentCode) {
    payload.resetCode = developmentCode;
  }
  if (!delivery.delivered) {
    payload.delivery = delivery.reason;
  }

  return res.json(payload);
}

async function confirmCustomerPasswordReset(req, res) {
  const { email, resetCode, newPassword } = req.body || {};
  const loginId = normalizeEmailInput(email);
  if (!isEmail(loginId) || !isNonEmptyString(resetCode) || !isNonEmptyString(newPassword) || newPassword.trim().length < 6) {
    return res.status(400).json({ message: "Valid email, reset code and password required." });
  }

  const users = await query("SELECT id, email FROM users WHERE email = ? AND role = 'customer' LIMIT 1", [loginId]);
  if (!users.length) {
    return res.status(404).json({ message: "Customer account not found." });
  }

  const challenge = customerResetChallenges.get(loginId);
  if (!challenge) {
    return res.status(400).json({ message: "Reset code not found. Request a new code." });
  }

  if (Date.now() > challenge.expiresAt) {
    customerResetChallenges.delete(loginId);
    return res.status(400).json({ message: "Reset code expired. Request a new code." });
  }

  if (String(challenge.code) !== String(resetCode).trim()) {
    return res.status(400).json({ message: "Invalid reset code." });
  }

  const hash = await bcrypt.hash(newPassword.trim(), 10);
  await query("UPDATE users SET password_hash = ? WHERE email = ? AND role = 'customer'", [hash, loginId]);
  customerResetChallenges.delete(loginId);

  return res.json({ message: "Password updated successfully." });
}

async function me(req, res) {
  if (!req.user) {
    return res.status(401).json({ message: "Unauthenticated." });
  }
  return res.json({ user: req.user });
}

module.exports = {
  ensureDefaultAdmin,
  adminLogin,
  adminVerifyOtp,
  requestAdminPasswordReset,
  confirmAdminPasswordReset,
  customerRegister,
  providerRegister,
  customerLogin,
  requestCustomerPasswordReset,
  confirmCustomerPasswordReset,
  me
};
