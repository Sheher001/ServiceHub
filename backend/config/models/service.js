const { query } = require("../db");

function normalizeText(value) {
  return (value || "").toString().trim();
}

function normalizeLike(value) {
  const cleaned = normalizeText(value).toLowerCase();
  return cleaned ? `%${cleaned}%` : "%";
}

let providerSchemaCache = null;

async function getProviderSchema() {
  if (providerSchemaCache) return providerSchemaCache;
  const rows = await query(
    `
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'providers'
    `
  );
  const columns = new Set(rows.map((row) => row.COLUMN_NAME));
  providerSchemaCache = {
    has: (name) => columns.has(name)
  };
  return providerSchemaCache;
}

async function getOrCreateCategoryId(name) {
  const clean = normalizeText(name);
  if (!clean) return null;
  try {
    const rows = await query("SELECT id FROM categories WHERE name = ? LIMIT 1", [clean]);
    if (rows.length) return rows[0].id;
    const result = await query(
      "INSERT INTO categories (name, description, is_active) VALUES (?, '', 1)",
      [clean]
    );
    return result.insertId;
  } catch {
    return null;
  }
}

async function createProvider(payload) {
  const schema = await getProviderSchema();
  const columns = [];
  const values = [];
  const addField = (column, value) => {
    if (!schema.has(column)) return;
    columns.push(column);
    values.push(value);
  };

  const nameCol = schema.has("full_name") ? "full_name" : "name";
  addField(nameCol, payload.name);
  addField("email", payload.email);
  addField("phone", payload.phone);

  if (schema.has("category_id")) {
    const categoryId = await getOrCreateCategoryId(payload.category);
    addField("category_id", categoryId);
  } else {
    addField("category", payload.category);
  }

  const areaCol = schema.has("service_area") ? "service_area" : "area";
  addField(areaCol, payload.area);

  const expCol = schema.has("experience_years") ? "experience_years" : "experience";
  addField(expCol, payload.experience || null);
  addField("service_mode", payload.service_mode || null);

  const priceCol = schema.has("starting_price") ? "starting_price" : "base_price";
  addField(priceCol, payload.base_price || null);

  addField("availability", payload.availability || null);

  const portfolioCol = schema.has("portfolio_url") ? "portfolio_url" : "portfolio";
  addField(portfolioCol, payload.portfolio || null);

  addField("description", payload.description || null);

  addField("bank_name", payload.bank_name || null);
  addField("account_holder", payload.account_holder || null);
  addField("account_number", payload.account_number || null);
  addField("ifsc_code", payload.ifsc_code || null);
  addField("upi_id", payload.upi_id || null);
  addField("document_names", payload.document_names || null);
  addField("profile_image_name", payload.profile_image_name || null);
  addField("gst_number", payload.gst_number || null);
  addField("emergency_contact", payload.emergency_contact || null);
  addField("languages", payload.languages || null);
  addField("team_size", payload.team_size || null);
  addField("alternate_phone", payload.alternate_phone || null);
  addField("city", payload.city || null);
  addField("pin_code", payload.pin_code || null);
  addField("address_line", payload.address_line || null);
  addField("service_catalog", payload.service_catalog || null);
  addField("appointment_days", payload.appointment_days || null);
  addField("appointment_start", payload.appointment_start || null);
  addField("appointment_end", payload.appointment_end || null);
  addField("slot_duration", payload.slot_duration || null);
  addField("pricing_note", payload.pricing_note || null);
  addField("store_address", payload.store_address || null);
  addField("document_status", payload.document_status || null);
  addField("verification_status", payload.verification_status || null);
  addField("onboarding_stage", payload.onboarding_stage || null);
  addField("admin_rejection_reason", payload.admin_rejection_reason || null);

  const activeCol = schema.has("is_active") ? "is_active" : "active";
  addField(activeCol, payload.active);
  addField("can_serve_customers", payload.can_serve_customers);
  addField("submitted_to_admin_at", payload.submitted_to_admin_at);

  if (!columns.length) {
    throw new Error("Provider table schema mismatch.");
  }

  const placeholders = columns.map(() => "?").join(", ");
  const result = await query(
    `
      INSERT INTO providers (${columns.join(", ")})
      VALUES (${placeholders})
    `,
    values
  );
  return result.insertId;
}

