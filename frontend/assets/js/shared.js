const categories = [
  "All Services",
  "Electrician",
  "Plumber",
  "AC Repair Technician",
  "Refrigerator Repair Service",
  "Washing Machine Repair",
  "Water Purifier (RO) Service",
  "Carpenter",
  "Painter",
  "Pest Control Service",
  "Gas Stove / LPG Repair",
  "Inverter / Battery Repair",
  "CCTV Installation & Repair",
  "Mobile Repair Technician",
  "Laptop / Computer Repair",
  "Hair Cutting (Home Barber)",
  "Cleaning Service (Deep Cleaning)",
  "Sofa / Mattress Cleaning",
  "Water Tank Cleaning",
  "Tiles / Marble Polishing",
  "Mason (Raj Mistri)"
];

const majorCategories = [
  "Electrician",
  "Plumber",
  "AC Repair Technician",
  "Refrigerator Repair Service",
  "Washing Machine Repair",
  "Water Purifier (RO) Service",
  "Carpenter",
  "Painter",
  "Pest Control Service",
  "Mobile Repair Technician",
  "Cleaning Service (Deep Cleaning)"
];
const categoryIcons = {
  "All Services": "🧰",
  Electrician: "⚡",
  Plumber: "🔧",
  "AC Repair Technician": "❄️",
  "Refrigerator Repair Service": "🧊",
  "Washing Machine Repair": "🌀",
  "Water Purifier (RO) Service": "💧",
  Carpenter: "🪚",
  Painter: "🎨",
  "Pest Control Service": "🪲",
  "Gas Stove / LPG Repair": "🔥",
  "Inverter / Battery Repair": "🔋",
  "CCTV Installation & Repair": "🎥",
  "Mobile Repair Technician": "📱",
  "Laptop / Computer Repair": "💻",
  "Hair Cutting (Home Barber)": "✂️",
  "Cleaning Service (Deep Cleaning)": "🧹",
  "Sofa / Mattress Cleaning": "🛋️",
  "Water Tank Cleaning": "🚰",
  "Tiles / Marble Polishing": "🧽",
  "Mason (Raj Mistri)": "🧱"
};

const storageKeys = {
  providers: "serviceHubProviders",
  providerAccounts: "serviceHubProviderAccounts",
  providerSession: "serviceHubProviderSession",
  requests: "serviceHubRequests",
  requestProviderLinks: "serviceHubRequestProviderLinks",
  customer: "serviceHubCustomer",
  adminSession: "serviceHubAdminSession",
  adminUsers: "serviceHubAdminUsers",
  adminActivity: "serviceHubAdminActivity",
  adminResetCodes: "serviceHubAdminResetCodes",
  services: "serviceHubServices",
  adminBroadcasts: "serviceHubAdminBroadcasts"
};

const localDataPurgeFlag = "serviceHubLocalDataPurgedV1";

function purgeLegacyLocalData() {
  if (localStorage.getItem(localDataPurgeFlag)) return;
  [
    storageKeys.providers,
    storageKeys.providerAccounts,
    storageKeys.providerSession,
    storageKeys.requests,
    storageKeys.requestProviderLinks,
    storageKeys.customer,
    storageKeys.adminUsers,
    storageKeys.adminActivity,
    storageKeys.adminResetCodes,
    storageKeys.services,
    storageKeys.adminBroadcasts
  ].forEach((key) => localStorage.removeItem(key));
  localStorage.setItem(localDataPurgeFlag, "true");
}

