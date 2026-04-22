const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const { query } = require("../config/db");

function normalizeText(value) {
  return (value || "").toString().trim();
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || "");
}

function normalizePhone(value) {
  return (value || "").toString().replace(/\D/g, "");
}

function isPhone(value) {
  const digits = normalizePhone(value);
  return digits.length >= 10;
}

function signAdminToken(payload) {
  const secret = process.env.JWT_SECRET || "change_this_secret";
  return jwt.sign(payload, secret, { expiresIn: "8h" });
}

function generateOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function isEmailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

async function sendOtpEmail({ to, otp, purpose = "login" }) {
  if (!isEmailConfigured()) return { delivered: false, reason: "smtp_not_configured" };

  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || "false").toLowerCase() === "true";
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });

  const from = process.env.ADMIN_OTP_FROM || process.env.SMTP_USER;
  const subject = purpose === "reset" ? "Service Hub Admin Password Reset OTP" : "Service Hub Admin Login OTP";
  const text = `Your Service Hub admin OTP is ${otp}. It is valid for 5 minutes.`;

  await transporter.sendMail({
    from,
    to,
    subject,
    text
  });

  return { delivered: true };
}

function isSmsConfigured() {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_PHONE);
}

async function sendOtpSms({ to, otp, purpose = "reset" }) {
  if (!isSmsConfigured()) return { delivered: false, reason: "sms_not_configured" };

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_PHONE;
  const text =
    purpose === "reset"
      ? `Your Service Hub admin reset code is ${otp}. It is valid for 10 minutes.`
      : `Your Service Hub admin OTP is ${otp}. It is valid for 5 minutes.`;

  const body = new URLSearchParams({
    To: to,
    From: from,
    Body: text
  });

  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "SMS delivery failed.");
  }

  return { delivered: true };
}

function formatDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (num) => String(num).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}:${pad(date.getSeconds())}`;
}

async function getAdminByLogin(login) {
  const raw = normalizeText(login);
  const clean = raw.toLowerCase();
  const phone = normalizePhone(raw);
  if (!clean) return null;
  let rows = await query(
    `
      SELECT id, username, full_name, email, phone, password_hash, role, is_active
      FROM admins
      WHERE LOWER(email) = ? OR LOWER(username) = ? OR phone = ?
         OR REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '+', ''), '(', ''), ')', '') = ?
      LIMIT 1
    `,
    [clean, clean, raw, phone]
  );
  if (rows[0]) return rows[0];

  const configuredEmail = normalizeText(process.env.ADMIN_DEFAULT_EMAIL || "").toLowerCase();
  const configuredUsername = normalizeText(process.env.ADMIN_DEFAULT_USERNAME || "").toLowerCase();
  const configuredPhone = normalizePhone(process.env.ADMIN_DEFAULT_PHONE || "");
  const matchesConfiguredDefault =
    (configuredEmail && clean === configuredEmail) ||
    (configuredUsername && clean === configuredUsername) ||
    (configuredPhone && phone && phone === configuredPhone);

  if (!matchesConfiguredDefault) return null;

  rows = await query(
    `
      SELECT id, username, full_name, email, phone, password_hash, role, is_active
      FROM admins
      ORDER BY id
      LIMIT 1
    `
  );
  return rows[0] || null;
}

async function adminLogin(req, res) {
  const username = normalizeText(req.body?.username || req.body?.email || "");
  const password = normalizeText(req.body?.password || "");
  if (!username || !password) {
    return res.status(400).json({ message: "Username/email and password are required." });
  }

  const admin = await getAdminByLogin(username);
  if (!admin || !admin.is_active) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  const match = await bcrypt.compare(password, admin.password_hash);
  if (!match) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  if (!isEmailConfigured() && process.env.NODE_ENV !== "production") {
    await query("UPDATE admins SET last_login_at = NOW() WHERE id = ?", [admin.id]);
    const token = signAdminToken({
      id: admin.id,
      role: admin.role || "staff",
      email: admin.email
    });

    return res.json({
      requiresOtp: false,
      token,
      delivery: "dev-bypass",
      admin: {
        id: admin.id,
        username: admin.username || admin.email,
        fullName: admin.full_name,
        email: admin.email,
        role: admin.role || "staff"
      }
    });
  }

  const otp = generateOtp();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  const result = await query(
    `
      INSERT INTO admin_otp (admin_id, otp_code, purpose, expires_at)
      VALUES (?, ?, 'login', ?)
    `,
    [admin.id, otp, formatDateTime(expiresAt)]
  );

  const delivery = await sendOtpEmail({ to: admin.email, otp, purpose: "login" }).catch(() => ({
    delivered: false,
    reason: "smtp_failed"
  }));

  if (!delivery.delivered) {
    return res.status(500).json({ message: "OTP delivery failed. Configure SMTP." });
  }

  return res.json({
    requiresOtp: true,
    challengeId: result.insertId,
    delivery: "email",
    admin: {
      id: admin.id,
      username: admin.username || admin.email,
      fullName: admin.full_name,
      email: admin.email,
      role: admin.role || "staff"
    }
  });
}

async function adminVerifyOtp(req, res) {
  const challengeId = Number(req.body?.challengeId);
  const otp = normalizeText(req.body?.otp || "");
  if (!challengeId || !otp) {
    return res.status(400).json({ message: "challengeId and otp are required." });
  }

  const rows = await query(
    `
      SELECT o.id, o.admin_id, o.otp_code, o.expires_at, o.used,
             a.username, a.full_name, a.email, a.role
      FROM admin_otp o
      JOIN admins a ON a.id = o.admin_id
      WHERE o.id = ? AND o.purpose = 'login'
      LIMIT 1
    `,
    [challengeId]
  );
  const record = rows[0];
  if (!record || record.used || record.otp_code !== otp) {
    return res.status(401).json({ message: "Invalid OTP." });
  }

  if (new Date(record.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ message: "OTP expired." });
  }

  await query("UPDATE admin_otp SET used = 1 WHERE id = ?", [challengeId]);
  await query("UPDATE admins SET last_login_at = NOW() WHERE id = ?", [record.admin_id]);

  const token = signAdminToken({
    id: record.admin_id,
    role: record.role || "staff",
    email: record.email
  });

  return res.json({
    token,
    admin: {
      id: record.admin_id,
      username: record.username || record.email,
      fullName: record.full_name,
      email: record.email,
      role: record.role || "staff"
    }
  });
}

async function adminResetRequest(req, res) {
  const login = normalizeText(req.body?.username || req.body?.email || "");
  if (!login) {
    return res.status(400).json({ message: "Username, email, or phone is required." });
  }

  const admin = await getAdminByLogin(login);
  if (!admin) {
    return res.status(404).json({ message: "Admin not found." });
  }

  const code = generateOtp();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await query(
    `
      INSERT INTO admin_otp (admin_id, otp_code, purpose, expires_at)
      VALUES (?, ?, 'reset', ?)
    `,
    [admin.id, code, formatDateTime(expiresAt)]
  );

  const useSms = isPhone(login) && admin.phone;
  const delivery = await (useSms
    ? sendOtpSms({ to: admin.phone, otp: code, purpose: "reset" })
    : sendOtpEmail({ to: admin.email, otp: code, purpose: "reset" })
  ).catch((err) => ({
    delivered: false,
    reason: useSms ? "sms_failed" : "smtp_failed",
    error: err?.message || ""
  }));
  if (!delivery.delivered) {
    return res.status(500).json({
      message: useSms ? "Reset delivery failed. Configure SMS provider." : "Reset delivery failed. Configure SMTP."
    });
  }

  return res.json({
    message: "Reset code generated.",
    delivery: useSms ? "sms" : "email"
  });
}

async function adminResetConfirm(req, res) {
  const login = normalizeText(req.body?.username || req.body?.email || "");
  const resetCode = normalizeText(req.body?.resetCode || "");
  const newPassword = normalizeText(req.body?.newPassword || "");
  if (!login || !resetCode || !newPassword) {
    return res.status(400).json({ message: "Username/email, reset code, and new password are required." });
  }

  const admin = await getAdminByLogin(login);
  if (!admin) {
    return res.status(404).json({ message: "Admin not found." });
  }

  const rows = await query(
    `
      SELECT id, expires_at, used
      FROM admin_otp
      WHERE admin_id = ? AND otp_code = ? AND purpose = 'reset'
      ORDER BY created_at DESC
      LIMIT 1
    `,
    [admin.id, resetCode]
  );
  const record = rows[0];
  if (!record || record.used) {
    return res.status(400).json({ message: "Invalid reset code." });
  }
  if (new Date(record.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ message: "Reset code expired." });
  }

  const hash = await bcrypt.hash(newPassword, 10);
  await query("UPDATE admins SET password_hash = ? WHERE id = ?", [hash, admin.id]);
  await query("UPDATE admin_otp SET used = 1 WHERE id = ?", [record.id]);

  return res.json({ message: "Password updated successfully." });
}

async function adminChangeAccount(req, res) {
  const previousLogin = normalizeText(req.body?.previousLogin || "");
  const resetCode = normalizeText(req.body?.resetCode || "");
  const newUsername = normalizeText(req.body?.newUsername || "").toLowerCase();
  const newEmail = normalizeText(req.body?.newEmail || "").toLowerCase();
  const newPhone = normalizePhone(req.body?.newPhone || "");
  const newPassword = normalizeText(req.body?.newPassword || "");

  if (!previousLogin || !resetCode || !newUsername || !newEmail || !newPhone || !newPassword) {
    return res.status(400).json({
      message: "Previous admin identifier, reset code, new username, new email, new phone, and new password are required."
    });
  }
  if (!isEmail(newEmail)) {
    return res.status(400).json({ message: "Enter a valid new email address." });
  }
  if (!isPhone(newPhone)) {
    return res.status(400).json({ message: "Enter a valid new phone number." });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ message: "New password must be at least 6 characters." });
  }

  const admin = await getAdminByLogin(previousLogin);
  if (!admin) {
    return res.status(404).json({ message: "Previous admin identifier is incorrect." });
  }

  const resetRows = await query(
    `
      SELECT id, expires_at, used
      FROM admin_otp
      WHERE admin_id = ? AND otp_code = ? AND purpose = 'reset'
      ORDER BY created_at DESC
      LIMIT 1
    `,
    [admin.id, resetCode]
  );
  const record = resetRows[0];
  if (!record || record.used) {
    return res.status(400).json({ message: "Invalid reset code." });
  }
  if (new Date(record.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ message: "Reset code expired." });
  }

  const usernameRows = await query(
    "SELECT id FROM admins WHERE LOWER(username) = ? AND id <> ? LIMIT 1",
    [newUsername, admin.id]
  );
  if (usernameRows.length) {
    return res.status(400).json({ message: "This username is already in use." });
  }

  const emailRows = await query(
    "SELECT id FROM admins WHERE LOWER(email) = ? AND id <> ? LIMIT 1",
    [newEmail, admin.id]
  );
  if (emailRows.length) {
    return res.status(400).json({ message: "This email is already in use." });
  }

  const phoneRows = await query(
    `
      SELECT id
      FROM admins
      WHERE id <> ?
        AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(phone, ''), ' ', ''), '-', ''), '+', ''), '(', ''), ')', '') = ?
      LIMIT 1
    `,
    [admin.id, newPhone]
  );
  if (phoneRows.length) {
    return res.status(400).json({ message: "This phone number is already in use." });
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await query(
    `
      UPDATE admins
      SET username = ?, email = ?, phone = ?, password_hash = ?
      WHERE id = ?
    `,
    [newUsername, newEmail, newPhone, passwordHash, admin.id]
  );
  await query("UPDATE admin_otp SET used = 1 WHERE id = ?", [record.id]);

  return res.json({
    message: "Admin access updated successfully.",
    admin: {
      id: admin.id,
      username: newUsername,
      email: newEmail,
      phone: newPhone
    }
  });
}

async function listAdminUsers(req, res, next) {
  try {
    const rows = await query(
      `
        SELECT id, username, full_name, email, role, is_active, created_at
        FROM admins
        ORDER BY created_at DESC
      `
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
}

async function updateAdminRole(req, res, next) {
  try {
    const adminId = Number(req.params.id);
    const role = normalizeText(req.body?.role || "");
    if (!adminId || !role) {
      return res.status(400).json({ message: "Admin id and role are required." });
    }
    const result = await query("UPDATE admins SET role = ? WHERE id = ?", [role, adminId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Admin not found." });
    }
    return res.json({ message: "Role updated." });
  } catch (err) {
    return next(err);
  }
}

async function listAdminActivity(req, res, next) {
  try {
    const limit = Math.min(Number(req.query.limit || 40), 200);
    const rows = await query(
      `
        SELECT id,
               admin_id,
               actor_name AS actor,
               actor_role AS role,
               action,
               details,
               created_at AS timestamp
        FROM admin_activity
        ORDER BY created_at DESC
        LIMIT ?
      `,
      [limit]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
}

async function createAdminActivity(req, res, next) {
  try {
    const actor = normalizeText(req.body?.actor || "system");
    const role = normalizeText(req.body?.role || "staff");
    const action = normalizeText(req.body?.action || "");
    const details = normalizeText(req.body?.details || "");
    const adminId = req.admin?.id || req.body?.adminId || null;
    if (!action) {
      return res.status(400).json({ message: "Action is required." });
    }
    await query(
      `
        INSERT INTO admin_activity (admin_id, actor_name, actor_role, action, details)
        VALUES (?, ?, ?, ?, ?)
      `,
      [adminId, actor, role, action, details]
    );
    return res.status(201).json({ message: "Activity logged." });
  } catch (err) {
    return next(err);
  }
}

async function clearAdminActivity(req, res, next) {
  try {
    await query("DELETE FROM admin_activity");
    return res.json({ message: "Activity log cleared." });
  } catch (err) {
    return next(err);
  }
}

async function adminOverview(req, res, next) {
  try {
    const totalUsersRow = await query("SELECT COUNT(*) AS count FROM users");
    const totalProvidersRow = await query("SELECT COUNT(*) AS count FROM providers");
    const totalRequestsRow = await query("SELECT COUNT(*) AS count FROM service_requests");
    const completedRow = await query(
      "SELECT COUNT(*) AS count FROM service_requests WHERE status = 'Completed'"
    );

    const totalUsers = totalUsersRow[0]?.count || 0;
    const totalProviders = totalProvidersRow[0]?.count || 0;
    const totalRequests = totalRequestsRow[0]?.count || 0;
    const completedRequests = completedRow[0]?.count || 0;
    const commissionPercentage = await getCurrentCommissionPercentage();
    const estimatedRevenue = applyCommission(completedRequests * 799, commissionPercentage);

    const now = new Date();
    const startMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const currentMonthRow = await query(
      `
        SELECT COUNT(*) AS count
        FROM service_requests
        WHERE created_at >= ? AND created_at < ?
      `,
      [formatDateTime(startMonth), formatDateTime(new Date(startMonth.getFullYear(), startMonth.getMonth() + 1, 1))]
    );
    const prevMonthRow = await query(
      `
        SELECT COUNT(*) AS count
        FROM service_requests
        WHERE created_at >= ? AND created_at < ?
      `,
      [formatDateTime(startPrev), formatDateTime(startMonth)]
    );

    const currentMonthOrders = currentMonthRow[0]?.count || 0;
    const prevMonthOrders = prevMonthRow[0]?.count || 0;
    const ordersTrend =
      prevMonthOrders === 0 ? (currentMonthOrders > 0 ? 100 : 0) : ((currentMonthOrders - prevMonthOrders) / prevMonthOrders) * 100;

    return res.json({
      source: "Database",
      data: {
        kpis: {
          sales: totalRequests,
          earnings: estimatedRevenue,
          visitors: totalUsers,
          orders: totalRequests,
          salesTrend: ordersTrend,
          earningsTrend: ordersTrend,
          visitorsTrend: 0,
          ordersTrend
        },
        totals: {
          totalUsers,
          totalProviders,
          totalRequests,
          completedRequests,
          estimatedRevenue,
          commissionPercentage
        }
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function adminTrend(req, res, next) {
  try {
    const range = Math.min(Number(req.query.range || 12), 24);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - (range - 1), 1);
    const rows = await query(
      `
        SELECT YEAR(created_at) AS year, MONTH(created_at) AS month, COUNT(*) AS count
        FROM service_requests
        WHERE created_at >= ?
        GROUP BY YEAR(created_at), MONTH(created_at)
        ORDER BY YEAR(created_at), MONTH(created_at)
      `,
      [formatDateTime(start)]
    );

    const monthMap = new Map();
    rows.forEach((row) => {
      const key = `${row.year}-${String(row.month).padStart(2, "0")}`;
      monthMap.set(key, row.count);
    });

    const trendPoints = [];
    for (let i = 0; i < range; i += 1) {
      const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      trendPoints.push({
        label: d.toLocaleDateString(undefined, { month: "short" }),
        value: monthMap.get(key) || 0
      });
    }

    return res.json({
      source: "Database",
      data: {
        trendPoints
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function adminBrowserUsage(req, res, next) {
  try {
    return res.json({
      source: "Database",
      data: {
        browserUsage: []
      }
    });
  } catch (err) {
    return next(err);
  }
}

function estimateBookingAmount(serviceName, status) {
  const label = (serviceName || "").toLowerCase();
  const amountMap = [
    ["electric", 799],
    ["plumb", 699],
    ["ac", 899],
    ["clean", 599],
    ["carp", 749],
    ["pest", 649],
    ["paint", 899],
    ["repair", 749]
  ];
  const hit = amountMap.find(([needle]) => label.includes(needle));
  const base = hit ? hit[1] : 699;
  return status === "Completed" ? base : base;
}

function applyCommission(amount, commissionPercentage) {
  const gross = Number(amount) || 0;
  const rate = Number(commissionPercentage) || 0;
  return Math.round((gross * rate) / 100);
}

async function getCurrentCommissionPercentage() {
  const rows = await query(
    "SELECT commission_percentage FROM commission_settings ORDER BY id DESC LIMIT 1"
  );
  return Number(rows[0]?.commission_percentage ?? 10) || 0;
}

function formatBookingCode(id) {
  const clean = String(id || "").replace(/[^a-zA-Z0-9]/g, "");
  return `#BK${clean.slice(0, 6).toUpperCase() || "000000"}`;
}