async function listProviders() {
  const schema = await getProviderSchema();
  const columns = ["p.id"];
  if (schema.has("full_name")) {
    columns.push("p.full_name AS name");
  } else if (schema.has("name")) {
    columns.push("p.name AS name");
  }
  if (schema.has("email")) columns.push("p.email");
  if (schema.has("phone")) columns.push("p.phone");
  if (schema.has("category_id")) {
    columns.push("c.name AS category");
  } else if (schema.has("category")) {
    columns.push("p.category AS category");
  }
  if (schema.has("service_area")) {
    columns.push("p.service_area AS area");
  } else if (schema.has("area")) {
    columns.push("p.area AS area");
  }
  if (schema.has("experience_years")) {
    columns.push("p.experience_years AS experience");
  } else if (schema.has("experience")) {
    columns.push("p.experience AS experience");
  }
  if (schema.has("service_mode")) columns.push("p.service_mode");
  if (schema.has("starting_price")) {
    columns.push("p.starting_price AS base_price");
  } else if (schema.has("base_price")) {
    columns.push("p.base_price");
  }
  if (schema.has("availability")) columns.push("p.availability");
  if (schema.has("portfolio_url")) {
    columns.push("p.portfolio_url AS portfolio");
  } else if (schema.has("portfolio")) {
    columns.push("p.portfolio");
  }
  if (schema.has("description")) columns.push("p.description");
  if (schema.has("document_status")) columns.push("p.document_status");
  if (schema.has("verification_status")) columns.push("p.verification_status");
  if (schema.has("onboarding_stage")) columns.push("p.onboarding_stage");
  if (schema.has("admin_rejection_reason")) columns.push("p.admin_rejection_reason");
  if (schema.has("document_names")) columns.push("p.document_names");
  if (schema.has("profile_image_name")) columns.push("p.profile_image_name");
  if (schema.has("bank_name")) columns.push("p.bank_name");
  if (schema.has("account_holder")) columns.push("p.account_holder");
  if (schema.has("account_number")) columns.push("p.account_number");
  if (schema.has("ifsc_code")) columns.push("p.ifsc_code");
  if (schema.has("upi_id")) columns.push("p.upi_id");
  if (schema.has("gst_number")) columns.push("p.gst_number");
  if (schema.has("emergency_contact")) columns.push("p.emergency_contact");
  if (schema.has("languages")) columns.push("p.languages");
  if (schema.has("team_size")) columns.push("p.team_size");
  if (schema.has("alternate_phone")) columns.push("p.alternate_phone");
  if (schema.has("city")) columns.push("p.city");
  if (schema.has("pin_code")) columns.push("p.pin_code");
  if (schema.has("address_line")) columns.push("p.address_line");
  if (schema.has("service_catalog")) columns.push("p.service_catalog");
  if (schema.has("appointment_days")) columns.push("p.appointment_days");
  if (schema.has("appointment_start")) columns.push("p.appointment_start");
  if (schema.has("appointment_end")) columns.push("p.appointment_end");
  if (schema.has("slot_duration")) columns.push("p.slot_duration");
  if (schema.has("pricing_note")) columns.push("p.pricing_note");
  if (schema.has("store_address")) columns.push("p.store_address");

  if (schema.has("is_active")) {
    columns.push("p.is_active AS active");
  } else if (schema.has("active")) {
    columns.push("p.active");
  }
  if (schema.has("can_serve_customers")) columns.push("p.can_serve_customers");
  if (schema.has("submitted_to_admin_at")) columns.push("p.submitted_to_admin_at");
  if (schema.has("created_at")) columns.push("p.created_at");

  const baseQuery = schema.has("category_id")
    ? `
      SELECT ${columns.join(", ")}
      FROM providers p
      LEFT JOIN categories c ON c.id = p.category_id
      ORDER BY p.created_at DESC
    `
    : `
      SELECT ${columns.join(", ")}
      FROM providers p
      ORDER BY p.created_at DESC
    `;

  return query(baseQuery);
}