const adminTemporarySessionKey = "serviceHubAdminSessionTemp";
const adminLocalOtpStoreKey = "serviceHubAdminOtpChallenges";
const adminLocalResetTtlMs = 10 * 60 * 1000;
const adminLocalOtpTtlMs = 5 * 60 * 1000;
const roleConfig = {
  super_admin: {
    label: "Super Admin",
    permissions: ["manage_providers", "manage_requests", "manage_roles", "view_logs", "clear_logs"]
  },
  editor: {
    label: "Editor",
    permissions: ["manage_requests", "view_logs"]
  },
  staff: {
    label: "Staff",
    permissions: ["view_logs"]
  }
};
const adminApiConfig = {
  baseUrlStorageKey: "serviceHubApiBaseUrl",
  defaultBaseUrl: "http://localhost:5000",
  endpoints: {
    overview: "/api/admin/overview",
    trend: "/api/admin/trend",
    browsers: "/api/admin/browser-usage",
    activity: "/api/admin/activity"
  },
  cacheTtlMs: 45 * 1000
};
const adminOverviewCache = {
  key: "",
  ts: 0,
  data: null
};
let adminOverviewRequestId = 0;
const adminSelectedSectionKey = "serviceHubAdminSelectedSection";
const adminConsoleUrl = "pro-admin/index.html?view=dashboard";

purgeLegacyLocalData();

function readData(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || [];
  } catch {
    return [];
  }
}

