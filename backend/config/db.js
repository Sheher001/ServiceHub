const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");

const config = {
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "servicehub",
  port: Number(process.env.DB_PORT || 3306),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};

const pool = mysql.createPool(config);

async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

async function ensureColumn(table, column, definition) {
  const rows = await query(
    `
      SELECT COUNT(*) as count
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND COLUMN_NAME = ?
    `,
    [table, column]
  );
  const exists = rows?.[0]?.count > 0;
  if (exists) return;
  await query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

async function initSchema() {
  await query(`
    CREATE TABLE IF NOT EXISTS categories (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL UNIQUE,
      description TEXT,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS providers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      full_name VARCHAR(120) NOT NULL,
      email VARCHAR(160) NOT NULL,
      phone VARCHAR(30) NOT NULL,
      category_id INT DEFAULT NULL,
      service_area VARCHAR(160) NOT NULL,
      experience_years INT DEFAULT 0,
      service_mode VARCHAR(60),
      starting_price VARCHAR(40),
      availability VARCHAR(80),
      portfolio_url VARCHAR(255),
      description TEXT,
      bank_name VARCHAR(120),
      account_holder VARCHAR(120),
      account_number VARCHAR(60),
      ifsc_code VARCHAR(20),
      upi_id VARCHAR(80),
      document_names TEXT,
      profile_image_name VARCHAR(200),
      gst_number VARCHAR(60),
      emergency_contact VARCHAR(30),
      languages VARCHAR(160),
      team_size VARCHAR(20),
      alternate_phone VARCHAR(30),
      city VARCHAR(100),
      pin_code VARCHAR(10),
      address_line VARCHAR(255),
      service_catalog TEXT,
      appointment_days VARCHAR(120),
      appointment_start VARCHAR(20),
      appointment_end VARCHAR(20),
      slot_duration VARCHAR(20),
      pricing_note VARCHAR(255),
      store_address VARCHAR(255),
      document_status VARCHAR(60),
      verification_status VARCHAR(80),
      onboarding_stage VARCHAR(80),
      admin_rejection_reason TEXT,
      is_active TINYINT(1) DEFAULT 0,
      can_serve_customers TINYINT(1) DEFAULT 0,
      submitted_to_admin_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_provider_category (category_id),
      INDEX idx_provider_area (service_area)
    )
  `);

  await ensureColumn("providers", "bank_name", "VARCHAR(120) DEFAULT NULL");
  await ensureColumn("providers", "account_holder", "VARCHAR(120) DEFAULT NULL");
  await ensureColumn("providers", "account_number", "VARCHAR(60) DEFAULT NULL");
  await ensureColumn("providers", "ifsc_code", "VARCHAR(20) DEFAULT NULL");
  await ensureColumn("providers", "upi_id", "VARCHAR(80) DEFAULT NULL");
  await ensureColumn("providers", "document_names", "TEXT");
  await ensureColumn("providers", "profile_image_name", "VARCHAR(200) DEFAULT NULL");
  await ensureColumn("providers", "gst_number", "VARCHAR(60) DEFAULT NULL");
  await ensureColumn("providers", "emergency_contact", "VARCHAR(30) DEFAULT NULL");
  await ensureColumn("providers", "languages", "VARCHAR(160) DEFAULT NULL");
  await ensureColumn("providers", "team_size", "VARCHAR(20) DEFAULT NULL");
  await ensureColumn("providers", "alternate_phone", "VARCHAR(30) DEFAULT NULL");
  await ensureColumn("providers", "city", "VARCHAR(100) DEFAULT NULL");
  await ensureColumn("providers", "pin_code", "VARCHAR(10) DEFAULT NULL");
  await ensureColumn("providers", "address_line", "VARCHAR(255) DEFAULT NULL");
  await ensureColumn("providers", "service_catalog", "TEXT");
  await ensureColumn("providers", "appointment_days", "VARCHAR(120) DEFAULT NULL");
  await ensureColumn("providers", "appointment_start", "VARCHAR(20) DEFAULT NULL");
  await ensureColumn("providers", "appointment_end", "VARCHAR(20) DEFAULT NULL");
  await ensureColumn("providers", "slot_duration", "VARCHAR(20) DEFAULT NULL");
  await ensureColumn("providers", "pricing_note", "VARCHAR(255) DEFAULT NULL");
  await ensureColumn("providers", "store_address", "VARCHAR(255) DEFAULT NULL");
  await ensureColumn("providers", "admin_rejection_reason", "TEXT");

  await query(`
    CREATE TABLE IF NOT EXISTS admins (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(80) DEFAULT NULL,
      full_name VARCHAR(100) NOT NULL,
      email VARCHAR(120) NOT NULL UNIQUE,
      phone VARCHAR(20) DEFAULT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(40) NOT NULL DEFAULT 'super_admin',
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      last_login_at DATETIME DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await ensureColumn("admins", "username", "VARCHAR(80) DEFAULT NULL");
  await ensureColumn("admins", "phone", "VARCHAR(20) DEFAULT NULL");
  await ensureColumn("admins", "role", "VARCHAR(40) NOT NULL DEFAULT 'super_admin'");
  await ensureColumn("admins", "is_active", "TINYINT(1) NOT NULL DEFAULT 1");
  await ensureColumn("admins", "last_login_at", "DATETIME DEFAULT NULL");

  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      full_name VARCHAR(120) NOT NULL,
      email VARCHAR(120) NOT NULL UNIQUE,
      phone VARCHAR(20) DEFAULT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('customer', 'provider') NOT NULL DEFAULT 'customer',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS admin_otp (
      id INT AUTO_INCREMENT PRIMARY KEY,
      admin_id INT NOT NULL,
      otp_code VARCHAR(6) NOT NULL,
      purpose VARCHAR(20) NOT NULL DEFAULT 'login',
      expires_at DATETIME NOT NULL,
      used TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_admin_otp_admin FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    )
  `);
  await ensureColumn("admin_otp", "purpose", "VARCHAR(20) NOT NULL DEFAULT 'login'");

  await query(`
    CREATE TABLE IF NOT EXISTS admin_activity (
      id INT AUTO_INCREMENT PRIMARY KEY,
      admin_id INT DEFAULT NULL,
      actor_name VARCHAR(120) NOT NULL,
      actor_role VARCHAR(40) DEFAULT 'staff',
      action VARCHAR(160) NOT NULL,
      details TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_admin_activity_admin (admin_id),
      INDEX idx_admin_activity_created (created_at),
      CONSTRAINT fk_admin_activity_admin FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE SET NULL
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS admin_broadcasts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      admin_id INT DEFAULT NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_admin_broadcasts_admin FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE SET NULL
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS service_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      customer_name VARCHAR(120) NOT NULL,
      phone VARCHAR(30) NOT NULL,
      category VARCHAR(120) NOT NULL,
      address VARCHAR(200) NOT NULL,
      service_date DATE NULL,
      details TEXT,
      status VARCHAR(40) DEFAULT 'Pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_request_category (category),
      INDEX idx_request_phone (phone)
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS services (
      id INT AUTO_INCREMENT PRIMARY KEY,
      service_name VARCHAR(120) NOT NULL,
      category VARCHAR(120) DEFAULT NULL,
      description TEXT,
      base_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      status VARCHAR(30) NOT NULL DEFAULT 'active',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS bookings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      request_id INT DEFAULT NULL,
      customer_name VARCHAR(120) DEFAULT NULL,
      provider_id INT DEFAULT NULL,
      service_id INT DEFAULT NULL,
      scheduled_at DATETIME DEFAULT NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'Pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_booking_provider (provider_id),
      INDEX idx_booking_service (service_id),
      CONSTRAINT fk_booking_request FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE SET NULL,
      CONSTRAINT fk_booking_provider FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE SET NULL,
      CONSTRAINT fk_booking_service FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      booking_id INT NOT NULL,
      amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      method VARCHAR(40) DEFAULT NULL,
      status VARCHAR(40) NOT NULL DEFAULT 'Pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_payment_booking (booking_id),
      CONSTRAINT fk_payment_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS reviews (
      id INT AUTO_INCREMENT PRIMARY KEY,
      booking_id INT NOT NULL,
      rating INT NOT NULL DEFAULT 0,
      comment TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_review_booking (booking_id),
      CONSTRAINT fk_review_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS request_provider_links (
      id INT AUTO_INCREMENT PRIMARY KEY,
      request_id INT NOT NULL,
      provider_id INT NOT NULL,
      status VARCHAR(40) DEFAULT 'Linked',
      linked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_request_provider (request_id, provider_id),
      INDEX idx_link_provider (provider_id),
      INDEX idx_link_request (request_id),
      CONSTRAINT fk_link_request FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      CONSTRAINT fk_link_provider FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS commission_settings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      commission_percentage DECIMAL(5,2) NOT NULL DEFAULT 10.00,
      updated_by_admin_id INT DEFAULT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const commissionRows = await query("SELECT id FROM commission_settings ORDER BY id ASC LIMIT 1");
  if (!commissionRows.length) {
    await query("INSERT INTO commission_settings (commission_percentage) VALUES (10.00)");
  }

  const defaultEmail = process.env.ADMIN_DEFAULT_EMAIL || "admin@servicehub.com";
  const defaultPassword = process.env.ADMIN_DEFAULT_PASSWORD || "admin123";
  const defaultName = process.env.ADMIN_DEFAULT_NAME || "Admin User";
  const defaultUsername = process.env.ADMIN_DEFAULT_USERNAME || "admin";
  const defaultPhone = process.env.ADMIN_DEFAULT_PHONE || null;
  const forceReset = String(process.env.ADMIN_FORCE_RESET_DEFAULT || "false").toLowerCase() === "true";
  const legacyDefaultAdminHash = "$2y$10$5jE6LSB6L6pMe3N3mSkx.eh4xH8.5WdQv5h8tqWsLhY2mVY2W1M7G";

  await query(
    `
      UPDATE admins
      SET username = COALESCE(NULLIF(username, ''), ?),
          full_name = COALESCE(NULLIF(full_name, ''), ?),
          phone = COALESCE(NULLIF(phone, ''), ?),
          role = COALESCE(role, 'super_admin')
      WHERE email = ? AND (username IS NULL OR username = '')
    `,
    [defaultUsername, defaultName, defaultPhone, defaultEmail]
  );

  const existingAdmins = await query("SELECT id, username, email FROM admins ORDER BY id LIMIT 2");
  if (!existingAdmins.length) {
    const passwordHash = await bcrypt.hash(defaultPassword, 10);
    await query(
      `
        INSERT INTO admins (username, full_name, email, password_hash, role, is_active)
        VALUES (?, ?, ?, ?, 'super_admin', 1)
      `,
      [defaultUsername, defaultName, defaultEmail, passwordHash]
    );
  } else if (
    existingAdmins.length === 1 &&
    defaultEmail &&
    defaultEmail.toLowerCase() !== "admin@servicehub.com" &&
    String(existingAdmins[0].email || "").toLowerCase() === "admin@servicehub.com"
  ) {
    await query(
      `
        UPDATE admins
        SET email = ?,
            username = COALESCE(NULLIF(username, ''), ?),
            full_name = COALESCE(NULLIF(full_name, ''), ?),
            phone = COALESCE(NULLIF(phone, ''), ?),
            role = COALESCE(role, 'super_admin'),
            is_active = 1
        WHERE id = ?
      `,
      [defaultEmail, defaultUsername, defaultName, defaultPhone, existingAdmins[0].id]
    );
  } else if (forceReset) {
    const passwordHash = await bcrypt.hash(defaultPassword, 10);
    await query(
      `
        UPDATE admins
        SET password_hash = ?, is_active = 1, username = COALESCE(NULLIF(username, ''), ?),
            full_name = COALESCE(NULLIF(full_name, ''), ?), phone = COALESCE(NULLIF(phone, ''), ?)
        WHERE email = ?
      `,
      [passwordHash, defaultUsername, defaultName, defaultPhone, defaultEmail]
    );
  } else {
    const legacyAdmins = await query(
      `
        SELECT id
        FROM admins
        WHERE email = ? AND (username = ? OR username IS NULL OR username = '')
          AND password_hash = ?
      `,
      [defaultEmail, defaultUsername, legacyDefaultAdminHash]
    );

    if (legacyAdmins.length) {
      const passwordHash = await bcrypt.hash(defaultPassword, 10);
      await query(
        `
          UPDATE admins
          SET password_hash = ?, is_active = 1,
              username = COALESCE(NULLIF(username, ''), ?),
              full_name = COALESCE(NULLIF(full_name, ''), ?),
              phone = COALESCE(NULLIF(phone, ''), ?)
          WHERE id = ?
        `,
        [passwordHash, defaultUsername, defaultName, defaultPhone, legacyAdmins[0].id]
      );
    }
  }
}

module.exports = {
  pool,
  query,
  initSchema
};
