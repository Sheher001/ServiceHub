const mysql = require("mysql2/promise");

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

async function initSchema() {
  await query(`
    CREATE TABLE IF NOT EXISTS admins (
      id INT AUTO_INCREMENT PRIMARY KEY,
      full_name VARCHAR(120) NOT NULL,
      email VARCHAR(160) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS admin_otp (
      id INT AUTO_INCREMENT PRIMARY KEY,
      admin_id INT NOT NULL,
      otp_code VARCHAR(10) NOT NULL,
      purpose VARCHAR(20) NOT NULL DEFAULT 'login',
      expires_at DATETIME NOT NULL,
      used TINYINT(1) DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_admin_otp_admin (admin_id),
      CONSTRAINT fk_admin_otp_admin FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS providers (
      id CHAR(36) PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      business_name VARCHAR(160),
      email VARCHAR(160) NOT NULL,
      phone VARCHAR(30) NOT NULL,
      category VARCHAR(120) NOT NULL,
      area VARCHAR(160) NOT NULL,
      experience VARCHAR(20),
      service_mode VARCHAR(60),
      base_price VARCHAR(40),
      availability VARCHAR(80),
      portfolio VARCHAR(255),
      description TEXT,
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
      document_names TEXT,
      profile_image_name VARCHAR(255),
      document_status VARCHAR(60),
      verification_status VARCHAR(80),
      onboarding_stage VARCHAR(80),
      admin_rejection_reason TEXT,
      active TINYINT(1) DEFAULT 0,
      can_serve_customers TINYINT(1) DEFAULT 0,
      submitted_to_admin_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_provider_category (category),
      INDEX idx_provider_area (area)
    )
  `);

  await query(`
    ALTER TABLE providers
    ADD COLUMN IF NOT EXISTS admin_rejection_reason TEXT
  `).catch(async () => {
    const columns = await query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'providers'
        AND COLUMN_NAME = 'admin_rejection_reason'
    `);
    if (!columns.length) {
      await query("ALTER TABLE providers ADD COLUMN admin_rejection_reason TEXT");
    }
  });

  const providerColumns = [
    ["business_name", "VARCHAR(160)"],
    ["alternate_phone", "VARCHAR(30)"],
    ["city", "VARCHAR(100)"],
    ["pin_code", "VARCHAR(10)"],
    ["address_line", "VARCHAR(255)"],
    ["service_catalog", "TEXT"],
    ["appointment_days", "VARCHAR(120)"],
    ["appointment_start", "VARCHAR(20)"],
    ["appointment_end", "VARCHAR(20)"],
    ["slot_duration", "VARCHAR(20)"],
    ["pricing_note", "VARCHAR(255)"],
    ["store_address", "VARCHAR(255)"],
    ["document_names", "TEXT"],
    ["profile_image_name", "VARCHAR(255)"]
  ];

  for (const [column, definition] of providerColumns) {
    await query(`
      ALTER TABLE providers
      ADD COLUMN IF NOT EXISTS ${column} ${definition}
    `).catch(async () => {
      const columns = await query(`
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'providers'
          AND COLUMN_NAME = ?
      `, [column]);
      if (!columns.length) {
        await query(`ALTER TABLE providers ADD COLUMN ${column} ${definition}`);
      }
    });
  }

  await query(`
    CREATE TABLE IF NOT EXISTS service_requests (
      id CHAR(36) PRIMARY KEY,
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
    CREATE TABLE IF NOT EXISTS request_provider_links (
      id INT AUTO_INCREMENT PRIMARY KEY,
      request_id CHAR(36) NOT NULL,
      provider_id CHAR(36) NOT NULL,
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
}

module.exports = {
  pool,
  query,
  initSchema
};