function writeData(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function readAdminSession() {
  try {
    const tempSession = JSON.parse(sessionStorage.getItem(adminTemporarySessionKey) || "null");
    if (tempSession?.authenticated) return tempSession;

    const persistentSession = JSON.parse(localStorage.getItem(storageKeys.adminSession) || "null");
    if (persistentSession?.authenticated) return persistentSession;
  } catch {
    return null;
  }
  return null;
}

function setAdminSession(session, remember = true) {
  if (!session || !session.authenticated) {
    localStorage.removeItem(storageKeys.adminSession);
    sessionStorage.removeItem(adminTemporarySessionKey);
    return;
  }

  const serialized = JSON.stringify(session);
  if (remember) {
    localStorage.setItem(storageKeys.adminSession, serialized);
    sessionStorage.removeItem(adminTemporarySessionKey);
  } else {
    sessionStorage.setItem(adminTemporarySessionKey, serialized);
    localStorage.removeItem(storageKeys.adminSession);
  }
}

function getDefaultAdminUsers() {
  return [
    {
      id: "admin-001",
      username: "admin",
      email: "admin@servicehub.com",
      password: "admin123",
      role: "super_admin"
    }
  ];
}

function readAdminUsers() {
  try {
    const users = JSON.parse(localStorage.getItem(storageKeys.adminUsers) || "null");
    return Array.isArray(users) && users.length ? users : getDefaultAdminUsers();
  } catch {
    return getDefaultAdminUsers();
  }
}

function writeAdminUsers(users) {
  localStorage.setItem(storageKeys.adminUsers, JSON.stringify(users));
}

function ensureAdminUsers() {
  return readAdminUsers();
}

function getRoleInfo(role) {
  return roleConfig[role] || roleConfig.staff;
}

function hasAdminPermission(session, permission) {
  if (!session?.authenticated) return false;
  const roleInfo = getRoleInfo(session.role);
  return roleInfo.permissions.includes(permission);
}

function formatRoleLabel(role) {
  return getRoleInfo(role).label;
}

function generateSixDigitCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function appendAdminActivity({ actor = "system", role = "staff", action = "Action", details = "" }) {
  logAdminActivity({ actor, role, action, details });
}

function readResetCodeStore() {
  try {
    return JSON.parse(localStorage.getItem(storageKeys.adminResetCodes) || "{}");
  } catch {
    return {};
  }
}

function writeResetCodeStore(store) {
  localStorage.setItem(storageKeys.adminResetCodes, JSON.stringify(store));
}

function readOtpChallenges() {
  try {
    return JSON.parse(sessionStorage.getItem(adminLocalOtpStoreKey) || "{}");
  } catch {
    return {};
  }
}

function writeOtpChallenges(store) {
  sessionStorage.setItem(adminLocalOtpStoreKey, JSON.stringify(store));
}

function normalizeAdminIdentifier(value) {
  return (value || "").toString().trim().toLowerCase();
}

function findAdminByIdentifier(identifier) {
  const id = normalizeAdminIdentifier(identifier);
  if (!id) return null;
  const users = ensureAdminUsers();
  return users.find((user) => {
    const username = normalizeAdminIdentifier(user.username);
    const email = normalizeAdminIdentifier(user.email);
    return id === username || id === email;
  }) || null;
}

function setAdminPassword(userId, newPassword) {
  const users = ensureAdminUsers();
  const updated = users.map((user) => (user.id === userId ? { ...user, password: newPassword } : user));
  writeAdminUsers(updated);
  return updated.find((user) => user.id === userId) || null;
}

function buildLocalAdminResponse(user, challengeId, otp) {
  return {
    requiresOtp: true,
    challengeId,
    admin: {
      username: user.username || user.email || "admin",
      role: user.role || "staff"
    },
    otp
  };
}

function localAdminLogin({ username, password }) {
  const identifier = normalizeAdminIdentifier(username);
  const user = findAdminByIdentifier(identifier);
  if (!user || String(user.password) !== String(password)) {
    throw new Error("Invalid credentials.");
  }

  const otp = generateSixDigitCode();
  const challengeId = `local-otp-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const expiresAt = Date.now() + adminLocalOtpTtlMs;
  const store = readOtpChallenges();
  store[challengeId] = { otp, expiresAt, userId: user.id };
  writeOtpChallenges(store);
  return buildLocalAdminResponse(user, challengeId, otp);
}

function localAdminVerifyOtp({ challengeId, otp }) {
  const store = readOtpChallenges();
  const record = store[challengeId];
  if (!record) {
    throw new Error("OTP not found. Please login again.");
  }
  if (Date.now() > record.expiresAt) {
    delete store[challengeId];
    writeOtpChallenges(store);
    throw new Error("OTP expired. Please login again.");
  }
  if (String(record.otp) !== String(otp).trim()) {
    throw new Error("Invalid OTP.");
  }
  delete store[challengeId];
  writeOtpChallenges(store);
  const user = ensureAdminUsers().find((item) => item.id === record.userId) || {};
  return {
    token: `local-token-${Date.now()}`,
    admin: {
      username: user.username || user.email || "admin",
      role: user.role || "staff"
    }
  };
}

function localAdminResetRequest({ username }) {
  const identifier = normalizeAdminIdentifier(username);
  const user = findAdminByIdentifier(identifier);
  if (!user) {
    throw new Error("Admin not found.");
  }
  const resetCode = generateSixDigitCode();
  const store = readResetCodeStore();
  store[user.id] = { code: resetCode, expiresAt: Date.now() + adminLocalResetTtlMs };
  writeResetCodeStore(store);
  return { resetCode };
}

function localAdminResetConfirm({ username, resetCode, newPassword }) {
  const identifier = normalizeAdminIdentifier(username);
  const user = findAdminByIdentifier(identifier);
  if (!user) {
    throw new Error("Admin not found.");
  }
  const store = readResetCodeStore();
  const record = store[user.id];
  if (!record) {
    throw new Error("Reset code not found.");
  }
  if (Date.now() > record.expiresAt) {
    delete store[user.id];
    writeResetCodeStore(store);
    throw new Error("Reset code expired. Please request a new one.");
  }
  if (String(record.code) !== String(resetCode).trim()) {
    throw new Error("Invalid reset code.");
  }
  setAdminPassword(user.id, String(newPassword || ""));
  delete store[user.id];
  writeResetCodeStore(store);
  return { success: true };
}

function localAdminActivityList(limit = 40) {
  const rows = readData(storageKeys.adminActivity) || [];
  const sorted = rows
    .slice()
    .sort((a, b) => parseTimestamp(b.timestamp) - parseTimestamp(a.timestamp));
  return sorted.slice(0, limit);
}

function localAdminActivityAppend(entry) {
  const rows = readData(storageKeys.adminActivity) || [];
  rows.unshift({
    ...entry,
    timestamp: entry.timestamp || new Date().toISOString()
  });
  const capped = rows.slice(0, 200);
  writeData(storageKeys.adminActivity, capped);
  return { success: true };
}

function localAdminActivityClear() {
  writeData(storageKeys.adminActivity, []);
  return { success: true };
}

function localServiceProviders() {
  return readData(storageKeys.providers) || [];
}

function localServiceRequests() {
  return readData(storageKeys.requests) || [];
}

function localRequestProviderLinks() {
  return readData(storageKeys.requestProviderLinks) || [];
}

function writeLocalRequestProviderLinks(rows) {
  writeData(storageKeys.requestProviderLinks, rows);
}

function createLocalServiceProvider(body = {}) {
  const providers = localServiceProviders();
  const provider = normalizeProviderFromApi({
    ...body,
    id: body.id || `provider-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    created_at: body.created_at || new Date().toISOString()
  });

  const existingIndex = providers.findIndex((item) => String(item.id) === String(provider.id));
  if (existingIndex >= 0) {
    providers[existingIndex] = { ...providers[existingIndex], ...provider };
  } else {
    providers.unshift(provider);
  }

  writeData(storageKeys.providers, providers);
  return { message: "Provider created.", providerId: provider.id };
}