async function updateProvider(providerId, payload) {
  const schema = await getProviderSchema();
  const updates = [];
  const values = [];
  const addField = (field, value) => {
    if (value === undefined || value === null || value === "") return;
    if (!schema.has(field)) return;
    updates.push(`${field} = ?`);
    values.push(value);
  };

  if (schema.has("full_name")) {
    addField("full_name", payload.name);
  } else {
    addField("name", payload.name);
  }
  addField("email", payload.email);
  addField("phone", payload.phone);

  if (schema.has("category_id") && payload.category) {
    const categoryId = await getOrCreateCategoryId(payload.category);
    addField("category_id", categoryId);
  } else {
    addField("category", payload.category);
  }

  if (schema.has("service_area")) {
    addField("service_area", payload.area);
  } else {
    addField("area", payload.area);
  }

  if (schema.has("experience_years")) {
    addField("experience_years", payload.experience);
  } else {
    addField("experience", payload.experience);
  }

  addField("service_mode", payload.service_mode);

  if (schema.has("starting_price")) {
    addField("starting_price", payload.base_price);
  } else {
    addField("base_price", payload.base_price);
  }

  addField("availability", payload.availability);

  if (schema.has("portfolio_url")) {
    addField("portfolio_url", payload.portfolio);
  } else {
    addField("portfolio", payload.portfolio);
  }

  addField("description", payload.description);
  addField("bank_name", payload.bank_name);
  addField("account_holder", payload.account_holder);
  addField("account_number", payload.account_number);
  addField("ifsc_code", payload.ifsc_code);
  addField("upi_id", payload.upi_id);
  addField("document_names", payload.document_names);
  addField("profile_image_name", payload.profile_image_name);
  addField("gst_number", payload.gst_number);
  addField("emergency_contact", payload.emergency_contact);
  addField("languages", payload.languages);
  addField("team_size", payload.team_size);
  addField("alternate_phone", payload.alternate_phone);
  addField("city", payload.city);
  addField("pin_code", payload.pin_code);
  addField("address_line", payload.address_line);
  addField("service_catalog", payload.service_catalog);
  addField("appointment_days", payload.appointment_days);
  addField("appointment_start", payload.appointment_start);
  addField("appointment_end", payload.appointment_end);
  addField("slot_duration", payload.slot_duration);
  addField("pricing_note", payload.pricing_note);
  addField("store_address", payload.store_address);
  addField("document_status", payload.document_status);
  addField("verification_status", payload.verification_status);
  addField("onboarding_stage", payload.onboarding_stage);
  addField("admin_rejection_reason", payload.admin_rejection_reason);

  if (schema.has("is_active")) {
    addField("is_active", payload.active);
  } else {
    addField("active", payload.active);
  }

  addField("can_serve_customers", payload.can_serve_customers);
  addField("submitted_to_admin_at", payload.submitted_to_admin_at);

  if (!updates.length) return false;

  values.push(providerId);
  const result = await query(
    `
      UPDATE providers
      SET ${updates.join(", ")}
      WHERE id = ?
    `,
    values
  );
  return result.affectedRows > 0;
}

async function updateProviderByEmail(payload) {
  const schema = await getProviderSchema();
  const updates = [];
  const values = [];
  const addField = (field, value) => {
    if (value === undefined || value === null || value === "") return;
    if (!schema.has(field)) return;
    updates.push(`${field} = ?`);
    values.push(value);
  };

  if (schema.has("full_name")) {
    addField("full_name", payload.name);
  } else {
    addField("name", payload.name);
  }
  addField("phone", payload.phone);

  if (schema.has("category_id") && payload.category) {
    const categoryId = await getOrCreateCategoryId(payload.category);
    addField("category_id", categoryId);
  } else {
    addField("category", payload.category);
  }

  if (schema.has("service_area")) {
    addField("service_area", payload.area);
  } else {
    addField("area", payload.area);
  }

  if (schema.has("experience_years")) {
    addField("experience_years", payload.experience);
  } else {
    addField("experience", payload.experience);
  }

  addField("service_mode", payload.service_mode);

  if (schema.has("starting_price")) {
    addField("starting_price", payload.base_price);
  } else {
    addField("base_price", payload.base_price);
  }

  addField("availability", payload.availability);

  if (schema.has("portfolio_url")) {
    addField("portfolio_url", payload.portfolio);
  } else {
    addField("portfolio", payload.portfolio);
  }

  addField("description", payload.description);
  addField("bank_name", payload.bank_name);
  addField("account_holder", payload.account_holder);
  addField("account_number", payload.account_number);
  addField("ifsc_code", payload.ifsc_code);
  addField("upi_id", payload.upi_id);
  addField("document_names", payload.document_names);
  addField("profile_image_name", payload.profile_image_name);
  addField("gst_number", payload.gst_number);
  addField("emergency_contact", payload.emergency_contact);
  addField("languages", payload.languages);
  addField("team_size", payload.team_size);
  addField("alternate_phone", payload.alternate_phone);
  addField("city", payload.city);
  addField("pin_code", payload.pin_code);
  addField("address_line", payload.address_line);
  addField("service_catalog", payload.service_catalog);
  addField("appointment_days", payload.appointment_days);
  addField("appointment_start", payload.appointment_start);
  addField("appointment_end", payload.appointment_end);
  addField("slot_duration", payload.slot_duration);
  addField("pricing_note", payload.pricing_note);
  addField("store_address", payload.store_address);
  addField("document_status", payload.document_status);
  addField("verification_status", payload.verification_status);
  addField("onboarding_stage", payload.onboarding_stage);
  addField("admin_rejection_reason", payload.admin_rejection_reason);

  if (schema.has("is_active")) {
    addField("is_active", payload.active);
  } else {
    addField("active", payload.active);
  }

  addField("can_serve_customers", payload.can_serve_customers);
  addField("submitted_to_admin_at", payload.submitted_to_admin_at);

  if (!updates.length) return false;

  values.push(payload.email);
  const result = await query(
    `
      UPDATE providers
      SET ${updates.join(", ")}
      WHERE email = ?
    `,
    values
  );
  return result.affectedRows > 0;
}

