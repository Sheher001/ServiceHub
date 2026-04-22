const serviceModel = require("../config/models/service");

function normalizeDateTime(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (num) => String(num).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}:${pad(date.getSeconds())}`;
}

function buildProviderPayload(body) {
  return {
    id: body.id,
    name: serviceModel.normalizeText(body.name),
    email: serviceModel.normalizeText(body.email),
    phone: serviceModel.normalizeText(body.phone),
    category: serviceModel.normalizeText(body.category),
    area: serviceModel.normalizeText(body.area),
    experience: serviceModel.normalizeText(body.experience),
    service_mode: serviceModel.normalizeText(body.service_mode || body.serviceMode),
    base_price: serviceModel.normalizeText(body.base_price || body.basePrice),
    availability: serviceModel.normalizeText(body.availability),
    portfolio: serviceModel.normalizeText(body.portfolio),
    description: serviceModel.normalizeText(body.description),
    bank_name: serviceModel.normalizeText(body.bank_name || body.bankName),
    account_holder: serviceModel.normalizeText(body.account_holder || body.accountHolder),
    account_number: serviceModel.normalizeText(body.account_number || body.accountNumber),
    ifsc_code: serviceModel.normalizeText(body.ifsc_code || body.ifscCode),
    upi_id: serviceModel.normalizeText(body.upi_id || body.upiId),
    document_names: serviceModel.normalizeText(
      body.document_names ||
        (Array.isArray(body.documentNames) ? JSON.stringify(body.documentNames) : body.documentNames)
    ),
    profile_image_name: serviceModel.normalizeText(body.profile_image_name || body.profileImageName),
    gst_number: serviceModel.normalizeText(body.gst_number || body.gstNumber),
    emergency_contact: serviceModel.normalizeText(body.emergency_contact || body.emergencyContact),
    languages: serviceModel.normalizeText(body.languages),
    team_size: serviceModel.normalizeText(body.team_size || body.teamSize),
    alternate_phone: serviceModel.normalizeText(body.alternate_phone || body.alternatePhone),
    city: serviceModel.normalizeText(body.city),
    pin_code: serviceModel.normalizeText(body.pin_code || body.pinCode),
    address_line: serviceModel.normalizeText(body.address_line || body.addressLine),
    service_catalog: serviceModel.normalizeText(
      body.service_catalog || (Array.isArray(body.serviceCatalog) ? JSON.stringify(body.serviceCatalog) : body.serviceCatalog)
    ),
    appointment_days: serviceModel.normalizeText(body.appointment_days || body.appointmentDays),
    appointment_start: serviceModel.normalizeText(body.appointment_start || body.appointmentStart),
    appointment_end: serviceModel.normalizeText(body.appointment_end || body.appointmentEnd),
    slot_duration: serviceModel.normalizeText(body.slot_duration || body.slotDuration),
    pricing_note: serviceModel.normalizeText(body.pricing_note || body.pricingNote),
    store_address: serviceModel.normalizeText(body.store_address || body.storeAddress),
    document_status: serviceModel.normalizeText(body.document_status || body.documentStatus),
    verification_status: serviceModel.normalizeText(body.verification_status || body.verificationStatus),
    onboarding_stage: serviceModel.normalizeText(body.onboarding_stage || body.onboardingStage),
    admin_rejection_reason: serviceModel.normalizeText(body.admin_rejection_reason || body.adminRejectionReason),
    active: body.active ? 1 : 0,
    can_serve_customers: body.can_serve_customers ? 1 : 0,
    submitted_to_admin_at: normalizeDateTime(body.submitted_to_admin_at || body.submittedToAdminAt)
  };
}

function buildProviderPatchPayload(body) {
  const asBooleanFlag = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    return value ? 1 : 0;
  };

  return {
    name: body.name !== undefined ? serviceModel.normalizeText(body.name) : undefined,
    email: body.email !== undefined ? serviceModel.normalizeText(body.email) : undefined,
    phone: body.phone !== undefined ? serviceModel.normalizeText(body.phone) : undefined,
    category: body.category !== undefined ? serviceModel.normalizeText(body.category) : undefined,
    area: body.area !== undefined ? serviceModel.normalizeText(body.area) : undefined,
    experience: body.experience !== undefined ? serviceModel.normalizeText(body.experience) : undefined,
    service_mode: body.service_mode || body.serviceMode,
    base_price: body.base_price || body.basePrice,
    availability: body.availability,
    portfolio: body.portfolio,
    description: body.description,
    bank_name: body.bank_name || body.bankName,
    account_holder: body.account_holder || body.accountHolder,
    account_number: body.account_number || body.accountNumber,
    ifsc_code: body.ifsc_code || body.ifscCode,
    upi_id: body.upi_id || body.upiId,
    document_names:
      body.document_names || (Array.isArray(body.documentNames) ? JSON.stringify(body.documentNames) : body.documentNames),
    profile_image_name: body.profile_image_name || body.profileImageName,
    gst_number: body.gst_number || body.gstNumber,
    emergency_contact: body.emergency_contact || body.emergencyContact,
    languages: body.languages,
    team_size: body.team_size || body.teamSize,
    alternate_phone: body.alternate_phone || body.alternatePhone,
    city: body.city,
    pin_code: body.pin_code || body.pinCode,
    address_line: body.address_line || body.addressLine,
    service_catalog:
      body.service_catalog || (Array.isArray(body.serviceCatalog) ? JSON.stringify(body.serviceCatalog) : body.serviceCatalog),
    appointment_days: body.appointment_days || body.appointmentDays,
    appointment_start: body.appointment_start || body.appointmentStart,
    appointment_end: body.appointment_end || body.appointmentEnd,
    slot_duration: body.slot_duration || body.slotDuration,
    pricing_note: body.pricing_note || body.pricingNote,
    store_address: body.store_address || body.storeAddress,
    document_status: body.document_status || body.documentStatus,
    verification_status: body.verification_status || body.verificationStatus,
    onboarding_stage: body.onboarding_stage || body.onboardingStage,
    admin_rejection_reason: body.admin_rejection_reason || body.adminRejectionReason,
    active: asBooleanFlag(body.active),
    can_serve_customers: asBooleanFlag(body.can_serve_customers ?? body.canServeCustomers),
    submitted_to_admin_at: normalizeDateTime(body.submitted_to_admin_at || body.submittedToAdminAt)
  };
}

function buildRequestPayload(body) {
  return {
    id: body.id,
    customer_name: serviceModel.normalizeText(body.customer_name || body.name),
    phone: serviceModel.normalizeText(body.phone),
    category: serviceModel.normalizeText(body.category),
    address: serviceModel.normalizeText(body.address),
    service_date: body.service_date || body.date || null,
    details: serviceModel.normalizeText(body.details),
    status: serviceModel.normalizeText(body.status || "Pending")
  };
}

async function createProvider(req, res, next) {
  try {
    const payload = buildProviderPayload(req.body || {});
    if (!payload.name || !payload.email || !payload.phone || !payload.category || !payload.area) {
      return res.status(400).json({ message: "Required provider fields are missing." });
    }
    const providerId = await serviceModel.createProvider(payload);
    return res.status(201).json({ message: "Provider created.", providerId });
  } catch (err) {
    if (err?.code === "ER_DUP_ENTRY") {
      const updated = await serviceModel.updateProviderByEmail(buildProviderPayload(req.body || {}));
      if (updated) {
        return res.status(200).json({ message: "Provider updated (existing email)." });
      }
      return res.status(409).json({ message: "Provider already exists with this email." });
    }
    return res.status(500).json({ message: err?.message || "Server error" });
  }
}

async function listProviders(req, res, next) {
  try {
    const providers = await serviceModel.listProviders();
    return res.json(providers);
  } catch (err) {
    return next(err);
  }
}

async function updateProvider(req, res, next) {
  try {
    const providerId = req.params.id;
    if (!providerId) {
      return res.status(400).json({ message: "Provider id is required." });
    }
    const payload = buildProviderPatchPayload(req.body || {});
    const updated = await serviceModel.updateProvider(providerId, payload);
    if (!updated) {
      return res.status(404).json({ message: "Provider not found." });
    }
    return res.json({ message: "Provider updated." });
  } catch (err) {
    return next(err);
  }
}

async function createServiceRequest(req, res, next) {
  try {
    const payload = buildRequestPayload(req.body || {});
    const directProviderId = serviceModel.normalizeText(req.body?.providerId || req.body?.provider_id);
    if (!payload.customer_name || !payload.phone || !payload.category || !payload.address) {
      return res.status(400).json({ message: "Required request fields are missing." });
    }
    const requestId = await serviceModel.createServiceRequest(payload);
    let matches = [];

    if (directProviderId) {
      const directProvider = await serviceModel.getProviderById(directProviderId);
      if (directProvider) {
        await serviceModel.linkRequestToProvider(requestId, directProviderId);
        matches = [directProvider];
      }
    }

    if (!matches.length) {
      matches = await serviceModel.findMatchingProviders(payload);
      await serviceModel.linkRequestToProviders(requestId, matches);
    }

    return res.status(201).json({
      message: "Request created and linked to providers.",
      requestId,
      linkedProviders: matches
    });
  } catch (err) {
    return next(err);
  }
}

async function listRequests(req, res, next) {
  try {
    const requests = await serviceModel.listRequests();
    return res.json(requests);
  } catch (err) {
    return next(err);
  }
}

async function getRequestWithProviders(req, res, next) {
  try {
    const result = await serviceModel.getRequestWithProviders(req.params.id);
    if (!result) {
      return res.status(404).json({ message: "Request not found." });
    }
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function updateRequestStatus(req, res, next) {
  try {
    const requestId = req.params.id;
    const status = serviceModel.normalizeText(req.body?.status);
    if (!requestId || !status) {
      return res.status(400).json({ message: "Request id and status are required." });
    }
    const updated = await serviceModel.updateRequestStatus(requestId, status);
    if (!updated) {
      return res.status(404).json({ message: "Request not found." });
    }
    return res.json({ message: "Request updated." });
  } catch (err) {
    return next(err);
  }
}

async function getProviderRequests(req, res, next) {
  try {
    const rows = await serviceModel.getProviderRequests(req.params.id);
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
    await serviceModel.linkRequestToProvider(requestId, providerId);
    return res.json({ message: "Request linked to provider." });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createProvider,
  listProviders,
  updateProvider,
  createServiceRequest,
  listRequests,
  getRequestWithProviders,
  updateRequestStatus,
  getProviderRequests,
  linkRequestToProvider
};