function getLocalMatchedProviders({ category = "", address = "", providerId = "" } = {}) {
  const providers = localServiceProviders().map((provider) => normalizeProviderFromApi(provider));
  if (providerId) {
    return providers.filter((provider) => String(provider.id) === String(providerId));
  }

  const normalizedCategory = (category || "").toString().trim().toLowerCase();
  const normalizedAddress = (address || "").toString().trim().toLowerCase();
  const addressParts = normalizedAddress.split(/[\s,.-]+/).filter((part) => part.length >= 3);

  return providers.filter((provider) => {
    if (!canProviderServeCustomers(provider)) return false;
    const providerCategory = (provider.category || "").toString().trim().toLowerCase();
    const providerArea = (provider.area || "").toString().trim().toLowerCase();
    const categoryMatch = !normalizedCategory || providerCategory === normalizedCategory;
    const areaMatch =
      !normalizedAddress ||
      providerArea.includes(normalizedAddress) ||
      normalizedAddress.includes(providerArea) ||
      addressParts.some((part) => providerArea.includes(part));
    return categoryMatch && areaMatch;
  });
}

function createLocalServiceRequest(body = {}) {
  const requests = localServiceRequests();
  const request = normalizeRequestFromApi({
    ...body,
    id: body.id || `request-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    customer_name: body.customer_name || body.name || "",
    service_date: body.service_date || body.date || null,
    created_at: body.created_at || new Date().toISOString(),
    status: body.status || "Pending"
  });

  requests.unshift(request);
  writeData(storageKeys.requests, requests);

  const linkedProviders = getLocalMatchedProviders({
    category: request.category,
    address: request.address,
    providerId: body.providerId || body.provider_id
  });

  if (linkedProviders.length) {
    const existingLinks = localRequestProviderLinks();
    const nextLinks = [...existingLinks];
    linkedProviders.forEach((provider) => {
      const alreadyLinked = nextLinks.some(
        (link) => String(link.requestId) === String(request.id) && String(link.providerId) === String(provider.id)
      );
      if (!alreadyLinked) {
        nextLinks.push({
          id: `link-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
          requestId: request.id,
          providerId: provider.id,
          status: "Linked",
          linkedAt: new Date().toISOString()
        });
      }
    });
    writeLocalRequestProviderLinks(nextLinks);
  }

  return {
    message: "Request created and linked to providers.",
    requestId: request.id,
    linkedProviders
  };
}

function getLocalProviderRequests(providerId) {
  const requests = localServiceRequests().map((request) => normalizeRequestFromApi(request));
  const links = localRequestProviderLinks();

  return links
    .filter((link) => String(link.providerId) === String(providerId))
    .map((link) => {
      const request = requests.find((item) => String(item.id) === String(link.requestId));
      if (!request) return null;
      return {
        ...request,
        link_status: link.status || "Linked",
        linked_at: link.linkedAt || link.linked_at || request.createdAt
      };
    })
    .filter(Boolean)
    .sort((a, b) => new Date(b.linked_at || b.createdAt || 0) - new Date(a.linked_at || a.createdAt || 0));
}

function updateLocalItem(listKey, id, patch) {
  const rows = readData(listKey) || [];
  const updated = rows.map((item) => (String(item.id) === String(id) ? { ...item, ...patch } : item));
  writeData(listKey, updated);
  return updated.find((item) => String(item.id) === String(id)) || null;
}