async function createServiceRequest(payload) {
  const result = await query(
    `
      INSERT INTO service_requests
        (customer_name, phone, category, address, service_date, details, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    [
      payload.customer_name,
      payload.phone,
      payload.category,
      payload.address,
      payload.service_date,
      payload.details || null,
      payload.status || "Pending"
    ]
  );
  return result.insertId;
}

async function listRequests() {
  return query("SELECT * FROM service_requests ORDER BY created_at DESC");
}

async function findMatchingProviders(request) {
  const schema = await getProviderSchema();
  if (schema.has("category_id")) {
    return query(
      `
        SELECT p.id,
               ${schema.has("full_name") ? "p.full_name" : "p.name"} AS name,
               p.phone,
               c.name AS category,
               ${schema.has("service_area") ? "p.service_area" : "p.area"} AS area
        FROM providers p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${schema.has("is_active") ? "p.is_active" : "p.active"} = 1
          AND p.can_serve_customers = 1
          AND LOWER(c.name) LIKE ?
          AND LOWER(${schema.has("service_area") ? "p.service_area" : "p.area"}) LIKE ?
      `,
      [normalizeLike(request.category), normalizeLike(request.address)]
    );
  }

  return query(
    `
      SELECT id,
             ${schema.has("full_name") ? "full_name" : "name"} AS name,
             phone,
             category,
             ${schema.has("service_area") ? "service_area" : "area"} AS area
      FROM providers
      WHERE ${schema.has("is_active") ? "is_active" : "active"} = 1
        AND can_serve_customers = 1
        AND LOWER(category) LIKE ?
        AND LOWER(${schema.has("service_area") ? "service_area" : "area"}) LIKE ?
    `,
    [normalizeLike(request.category), normalizeLike(request.address)]
  );
}

async function getProviderById(providerId) {
  const schema = await getProviderSchema();
  if (schema.has("category_id")) {
    const rows = await query(
      `
        SELECT p.id,
               ${schema.has("full_name") ? "p.full_name" : "p.name"} AS name,
               p.phone,
               c.name AS category,
               ${schema.has("service_area") ? "p.service_area" : "p.area"} AS area
        FROM providers p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.id = ?
        LIMIT 1
      `,
      [providerId]
    );
    return rows[0] || null;
  }

  const rows = await query(
    `
      SELECT id,
             ${schema.has("full_name") ? "full_name" : "name"} AS name,
             phone,
             category,
             ${schema.has("service_area") ? "service_area" : "area"} AS area
      FROM providers
      WHERE id = ?
      LIMIT 1
    `,
    [providerId]
  );
  return rows[0] || null;
}

async function linkRequestToProviders(requestId, providers = []) {
  if (!providers.length) return;
  for (const provider of providers) {
    await query(
      `
        INSERT IGNORE INTO request_provider_links (request_id, provider_id, status)
        VALUES (?, ?, 'Linked')
      `,
      [requestId, provider.id]
    );
  }
}

async function getRequestWithProviders(requestId) {
  const requests = await query("SELECT * FROM service_requests WHERE id = ?", [requestId]);
  if (!requests.length) return null;
  const providers = await query(
    `
      SELECT p.*
      FROM request_provider_links l
      JOIN providers p ON p.id = l.provider_id
      WHERE l.request_id = ?
      ORDER BY l.linked_at DESC
    `,
    [requestId]
  );
  return { request: requests[0], providers };
}

async function getProviderRequests(providerId) {
  return query(
    `
      SELECT r.*, l.status AS link_status, l.linked_at
      FROM request_provider_links l
      JOIN service_requests r ON r.id = l.request_id
      WHERE l.provider_id = ?
      ORDER BY l.linked_at DESC
    `,
    [providerId]
  );
}

async function updateRequestStatus(requestId, status) {
  const result = await query(
    `
      UPDATE service_requests
      SET status = ?
      WHERE id = ?
    `,
    [status, requestId]
  );
  return result.affectedRows > 0;
}

async function linkRequestToProvider(requestId, providerId) {
  await query(
    `
      INSERT IGNORE INTO request_provider_links (request_id, provider_id, status)
      VALUES (?, ?, 'Linked')
    `,
    [requestId, providerId]
  );
}

module.exports = {
  normalizeText,
  createProvider,
  listProviders,
  updateProvider,
  updateProviderByEmail,
  createServiceRequest,
  listRequests,
  findMatchingProviders,
  getProviderById,
  linkRequestToProviders,
  getRequestWithProviders,
  getProviderRequests,
  updateRequestStatus,
  linkRequestToProvider
};