async function adminDashboardData(req, res, next) {
  try {
    const bookingRows = await query("SELECT COUNT(*) AS count FROM service_requests");
    const providerRows = await query("SELECT COUNT(*) AS count FROM providers");
    const customerRows = await query("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'");
    const revenueRows = await query(
      "SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status = 'Completed'"
    );
    const commissionRows = await query(
      "SELECT commission_percentage, updated_at FROM commission_settings ORDER BY id DESC LIMIT 1"
    );
    const completedRequestsRows = await query(
      "SELECT category, status FROM service_requests WHERE status = 'Completed'"
    );
    const recentRows = await query(
      `
        SELECT id, customer_name, category, status, created_at
        FROM service_requests
        ORDER BY created_at DESC
        LIMIT 5
      `
    );

    const currentCommission = Number(commissionRows[0]?.commission_percentage ?? 10) || 0;
    const grossRevenue = Number(revenueRows[0]?.total || 0);
    const fallbackGrossRevenue = completedRequestsRows.reduce((sum, row) => {
      return sum + estimateBookingAmount(row.category, row.status);
    }, 0);
    const commissionBase = grossRevenue > 0 ? grossRevenue : fallbackGrossRevenue;
    const commissionRevenue = applyCommission(commissionBase, currentCommission);
    const recentBookings = recentRows.map((row) => ({
      id: row.id,
      customerName: row.customer_name,
      service: row.category,
      amount: estimateBookingAmount(row.category, row.status),
      commissionAmount: applyCommission(estimateBookingAmount(row.category, row.status), currentCommission),
      netAmount:
        estimateBookingAmount(row.category, row.status) -
        applyCommission(estimateBookingAmount(row.category, row.status), currentCommission),
      status: row.status || "Pending",
      createdAt: row.created_at
    }));

    return res.json({
      source: "Database",
      data: {
        totals: {
          bookings: bookingRows[0]?.count || 0,
          providers: providerRows[0]?.count || 0,
          customers: customerRows[0]?.count || 0,
          earnings: commissionRevenue,
          grossEarnings: grossRevenue > 0 ? grossRevenue : fallbackGrossRevenue
        },
        commission: {
          current: Number(currentCommission) || 0,
          updatedAt: commissionRows[0]?.updated_at || null
        },
        recentBookings
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function getCommissionSettings(req, res, next) {
  try {
    const rows = await query(
      "SELECT commission_percentage, updated_at FROM commission_settings ORDER BY id DESC LIMIT 1"
    );
    const current = rows[0] || { commission_percentage: 10, updated_at: null };
    return res.json({
      commission: {
        current: Number(current.commission_percentage) || 0,
        updatedAt: current.updated_at || null
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateCommissionSettings(req, res, next) {
  try {
    const commission = Number(req.body?.commission);
    if (!Number.isFinite(commission) || commission < 0 || commission > 100) {
      return res.status(400).json({ message: "Commission must be between 0 and 100." });
    }

    const current = await query("SELECT id FROM commission_settings ORDER BY id DESC LIMIT 1");
    if (current.length) {
      await query(
        "UPDATE commission_settings SET commission_percentage = ?, updated_by_admin_id = ? WHERE id = ?",
        [commission, req.admin?.id || null, current[0].id]
      );
    } else {
      await query(
        "INSERT INTO commission_settings (commission_percentage, updated_by_admin_id) VALUES (?, ?)",
        [commission, req.admin?.id || null]
      );
    }

    return res.json({
      message: "Commission updated successfully.",
      commission: {
        current: commission,
        updatedAt: new Date().toISOString()
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function adminBookings(req, res, next) {
  try {
    const commissionRows = await query(
      "SELECT commission_percentage FROM commission_settings ORDER BY id DESC LIMIT 1"
    );
    const currentCommission = Number(commissionRows[0]?.commission_percentage ?? 10) || 0;
    const rows = await query(
      `
        SELECT
          r.id,
          r.customer_name,
          r.phone,
          r.category,
          r.status,
          r.details,
          r.created_at,
          (
            SELECT p.full_name
            FROM request_provider_links l
            JOIN providers p ON p.id = l.provider_id
            WHERE l.request_id = r.id
            ORDER BY l.linked_at DESC
            LIMIT 1
          ) AS provider_name
        FROM service_requests r
        ORDER BY r.created_at DESC
      `
    );

    const bookings = rows.map((row) => ({
      id: row.id,
      bookingCode: formatBookingCode(row.id),
      customerName: row.customer_name,
      phone: row.phone,
      service: row.category,
      providerName: row.provider_name || "Unassigned",
      createdAt: row.created_at,
      amount: estimateBookingAmount(row.category, row.status),
      commissionAmount: applyCommission(estimateBookingAmount(row.category, row.status), currentCommission),
      netAmount:
        estimateBookingAmount(row.category, row.status) -
        applyCommission(estimateBookingAmount(row.category, row.status), currentCommission),
      status: row.status || "Pending",
      subtitle: row.details || row.category || "Service booking"
    }));

    const summary = {
      total: bookings.length,
      pending: bookings.filter((item) => (item.status || "").toLowerCase() === "pending").length,
      completed: bookings.filter((item) => (item.status || "").toLowerCase() === "completed").length,
      cancelled: bookings.filter((item) => (item.status || "").toLowerCase() === "cancelled").length
    };

    const services = Array.from(new Set(rows.map((row) => row.category).filter(Boolean))).sort((a, b) =>
      String(a).localeCompare(String(b))
    );

    return res.json({
      summary,
      services,
      bookings
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  adminLogin,
  adminVerifyOtp,
  adminResetRequest,
  adminResetConfirm,
  adminChangeAccount,
  listAdminUsers,
  updateAdminRole,
  listAdminActivity,
  createAdminActivity,
  clearAdminActivity,
  adminOverview,
  adminTrend,
  adminBrowserUsage,
  adminDashboardData,
  getCommissionSettings,
  updateCommissionSettings,
  adminBookings
};