function isNetworkFetchError(err) {
  const message = (err?.message || "").toString();
  return err?.name === "TypeError" && (message.includes("Failed to fetch") || message.includes("NetworkError"));
}

async function adminLogin({ username, password }) {
  const identifier = normalizeAdminIdentifier(username);
  return fetchServiceJson("/api/admin/login", {
    method: "POST",
    body: {
      username: identifier,
      email: identifier.includes("@") ? identifier : "",
      identifier,
      password
    }
  });
}

async function adminVerifyOtp({ challengeId, otp }) {
  return fetchServiceJson("/api/admin/verify-otp", {
    method: "POST",
    body: { challengeId, otp }
  });
}

async function adminResetRequest({ username }) {
  return fetchServiceJson("/api/admin/reset/request", {
    method: "POST",
    body: { username }
  });
}

async function adminResetConfirm({ username, resetCode, newPassword }) {
  return fetchServiceJson("/api/admin/reset/confirm", {
    method: "POST",
    body: { username, resetCode, newPassword }
  });
}

async function fetchAdminUsers() {
  return fetchServiceJson("/api/admin/users");
}

async function updateAdminRole(userId, role) {
  return fetchServiceJson(`/api/admin/users/${userId}/role`, {
    method: "PATCH",
    body: { role }
  });
}

async function fetchAdminActivity(limit = 40) {
  return fetchApiJson(adminApiConfig.endpoints.activity || "/api/admin/activity", { limit });
}

async function clearAdminActivity() {
  return fetchServiceJson("/api/admin/activity/clear", { method: "POST", body: {} });
}

async function logAdminActivity({ actor, role, action, details, adminId = null }) {
  try {
    await fetchServiceJson("/api/admin/activity", {
      method: "POST",
      body: { actor, role, action, details, adminId }
    });
  } catch {
    // no-op
  }
}

function getApiBaseUrl() {
  const configuredRaw = localStorage.getItem(adminApiConfig.baseUrlStorageKey);
  const configured = (configuredRaw || "").toString().trim();
  const invalidConfigured = !configured || configured === "null" || configured === "undefined";
  const fromWindow = typeof window !== "undefined" ? (window.SERVICE_HUB_API_BASE || "").trim() : "";
  if (fromWindow && invalidConfigured) {
    localStorage.setItem(adminApiConfig.baseUrlStorageKey, fromWindow);
  }
  const baseUrl = fromWindow || (invalidConfigured ? "" : configured) || adminApiConfig.defaultBaseUrl || "";
  return baseUrl.replace(/\/+$/, "");
}

function getAdminApiBaseUrl() {
  return getApiBaseUrl();
}

