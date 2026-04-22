const { query } = require("../config/db");

function normalizeText(value) {
  return (value || "").toString().trim();
}

function normalizeLike(value) {
  const cleaned = normalizeText(value).toLowerCase();
  return cleaned ? `%${cleaned}%` : "%";
}

async function createProvider(req, res, next) {
  try {
    const payload = {
      id: req.body.id,
      name: normalizeText(req.body.name),
      business_name: normalizeText(req.body.business_name || req.body.businessName),
      email: normalizeText(req.body.email),
      phone: normalizeText(req.body.phone),
      category: normalizeText(req.body.category),
      area: normalizeText(req.body.area),
      experience: normalizeText(req.body.experience),
      service_mode: normalizeText(req.body.service_mode || req.body.serviceMode),
      base_price: normalizeText(req.body.base_price || req.body.basePrice),
      availability: normalizeText(req.body.availability),
      portfolio: normalizeText(req.body.portfolio),
      description: normalizeText(req.body.description),
      address_line: normalizeText(req.body.address_line || req.body.addressLine),
      document_names: Array.isArray(req.body.document_names || req.body.documentNames)
        ? JSON.stringify((req.body.document_names || req.body.documentNames).map((item) => String(item || "").trim()).filter(Boolean))
        : normalizeText(req.body.document_names || req.body.documentNames),
      profile_image_name: normalizeText(req.body.profile_image_name || req.body.profileImageName),
      document_status: normalizeText(req.body.document_status || req.body.documentStatus),
      verification_status: normalizeText(req.body.verification_status || req.body.verificationStatus),
      onboarding_stage: normalizeText(req.body.onboarding_stage || req.body.onboardingStage),
      active: req.body.active ? 1 : 0,
      can_serve_customers: req.body.can_serve_customers ? 1 : 0,
      submitted_to_admin_at: req.body.submitted_to_admin_at || req.body.submittedToAdminAt || null
    };

    if (!payload.id || !payload.name || !payload.email || !payload.phone || !payload.category || !payload.area) {
      return res.status(400).json({ message: "Required provider fields are missing." });
    }

    await query(
      `
        INSERT INTO providers
          (id, name, business_name, email, phone, category, area, experience, service_mode, base_price, availability, portfolio, description,
           address_line, document_names, profile_image_name, document_status, verification_status, onboarding_stage, active, can_serve_customers, submitted_to_admin_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        payload.id,
        payload.name,
        payload.business_name || null,
        payload.email,
        payload.phone,
        payload.category,
        payload.area,
        payload.experience || null,
        payload.service_mode || null,
        payload.base_price || null,
        payload.availability || null,
        payload.portfolio || null,
        payload.description || null,
        payload.address_line || null,
        payload.document_names || null,
        payload.profile_image_name || null,
        payload.document_status || null,
        payload.verification_status || null,
        payload.onboarding_stage || null,
        payload.active,
        payload.can_serve_customers,
        payload.submitted_to_admin_at
      ]
    );

    return res.status(201).json({ message: "Provider created.", providerId: payload.id });
  } catch (err) {
    return next(err);
  }
}

async function listProviders(req, res, next) {
  try {
    const rows = await query("SELECT * FROM providers ORDER BY created_at DESC");
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
}

async function createServiceRequest(req, res, next) {
  try {
    const payload = {
      id: req.body.id,
      customer_name: normalizeText(req.body.customer_name || req.body.name),
      phone: normalizeText(req.body.phone),
      category: normalizeText(req.body.category),
      address: normalizeText(req.body.address),
      service_date: req.body.service_date || req.body.date || null,
      details: normalizeText(req.body.details),
      status: normalizeText(req.body.status || "Pending")
    };

    if (!payload.id || !payload.customer_name || !payload.phone || !payload.category || !payload.address) {
      return res.status(400).json({ message: "Required request fields are missing." });
    }

    await query(
      `
        INSERT INTO service_requests
          (id, customer_name, phone, category, address, service_date, details, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        payload.id,
        payload.customer_name,
        payload.phone,
        payload.category,
        payload.address,
        payload.service_date,
        payload.details || null,
        payload.status || "Pending"
      ]
    );

    const providerMatches = await query(
      `
        SELECT id, name, phone, category, area
        FROM providers
        WHERE active = 1
          AND can_serve_customers = 1
          AND LOWER(category) LIKE ?
          AND LOWER(area) LIKE ?
      `,
      [normalizeLike(payload.category), normalizeLike(payload.address)]
    );

    if (providerMatches.length) {
      for (const provider of providerMatches) {
        await query(
          `
            INSERT IGNORE INTO request_provider_links (request_id, provider_id, status)
            VALUES (?, ?, 'Linked')
          `,
          [payload.id, provider.id]
        );
      }
    }

    return res.status(201).json({
      message: "Request created and linked to providers.",
      requestId: payload.id,
      linkedProviders: providerMatches
    });
  } catch (err) {
    return next(err);
  }
}

async function getRequestWithProviders(req, res, next) {
  try {
    const { id } = req.params;
    const requests = await query("SELECT * FROM service_requests WHERE id = ?", [id]);
    if (!requests.length) {
      return res.status(404).json({ message: "Request not found." });
    }

    const providers = await query(
      `
        SELECT p.*
        FROM request_provider_links l
        JOIN providers p ON p.id = l.provider_id
        WHERE l.request_id = ?
        ORDER BY l.linked_at DESC
      `,
      [id]
    );

    return res.json({ request: requests[0], providers });
  } catch (err) {
    return next(err);
  }
}

async function getProviderRequests(req, res, next) {
  try {
    const { id } = req.params;
    const rows = await query(
      `
        SELECT r.*, l.status AS link_status, l.linked_at
        FROM request_provider_links l
        JOIN service_requests r ON r.id = l.request_id
        WHERE l.provider_id = ?
        ORDER BY l.linked_at DESC
      `,
      [id]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
}

async function linkRequestToProvider(req, res, next) {
  try {
    const { requestId, providerId } = req.params;
    if (!requestId || !providerId) {
      return res.status(400).json({ message: "requestId and providerId are required." });
    }

    await query(
      `
        INSERT IGNORE INTO request_provider_links (request_id, provider_id, status)
        VALUES (?, ?, 'Linked')
      `,
      [requestId, providerId]
    );

    return res.json({ message: "Request linked to provider." });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createProvider,
  listProviders,
  createServiceRequest,
  getRequestWithProviders,
  getProviderRequests,
  linkRequestToProvider
};