function buildApiUrl(path, queryParams = {}) {
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${base}${normalizedPath}`, window.location.origin);
  Object.entries(queryParams).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  });
  return url.toString();
}

function getAdminAuthHeader() {
  const session = readAdminSession();
  if (!session?.token) return {};
  return { Authorization: `Bearer ${session.token}` };
}

async function fetchApiJson(path, queryParams = {}) {
  if (typeof fetch !== "function") return null;
  const url = buildApiUrl(path, queryParams);
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json", ...getAdminAuthHeader() }
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

function fallbackServiceJson(path, { method = "GET", body = null } = {}) {
  const cleanPath = String(path || "");
  const verb = String(method || "GET").toUpperCase();
  throw new Error(`Backend/API unavailable for ${verb} ${cleanPath}. Start server and database connection first.`);
}

async function fetchServiceJson(path, { method = "GET", body = null, headers = {} } = {}) {
  if (typeof fetch !== "function") return null;
  const url = buildApiUrl(path);
  const authHeaders = path.startsWith("/api/admin") ? getAdminAuthHeader() : {};
  try {
    const response = await fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...authHeaders,
        ...headers
      },
      body: body ? JSON.stringify(body) : undefined
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || `HTTP ${response.status}`);
    }
    return response.json();
  } catch (err) {
    if (isNetworkFetchError(err)) {
      return fallbackServiceJson(path, { method, body });
    }
    throw err;
  }
}

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeTrendPoints(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (typeof item === "number") {
        return { label: `M${index + 1}`, value: toNumber(item, 0) };
      }
      return {
        label: String(item?.label || item?.month || item?.name || `M${index + 1}`),
        value: toNumber(item?.value ?? item?.orders ?? item?.count, 0)
      };
    })
    .filter((item) => item.value >= 0);
}

function normalizeBrowserSegments(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({
      name: String(item?.name || item?.browser || "Other"),
      value: toNumber(item?.value ?? item?.count, 0),
      color: item?.color || ""
    }))
    .filter((item) => item.value > 0);
}

function normalizeOverviewPayload(payload) {
  const data = payload?.data || payload || {};
  const kpis = data.kpis || data.overview || {};
  const trends = data.trends || {};
  return {
    sales: toNumber(kpis.sales),
    earnings: toNumber(kpis.earnings),
    visitors: toNumber(kpis.visitors),
    orders: toNumber(kpis.orders),
    salesTrend: toNumber(kpis.salesTrend),
    earningsTrend: toNumber(kpis.earningsTrend),
    visitorsTrend: toNumber(kpis.visitorsTrend),
    ordersTrend: toNumber(kpis.ordersTrend),
    trendPoints: normalizeTrendPoints(data.trendPoints || data.trend || trends.orders),
    browserSegments: normalizeBrowserSegments(data.browserUsage || data.browsers),
    sourceLabel: String(data.source || payload?.source || "Backend API")
  };
}

function fillCategoryOptions(selectId) {
  const select = document.getElementById(selectId);
  if (!select) return;
  select.innerHTML = '<option value="">Select category</option>';
  categories
    .filter((category) => category !== "All Services")
    .forEach((category) => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      select.appendChild(option);
    });
}

function formatDate(date) {
  if (!date) return "Not specified";
  return new Date(date).toLocaleDateString();
}

function getAdminStatusBadgeClass(status) {
  const normalized = (status || "").toString().toLowerCase();
  if (normalized.includes("complete") || normalized.includes("approved") || normalized.includes("verified")) {
    return "badge-success";
  }
  if (normalized.includes("reject") || normalized.includes("inactive") || normalized.includes("need reupload")) {
    return "badge-danger";
  }
  if (normalized.includes("progress")) {
    return "badge-info";
  }
  return "badge-warning";
}

function getProviderVerificationStatus(provider) {
  return normalizeProviderRecord(provider).verificationStatus;
}

function getProviderDocumentStatus(provider) {
  return normalizeProviderRecord(provider).documentStatus;
}

function parseDocumentNames(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    }
    return [];
  }
  return [];
}

function parseProviderServices(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || "").trim()).filter(Boolean);
  }
  if (!value) return [];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || "").trim()).filter(Boolean);
      }
    } catch {
      return value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function normalizeProviderRecord(provider = {}) {
  const verificationStatus = provider?.verificationStatus || (provider?.active ? "Approved" : "Pending Review");
  const documentStatus = provider?.documentStatus || "Pending Check";
  const adminRejectionReason = (provider?.adminRejectionReason || provider?.rejectionReason || "").toString().trim();
  const approvalGranted = verificationStatus === "Approved" && documentStatus !== "Need Reupload";
  const canServeCustomers = Boolean((provider?.active ?? approvalGranted) && approvalGranted);
  const onboardingStage =
    provider?.onboardingStage ||
    (approvalGranted
      ? "Approved for Customer Bookings"
      : verificationStatus === "Rejected"
        ? "Rejected by Admin"
        : documentStatus === "Need Reupload"
          ? "Reupload Documents"
          : "Sent to Admin Verification");

  return {
    ...provider,
    verificationStatus,
    documentStatus,
    adminRejectionReason,
    alternatePhone: provider?.alternatePhone || "",
    city: provider?.city || "",
    pinCode: provider?.pinCode || "",
    addressLine: provider?.addressLine || "",
    serviceCatalog: parseProviderServices(provider?.serviceCatalog),
    appointmentDays: provider?.appointmentDays || "",
    appointmentStart: provider?.appointmentStart || "",
    appointmentEnd: provider?.appointmentEnd || "",
    slotDuration: provider?.slotDuration || "",
    pricingNote: provider?.pricingNote || "",
    storeAddress: provider?.storeAddress || "",
    approvalGranted,
    onboardingStage,
    canServeCustomers,
    active: canServeCustomers
  };
}

function normalizeProviderFromApi(provider = {}) {
  return normalizeProviderRecord({
    ...provider,
    serviceMode: provider.serviceMode || provider.service_mode,
    basePrice: provider.basePrice || provider.base_price,
    bankName: provider.bankName || provider.bank_name,
    accountHolder: provider.accountHolder || provider.account_holder,
    accountNumber: provider.accountNumber || provider.account_number,
    ifscCode: provider.ifscCode || provider.ifsc_code,
    upiId: provider.upiId || provider.upi_id,
    documentNames: parseDocumentNames(provider.documentNames || provider.document_names),
    profileImageName: provider.profileImageName || provider.profile_image_name,
    documentStatus: provider.documentStatus || provider.document_status,
    verificationStatus: provider.verificationStatus || provider.verification_status,
    onboardingStage: provider.onboardingStage || provider.onboarding_stage,
    adminRejectionReason: provider.adminRejectionReason || provider.admin_rejection_reason || provider.rejectionReason,
    alternatePhone: provider.alternatePhone || provider.alternate_phone,
    city: provider.city,
    pinCode: provider.pinCode || provider.pin_code,
    addressLine: provider.addressLine || provider.address_line,
    serviceCatalog: parseProviderServices(provider.serviceCatalog || provider.service_catalog),
    appointmentDays: provider.appointmentDays || provider.appointment_days,
    appointmentStart: provider.appointmentStart || provider.appointment_start,
    appointmentEnd: provider.appointmentEnd || provider.appointment_end,
    slotDuration: provider.slotDuration || provider.slot_duration,
    pricingNote: provider.pricingNote || provider.pricing_note,
    storeAddress: provider.storeAddress || provider.store_address,
    canServeCustomers: provider.canServeCustomers ?? provider.can_serve_customers,
    submittedToAdminAt: provider.submittedToAdminAt || provider.submitted_to_admin_at,
    createdAt: provider.createdAt || provider.created_at
  });
}

function normalizeRequestFromApi(request = {}) {
  return {
    ...request,
    name: request.name || request.customer_name,
    date: request.date || request.service_date,
    createdAt: request.createdAt || request.created_at
  };
}

function canProviderServeCustomers(provider) {
  return normalizeProviderRecord(provider).canServeCustomers;
}

function isProviderApproved(provider) {
  return normalizeProviderRecord(provider).approvalGranted;
}

function getAdminSectionFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("tab") || "";
}

function createItem(content) {
  const article = document.createElement("article");
  article.className = "item";
  article.innerHTML = content;
  return article;
}

function bindGlobalFooterActions() {
  const backToTopBtn = document.getElementById("backToTop");
  const footerYear = document.getElementById("footerYear");
  const footerSubscribeForm = document.getElementById("footerSubscribeForm");
  const footerSubscribeMsg = document.getElementById("footerSubscribeMsg");

  if (footerYear) {
    footerYear.textContent = String(new Date().getFullYear());
  }

  backToTopBtn?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  footerSubscribeForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const emailInput = footerSubscribeForm.querySelector("input[name='email']");
    const emailValue = emailInput?.value.trim() || "";
    if (!emailValue) return;

    if (footerSubscribeMsg) {
      footerSubscribeMsg.textContent = `Subscribed: ${emailValue}`;
    }
    footerSubscribeForm.reset();
  });
}

function setActiveNavLink() {
  const currentPage = window.location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll(".topbar nav a").forEach((link) => {
    const href = link.getAttribute("href") || "";
    if (href === currentPage) {
      link.classList.add("active-link");
    }
  });
}

function applyRevealAnimations() {
  const revealTargets = document.querySelectorAll(".panel");
  revealTargets.forEach((el, index) => {
    el.classList.add("reveal");
    el.style.animationDelay = `${index * 80}ms`;
  });
}

