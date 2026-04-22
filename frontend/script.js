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
  Plumber: "🚰",
  "AC Repair Technician": "❄️",
  "Refrigerator Repair Service": "🧊",
  "Washing Machine Repair": "🧺",
  "Water Purifier (RO) Service": "💧",
  Carpenter: "🔨",
  Painter: "🎨",
  "Pest Control Service": "🐜",
  "Gas Stove / LPG Repair": "🔥",
  "Inverter / Battery Repair": "🔋",
  "CCTV Installation & Repair": "📷",
  "Mobile Repair Technician": "📱",
  "Laptop / Computer Repair": "💻",
  "Hair Cutting (Home Barber)": "💇‍♂️",
  "Cleaning Service (Deep Cleaning)": "🧹",
  "Sofa / Mattress Cleaning": "🛋️",
  "Water Tank Cleaning": "🚿",
  "Tiles / Marble Polishing": "🧽",
  "Mason (Raj Mistri)": "🧱"
};

const storageKeys = {
  providers: "serviceHubProviders",
  requests: "serviceHubRequests",
  customer: "serviceHubCustomer",
  adminSession: "serviceHubAdminSession",
  adminUsers: "serviceHubAdminUsers",
  adminActivity: "serviceHubAdminActivity",
  adminResetCodes: "serviceHubAdminResetCodes"
};

const adminTemporarySessionKey = "serviceHubAdminSessionTemp";
const adminSetupVersionKey = "serviceHubAdminSetupVersion";
const adminSetupVersion = "2026-04-fresh-admin";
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
  defaultBaseUrl: "",
  endpoints: {
    overview: "/api/admin/overview",
    trend: "/api/admin/trend",
    browsers: "/api/admin/browser-usage"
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
const serviceDataCache = {
  providers: [],
  requests: [],
  ts: 0
};
const serviceDataTtlMs = 15 * 1000;
const phonePattern = /^[0-9+\-\s().]{7,}$/;

function looksLikePhone(value) {
  const clean = (value || "").toString().trim();
  if (!clean) return false;
  if (!phonePattern.test(clean)) return false;
  const digits = clean.replace(/\D/g, "");
  return digits.length >= 7;
}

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
  return [];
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
  const users = readAdminUsers();
  if (!localStorage.getItem(storageKeys.adminUsers)) {
    writeAdminUsers(users);
  }
  return users;
}

function normalizeAdminIdentifier(value) {
  return (value || "").toString().trim().toLowerCase();
}

function normalizePhoneNumber(value) {
  return (value || "").toString().replace(/\D/g, "");
}

function isLegacyAdminSeed(users) {
  if (!Array.isArray(users) || !users.length) return false;
  const legacyUsernames = ["superadmin", "editor", "staff", "admin"];
  return users.every((user) => legacyUsernames.includes(normalizeAdminIdentifier(user?.username)));
}

function clearAdminWorkspaceData() {
  [
    storageKeys.adminSession,
    storageKeys.adminUsers,
    storageKeys.adminActivity,
    storageKeys.adminResetCodes
  ].forEach((key) => localStorage.removeItem(key));
  [
    adminTemporarySessionKey,
    adminSelectedSectionKey
  ].forEach((key) => sessionStorage.removeItem(key));
}

function maybeResetLegacyAdminWorkspace() {
  try {
    const storedUsers = JSON.parse(localStorage.getItem(storageKeys.adminUsers) || "null");
    const storedVersion = localStorage.getItem(adminSetupVersionKey) || "";
    if (storedVersion !== adminSetupVersion || isLegacyAdminSeed(storedUsers)) {
      clearAdminWorkspaceData();
      localStorage.setItem(adminSetupVersionKey, adminSetupVersion);
    }
  } catch {
    clearAdminWorkspaceData();
    localStorage.setItem(adminSetupVersionKey, adminSetupVersion);
  }
}

function hasConfiguredAdminAccount() {
  return ensureAdminUsers().length > 0;
}

function findAdminByIdentifier(identifier) {
  const clean = normalizeAdminIdentifier(identifier);
  const phone = normalizePhoneNumber(identifier);
  if (!clean) return null;
  return ensureAdminUsers().find((user) => {
    const username = normalizeAdminIdentifier(user?.username);
    const email = normalizeAdminIdentifier(user?.email);
    const userPhone = normalizePhoneNumber(user?.phone);
    return clean === username || clean === email || (phone && phone === userPhone);
  }) || null;
}

function createFreshAdminAccount({ username, email, password }) {
  const user = {
    id: `admin-${Date.now()}`,
    username: normalizeAdminIdentifier(username),
    email: normalizeAdminIdentifier(email),
    password: String(password || ""),
    role: "super_admin",
    createdAt: new Date().toISOString()
  };
  writeAdminUsers([user]);
  localStorage.removeItem(storageKeys.adminActivity);
  localStorage.removeItem(storageKeys.adminResetCodes);
  return user;
}

function authenticateLocalAdmin({ username, password }) {
  const user = findAdminByIdentifier(username);
  if (!user || String(user.password) !== String(password || "")) {
    throw new Error("Invalid username/email or password.");
  }
  return {
    authenticated: true,
    username: user.username,
    role: user.role || "super_admin",
    email: user.email || "",
    token: `local-token-${Date.now()}`,
    loginAt: new Date().toISOString(),
    localOnly: true
  };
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
  const logs = readData(storageKeys.adminActivity);
  logs.unshift({
    id: crypto.randomUUID(),
    actor,
    role,
    action,
    details,
    timestamp: new Date().toISOString()
  });
  writeData(storageKeys.adminActivity, logs.slice(0, 120));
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

function getAdminApiBaseUrl() {
  const configured = localStorage.getItem(adminApiConfig.baseUrlStorageKey);
  const fromWindow = typeof window !== "undefined" ? window.SERVICE_HUB_API_BASE : "";
  const baseUrl = (configured || fromWindow || adminApiConfig.defaultBaseUrl || "").trim();
  return baseUrl.replace(/\/+$/, "");
}

function buildApiUrl(path, queryParams = {}) {
  const base = getAdminApiBaseUrl();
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

async function fetchApiJson(path, queryParams = {}, options = {}) {
  if (typeof fetch !== "function") return null;
  const { method = "GET", body = null, headers = {} } = options;
  const url = buildApiUrl(path, queryParams);
  const response = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...getAdminAuthHeader(),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

function getServiceApiBaseUrl() {
  const configured = localStorage.getItem(adminApiConfig.baseUrlStorageKey);
  const fromWindow = typeof window !== "undefined" ? window.SERVICE_HUB_API_BASE : "";
  const baseUrl = (configured || fromWindow || adminApiConfig.defaultBaseUrl || "").trim();
  return baseUrl.replace(/\/+$/, "");
}

function buildServiceApiUrl(path, queryParams = {}) {
  const base = getServiceApiBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${base}${normalizedPath}`, window.location.origin);
  Object.entries(queryParams).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  });
  return url.toString();
}

async function fetchServiceApiJson(path, { method = "GET", body = null } = {}) {
  if (typeof fetch !== "function") return null;
  const url = buildServiceApiUrl(path);
  const headers = { Accept: "application/json", ...getAdminAuthHeader() };
  const options = { method, headers };
  if (body) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const response = await fetch(url, options);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `HTTP ${response.status}`);
  }
  return response.json();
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
  }
  return [];
}

function normalizeProviderRecord(provider = {}) {
  return {
    id: provider.id,
    name: provider.name || provider.full_name || "Provider",
    email: provider.email || "",
    phone: provider.phone || "",
    category: provider.category || provider.category_name || provider.categoryName || "General",
    area: provider.area || provider.service_area || provider.serviceArea || provider.city || "",
    experience: provider.experience || provider.experience_years || provider.experienceYears || "",
    serviceMode: provider.service_mode || provider.serviceMode || "",
    basePrice: provider.base_price || provider.basePrice || "",
    availability: provider.availability || "",
    portfolio: provider.portfolio || "",
    description: provider.description || "",
    documentNames: parseDocumentNames(provider.document_names || provider.documentNames),
    profileImageName: provider.profile_image_name || provider.profileImageName || "",
    documentStatus: provider.document_status || provider.documentStatus || "Pending Check",
    verificationStatus: provider.verification_status || provider.verificationStatus || "Pending",
    onboardingStage: provider.onboarding_stage || provider.onboardingStage || "",
    active: Boolean(provider.active ?? provider.is_active ?? provider.isActive),
    createdAt: provider.created_at || provider.createdAt || provider.submitted_to_admin_at || provider.submittedToAdminAt || ""
  };
}

function normalizeRequestRecord(request = {}) {
  return {
    id: request.id,
    name: request.customer_name || request.customerName || request.name || "Customer",
    phone: request.phone || "",
    category: request.category || request.service_title || request.serviceTitle || "Service",
    address: request.address || "",
    date: request.service_date || request.date || "",
    createdAt: request.created_at || request.createdAt || "",
    details: request.details || "",
    status: request.status || "Pending"
  };
}

async function refreshServiceData({ force = false } = {}) {
  const now = Date.now();
  if (!force && serviceDataCache.ts && now - serviceDataCache.ts < serviceDataTtlMs) {
    return serviceDataCache;
  }
  const [providersRaw, requestsRaw] = await Promise.all([
    fetchServiceApiJson("/api/service/providers"),
    fetchServiceApiJson("/api/service/requests")
  ]);
  serviceDataCache.providers = Array.isArray(providersRaw)
    ? providersRaw.map(normalizeProviderRecord)
    : [];
  serviceDataCache.requests = Array.isArray(requestsRaw)
    ? requestsRaw.map(normalizeRequestRecord)
    : [];
  serviceDataCache.ts = now;
  return serviceDataCache;
}

async function ensureServiceData() {
  if (!serviceDataCache.ts) {
    try {
      await refreshServiceData({ force: true });
    } catch {
      return serviceDataCache;
    }
  }
  return serviceDataCache;
}

function getCachedProviders() {
  return serviceDataCache.providers || [];
}

function getCachedRequests() {
  return serviceDataCache.requests || [];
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
  if (provider?.verificationStatus) return provider.verificationStatus;
  return provider?.active ? "Approved" : "Pending Review";
}

function getProviderDocumentStatus(provider) {
  return provider?.documentStatus || "Pending Check";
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

function initCustomer() {
  fillCategoryOptions("customerCategory");
  initializeStoreMapFinder();

  const categoryGrid = document.getElementById("categoryGrid");
  const requestForm = document.getElementById("customerRequestForm");
  const message = document.getElementById("customerMessage");
  const categorySearch = document.getElementById("categorySearch");
  const clearCategorySearch = document.getElementById("clearCategorySearch");
  const categoryCount = document.getElementById("categoryCount");
  let selectedCategory = "";

  const setCategoryInForm = (category) => {
    const select = document.getElementById("customerCategory");
    if (!select) return;
    select.value = category;
    const section = document.getElementById("requestSection");
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    select.focus();
  };

  const renderCategoryCards = (query = "") => {
    if (!categoryGrid) return;
    const normalized = query.trim().toLowerCase();
    const showAll =
      normalized === "all" ||
      normalized === "all service" ||
      normalized === "all services";

    const baseList = categories.filter((category) => category !== "All Services");
    const featured = majorCategories.filter((category) => baseList.includes(category));

    const filtered = showAll
      ? [...baseList, "All Services"]
      : normalized === ""
        ? [...featured, "All Services"]
        : baseList.filter((category) => category.toLowerCase().includes(normalized));

    categoryGrid.innerHTML = "";
    if (categoryCount) {
      categoryCount.textContent = `${filtered.length} service categories`;
    }

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "card category-chip";
      empty.textContent = "No category found.";
      categoryGrid.appendChild(empty);
      return;
    }

    filtered.forEach((category) => {
      const chip = document.createElement("div");
      chip.className = "card category-chip";
      if (featured.includes(category)) {
        chip.classList.add("major");
      }
      if (selectedCategory === category) {
        chip.classList.add("selected");
      }
      chip.innerHTML = `
        <span class="category-icon">${categoryIcons[category] || "🔹"}</span>
        <span class="category-name">${category}</span>
      `;
      chip.addEventListener("click", () => {
        if (category === "All Services") {
          selectedCategory = "";
          if (categorySearch) categorySearch.value = "";
          renderCategoryCards("");
          return;
        }
        selectedCategory = category;
        setCategoryInForm(category);
        renderCategoryCards(categorySearch?.value || "");
      });
      categoryGrid.appendChild(chip);
    });
  };

  categorySearch?.addEventListener("input", () => {
    renderCategoryCards(categorySearch.value);
  });

  clearCategorySearch?.addEventListener("click", () => {
    if (!categorySearch) return;
    categorySearch.value = "";
    renderCategoryCards("");
    categorySearch.focus();
  });

  document.querySelectorAll("[data-quick-category]").forEach((button) => {
    button.addEventListener("click", () => {
      const category = button.getAttribute("data-quick-category");
      if (category) {
        selectedCategory = category;
        setCategoryInForm(category);
        renderCategoryCards(categorySearch?.value || "");
      }
    });
  });

  renderCategoryCards("");

  const customerRecord = JSON.parse(localStorage.getItem(storageKeys.customer) || "null");
  if (customerRecord && requestForm) {
    requestForm.name.value = customerRecord.name || "";
    requestForm.phone.value = customerRecord.phone || "";
  }

  requestForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(requestForm);
    const request = {
      id: crypto.randomUUID(),
      name: formData.get("name")?.toString().trim(),
      phone: formData.get("phone")?.toString().trim(),
      category: formData.get("category")?.toString().trim(),
      address: formData.get("address")?.toString().trim(),
      date: formData.get("date")?.toString(),
      details: formData.get("details")?.toString().trim(),
      status: "Pending",
      createdAt: new Date().toISOString()
    };

    if (!request.name || !request.phone || !request.category || !request.address || !request.details) {
      message.textContent = "Please fill all required fields.";
      return;
    }

    message.textContent = "Submitting request...";
    try {
      await fetchServiceApiJson("/api/service/requests", {
        method: "POST",
        body: {
          id: request.id,
          name: request.name,
          phone: request.phone,
          category: request.category,
          address: request.address,
          date: request.date,
          details: request.details,
          status: request.status
        }
      });

      localStorage.setItem(storageKeys.customer, JSON.stringify({ name: request.name, phone: request.phone }));
      requestForm.reset();
      requestForm.name.value = request.name;
      requestForm.phone.value = request.phone;
      message.textContent = "Service request submitted successfully.";
      await renderCustomerRequests();
    } catch (err) {
      message.textContent = `Unable to submit request. ${err.message || ""}`.trim();
    }
  });

  renderCustomerRequests();
  bindCustomerHeaderFooterActions();
  bindIntroInteractions();
  initIntroSlider();
}

function initializeStoreMapFinder() {
  const mapFrame = document.getElementById("storeMapFrame");
  const searchInput = document.getElementById("storeSearchInput");
  const findBtn = document.getElementById("findStoresBtn");
  const useLocationBtn = document.getElementById("useLocationBtn");
  const pinCodeInput = document.getElementById("pinCodeInput");
  const findByPinBtn = document.getElementById("findByPinBtn");
  const pinServiceResults = document.getElementById("pinServiceResults");
  const statusText = document.getElementById("storeMapStatus");
  const headerPinInput = document.getElementById("headerPinSearchInput");
  const headerPinBtn = document.getElementById("headerPinSearchBtn");
  const headerPinStatus = document.getElementById("headerPinSearchStatus");
  const dummyPinStores = {
    "401101": [
      { category: "Medical Store", name: "Mira Road Medico", area: "Mira Road East 401101", phone: "9001122334" },
      { category: "Grocery", name: "Fresh Basket Mart", area: "Naya Nagar 401101", phone: "9002233445" },
      { category: "Hardware", name: "QuickFix Hardware", area: "Shanti Park 401101", phone: "9003344556" },
      { category: "Electrician", name: "Power Help Point", area: "Mira Bhayandar 401101", phone: "9004455667" }
    ]
  };

  if (
    !mapFrame ||
    !searchInput ||
    !findBtn ||
    !useLocationBtn ||
    !pinCodeInput ||
    !findByPinBtn ||
    !pinServiceResults ||
    !statusText
  ) {
    return;
  }

  let currentCoords = null;

  const getMapUrl = (query, coords) => {
    const cleanedQuery = query.trim() || "stores";
    const locationText = coords ? ` near ${coords.lat},${coords.lng}` : " near me";
    return `https://www.google.com/maps?q=${encodeURIComponent(`${cleanedQuery}${locationText}`)}&output=embed`;
  };

  const updateMap = () => {
    const query = searchInput.value;
    mapFrame.src = getMapUrl(query, currentCoords);
    statusText.textContent = currentCoords
      ? `Showing nearby results around your location for "${query.trim() || "stores"}".`
      : `Showing map for "${query.trim() || "stores"}". Use location for more accurate nearby stores.`;
  };

  const normalizePinCode = (value) => value.replace(/[^\d]/g, "").slice(0, 6);

  const renderPinResults = (providers, pinCode) => {
    pinServiceResults.innerHTML = "";

    if (!providers.length) {
      pinServiceResults.innerHTML = `
        <article class="pin-service-card">
          <h4>No nearby service found</h4>
          <p>No active provider matched PIN ${pinCode}. Ask provider to add this area PIN.</p>
        </article>
      `;
      return;
    }

    providers.forEach((provider) => {
      const card = document.createElement("article");
      card.className = "pin-service-card";
      card.innerHTML = `
        <h4>${provider.category}</h4>
        <p><strong>Provider:</strong> ${provider.name}</p>
        <p><strong>Area:</strong> ${provider.area}</p>
        <p><strong>Phone:</strong> ${provider.phone}</p>
      `;
      pinServiceResults.appendChild(card);
    });
  };

  const findServicesByPin = async (pinSource = "main") => {
    const pinCode = normalizePinCode(pinCodeInput.value.trim());
    pinCodeInput.value = pinCode;

    if (pinCode.length !== 6) {
      statusText.textContent = "Please enter a valid 6-digit PIN code.";
      pinServiceResults.innerHTML = "";
      pinCodeInput.focus();
      if (headerPinStatus && pinSource === "header") {
        headerPinStatus.textContent = "Please enter a valid 6-digit PIN.";
      }
      return;
    }

    let providersFromApi = [];
    try {
      const data = await refreshServiceData();
      providersFromApi = data.providers || [];
    } catch {
      providersFromApi = [];
    }
    const providerMatches = providersFromApi.filter((provider) => {
      const area = provider.area?.toString().toLowerCase() || "";
      return provider.active && area.includes(pinCode);
    });
    const dummyMatches = (dummyPinStores[pinCode] || []).map((item) => ({
      ...item,
      active: true
    }));
    const providers = [...providerMatches, ...dummyMatches];

    renderPinResults(providers, pinCode);
    mapFrame.src = `https://www.google.com/maps?q=${encodeURIComponent(`services near ${pinCode}`)}&output=embed`;
    statusText.textContent = `Showing services available near PIN ${pinCode}.`;
    if (headerPinStatus) {
      headerPinStatus.textContent = providers.length
        ? `${providers.length} nearby stores/services found for PIN ${pinCode}.`
        : `No nearby stores found for PIN ${pinCode}.`;
    }
  };

  findBtn.addEventListener("click", updateMap);

  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      updateMap();
    }
  });

  pinCodeInput.addEventListener("input", () => {
    pinCodeInput.value = normalizePinCode(pinCodeInput.value);
  });

  pinCodeInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      findServicesByPin();
    }
  });

  findByPinBtn.addEventListener("click", findServicesByPin);

  headerPinBtn?.addEventListener("click", () => {
    if (!headerPinInput) return;
    const normalized = normalizePinCode(headerPinInput.value.trim());
    headerPinInput.value = normalized;
    pinCodeInput.value = normalized;
    findServicesByPin("header");
  });

  headerPinInput?.addEventListener("input", () => {
    headerPinInput.value = normalizePinCode(headerPinInput.value);
  });

  headerPinInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      headerPinBtn?.click();
    }
  });

  useLocationBtn.addEventListener("click", () => {
    if (!navigator.geolocation) {
      statusText.textContent = "Geolocation is not supported in this browser.";
      return;
    }

    useLocationBtn.disabled = true;
    statusText.textContent = "Fetching your current location...";

    navigator.geolocation.getCurrentPosition(
      (position) => {
        currentCoords = {
          lat: position.coords.latitude.toFixed(5),
          lng: position.coords.longitude.toFixed(5)
        };
        updateMap();
        useLocationBtn.disabled = false;
      },
      () => {
        statusText.textContent = "Location access denied or unavailable. Please search manually.";
        useLocationBtn.disabled = false;
      },
      {
        enableHighAccuracy: true,
        timeout: 10000
      }
    );
  });
}

async function renderCustomerRequests() {
  const container = document.getElementById("customerRequests");
  if (!container) return;

  const customerData = JSON.parse(localStorage.getItem(storageKeys.customer) || "null");
  const phone = customerData?.phone;
  let requests = [];
  try {
    const data = await refreshServiceData();
    requests = (data.requests || []).filter((item) => (phone ? item.phone === phone : false));
  } catch {
    requests = [];
  }

  container.innerHTML = "";

  if (!requests.length) {
    container.appendChild(createItem("<p>No requests yet. Submit your first booking.</p>"));
    return;
  }

  requests.forEach((item) => {
    container.appendChild(
      createItem(`
        <span class="badge">${item.status}</span>
        <h4>${item.category}</h4>
        <p><strong>Date:</strong> ${formatDate(item.date)}</p>
        <p><strong>Address:</strong> ${item.address}</p>
        <p><strong>Details:</strong> ${item.details}</p>
      `)
    );
  });
}

function initProvider() {
  fillCategoryOptions("providerCategory");

  const providerForm = document.getElementById("providerForm");
  const message = document.getElementById("providerMessage");
  const documentsInput = document.getElementById("providerDocuments");
  const documentsInfo = document.getElementById("providerDocumentsInfo");
  const profileImageInput = document.getElementById("providerProfileImage");
  const profileImageInfo = document.getElementById("providerProfileImageInfo");
  const resetBtn = document.getElementById("providerFormResetBtn");

  const updateFileInfo = (input, target, emptyText) => {
    if (!target) return;
    const files = Array.from(input?.files || []);
    target.textContent = files.length
      ? files.map((file) => file.name).join(", ")
      : emptyText;
  };

  documentsInput?.addEventListener("change", () => {
    updateFileInfo(
      documentsInput,
      documentsInfo,
      "PDF, JPG, PNG supported. Multiple files allowed."
    );
  });

  profileImageInput?.addEventListener("change", () => {
    updateFileInfo(
      profileImageInput,
      profileImageInfo,
      "Optional image for better listing appearance."
    );
  });

  providerForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(providerForm);
    const documentNames = Array.from(documentsInput?.files || []).map((file) => file.name);
    const profileImageName = profileImageInput?.files?.[0]?.name || "";
    const provider = {
      id: crypto.randomUUID(),
      name: formData.get("name")?.toString().trim(),
      email: formData.get("email")?.toString().trim(),
      phone: formData.get("phone")?.toString().trim(),
      category: formData.get("category")?.toString().trim(),
      area: formData.get("area")?.toString().trim(),
      experience: formData.get("experience")?.toString().trim(),
      serviceMode: formData.get("serviceMode")?.toString().trim() || "Home Visit",
      basePrice: formData.get("basePrice")?.toString().trim() || "On request",
      availability: formData.get("availability")?.toString().trim() || "Available Today",
      portfolio: formData.get("portfolio")?.toString().trim() || "",
      description: formData.get("description")?.toString().trim(),
      languages: formData.get("languages")?.toString().trim() || "",
      teamSize: formData.get("teamSize")?.toString().trim() || "",
      gstNumber: formData.get("gstNumber")?.toString().trim() || "",
      emergencyContact: formData.get("emergencyContact")?.toString().trim() || "",
      documentNames,
      profileImageName,
      documentStatus: documentNames.length ? "Uploaded" : "Pending Check",
      verificationStatus: documentNames.length ? "Pending Review" : "Pending Documents",
      active: false,
      canServeCustomers: false,
      submittedToAdminAt: new Date().toISOString()
    };

    if (!provider.name || !provider.email || !provider.phone || !provider.category || !provider.area) {
      message.textContent = "Please fill all required fields.";
      return;
    }

    message.textContent = "Submitting provider details...";
    try {
      await fetchServiceApiJson("/api/service/providers", {
        method: "POST",
        body: {
          id: provider.id,
          name: provider.name,
          email: provider.email,
          phone: provider.phone,
          category: provider.category,
          area: provider.area,
          experience: provider.experience,
          serviceMode: provider.serviceMode,
          basePrice: provider.basePrice,
          availability: provider.availability,
          portfolio: provider.portfolio,
          description: provider.description,
          documentNames: provider.documentNames,
          profileImageName: provider.profileImageName,
          documentStatus: provider.documentStatus,
          verificationStatus: provider.verificationStatus,
          active: provider.active,
          canServeCustomers: provider.canServeCustomers,
          submittedToAdminAt: provider.submittedToAdminAt,
          languages: provider.languages,
          teamSize: provider.teamSize,
          gstNumber: provider.gstNumber,
          emergencyContact: provider.emergencyContact
        }
      });

      providerForm.reset();
      if (documentsInfo) {
        documentsInfo.textContent = "PDF, JPG, PNG supported. Multiple files allowed.";
      }
      if (profileImageInfo) {
        profileImageInfo.textContent = "Optional image for better listing appearance.";
      }
      message.textContent = "Professional provider profile submitted for review.";
      await renderProviders();
    } catch (err) {
      message.textContent = `Unable to submit provider details. ${err.message || ""}`.trim();
    }
  });

  resetBtn?.addEventListener("click", () => {
    if (documentsInfo) {
      documentsInfo.textContent = "PDF, JPG, PNG supported. Multiple files allowed.";
    }
    if (profileImageInfo) {
      profileImageInfo.textContent = "Optional image for better listing appearance.";
    }
    if (message) {
      message.textContent = "";
    }
  });

  renderProviders();
  bindProviderHeaderActions();
}

function bindProviderHeaderActions() {
  const themeSwitch = document.getElementById("providerThemeSwitch");
  if (!themeSwitch) return;

  const savedTheme = localStorage.getItem("serviceHubProviderTheme");
  if (savedTheme === "dark") {
    document.body.classList.add("theme-dark");
    themeSwitch.checked = true;
  }

  themeSwitch.addEventListener("change", () => {
    const dark = themeSwitch.checked;
    document.body.classList.toggle("theme-dark", dark);
    localStorage.setItem("serviceHubProviderTheme", dark ? "dark" : "light");
  });
}

function bindAdminThemeActions() {
  const themeSwitch = document.getElementById("adminThemeSwitch");
  if (!themeSwitch) return;

  const savedTheme = localStorage.getItem("serviceHubAdminTheme");
  if (savedTheme === "dark") {
    document.body.classList.add("theme-dark");
    themeSwitch.checked = true;
  }

  themeSwitch.addEventListener("change", () => {
    const dark = themeSwitch.checked;
    document.body.classList.toggle("theme-dark", dark);
    localStorage.setItem("serviceHubAdminTheme", dark ? "dark" : "light");
  });
}

async function renderProviders() {
  const list = document.getElementById("providerList");
  if (!list) return;
  let providers = [];
  try {
    const data = await refreshServiceData();
    providers = data.providers || [];
  } catch {
    providers = [];
  }
  list.innerHTML = "";

  const totalCount = document.getElementById("providerTotalCount");
  const activeCount = document.getElementById("providerActiveCount");
  const docsCount = document.getElementById("providerDocsCount");
  if (totalCount) totalCount.textContent = String(providers.length);
  if (activeCount) activeCount.textContent = String(providers.filter((provider) => provider.active).length);
  if (docsCount) {
    docsCount.textContent = String(
      providers.filter((provider) => Array.isArray(provider.documentNames) && provider.documentNames.length).length
    );
  }

  if (!providers.length) {
    list.appendChild(
      createItem(`
        <h4>No providers registered yet</h4>
        <p>Create the first professional provider profile from the form.</p>
      `)
    );
    return;
  }

  providers.forEach((provider) => {
    const documentText = Array.isArray(provider.documentNames) && provider.documentNames.length
      ? provider.documentNames.join(", ")
      : "No file uploaded";
    const portfolioText = provider.portfolio
      ? `<p><strong>Portfolio:</strong> <a href="${provider.portfolio}" target="_blank" rel="noopener noreferrer">${provider.portfolio}</a></p>`
      : "";
    list.appendChild(
      createItem(`
        <span class="badge">${provider.active ? "Active" : "Inactive"}</span>
        <h4>${provider.name}</h4>
        <p><strong>Email:</strong> ${provider.email}</p>
        <p><strong>Category:</strong> ${provider.category}</p>
        <p><strong>Area:</strong> ${provider.area}</p>
        <p><strong>Experience:</strong> ${provider.experience} years</p>
        <p><strong>Phone:</strong> ${provider.phone}</p>
        <p><strong>Service Mode:</strong> ${provider.serviceMode || "Home Visit"}</p>
        <p><strong>Starting Price:</strong> ${provider.basePrice || "On request"}</p>
        <p><strong>Availability:</strong> ${provider.availability || "Available Today"}</p>
        <p><strong>Documents:</strong> ${documentText}</p>
        ${portfolioText}
        <p>${provider.description}</p>
        <div class="provider-card-meta">
          <span>${provider.verificationStatus || "Pending Review"}</span>
          <span>${provider.documentStatus || "Pending Check"}</span>
          ${provider.profileImageName ? `<span>Image: ${provider.profileImageName}</span>` : ""}
        </div>
      `)
    );
  });
}

function initAdmin() {
  const authPanel = document.getElementById("adminAuthPanel");
  const dashboard = document.getElementById("adminDashboard");
  const setupPanel = document.getElementById("adminSetupPanel");
  const setupForm = document.getElementById("adminSetupForm");
  const setupMessage = document.getElementById("adminSetupMessage");
  const cardDivider = document.getElementById("adminCardDivider");
  const loginShell = document.getElementById("adminLoginShell");
  const loginForm = document.getElementById("adminLoginForm");
  const otpPanel = document.getElementById("adminOtpPanel");
  const otpForm = document.getElementById("adminOtpForm");
  const resendOtpBtn = document.getElementById("adminResendOtpBtn");
  const resetToggleBtn = document.getElementById("adminResetToggleBtn");
  const resetPanel = document.getElementById("adminResetPanel");
  const resetForm = document.getElementById("adminResetForm");
  const sendResetCodeBtn = document.getElementById("adminSendResetCodeBtn");
  const resetMessage = document.getElementById("adminResetMessage");
  const changeForm = document.getElementById("adminChangeForm");
  const changeMessage = document.getElementById("adminChangeMessage");
  const trendMonthFilter = document.getElementById("adminTrendMonthFilter");
  const trendSearch = document.getElementById("adminTrendSearch");
  const sideMenu = document.getElementById("adminSideMenu");
  const menuButtons = Array.from(document.querySelectorAll(".admin-menu-btn"));
  const dashboardSections = Array.from(document.querySelectorAll("[data-admin-section]"));
  const message = document.getElementById("adminLoginMessage");
  const showPassword = document.getElementById("adminShowPassword");
  const passwordInput = document.getElementById("adminPasswordInput");
  const logoutBtn = document.getElementById("adminLogoutBtn");
  const freshResetBtn = document.getElementById("adminFreshResetBtn");
  const headerNote = document.getElementById("adminHeaderNote");
  const queryParams = new URLSearchParams(window.location.search);
  let pendingOtpChallenge = null;
  let pendingLoginPayload = null;

  bindAdminThemeActions();
  maybeResetLegacyAdminWorkspace();

  const setLoginMessage = (text, color = "#157c49") => {
    if (!message) return;
    message.textContent = text;
    message.style.color = color;
  };

  const setSetupMessage = (text, color = "#157c49") => {
    if (!setupMessage) return;
    setupMessage.textContent = text;
    setupMessage.style.color = color;
  };

  const setResetMessage = (text, color = "#157c49") => {
    if (!resetMessage) return;
    resetMessage.textContent = text;
    resetMessage.style.color = color;
  };

  const setChangeMessage = (text, color = "#157c49") => {
    if (!changeMessage) return;
    changeMessage.textContent = text;
    changeMessage.style.color = color;
  };

  const toggleAdminView = (authenticated, session = null) => {
    if (authPanel) authPanel.hidden = authenticated;
    if (dashboard) dashboard.hidden = !authenticated;
    if (logoutBtn) logoutBtn.hidden = !authenticated;
    if (headerNote) {
      headerNote.textContent = authenticated
        ? `Welcome, ${session?.username || "Admin"} (${formatRoleLabel(session?.role)}). Manage providers and bookings securely.`
        : "Admin access for service monitoring and control.";
    }
  };

  const refreshAdminSetupUi = () => {
    const configured = hasConfiguredAdminAccount();
    if (setupPanel) setupPanel.hidden = configured;
    if (cardDivider) cardDivider.hidden = true;
    if (loginShell) loginShell.hidden = false;
    if (freshResetBtn) freshResetBtn.hidden = false;
    if (headerNote) {
      headerNote.textContent = configured
        ? "Secure admin workspace with a clean setup and focused access control."
        : "Create your admin owner account to start with a fresh, professional workspace.";
    }
    if (!configured) {
      if (otpPanel) otpPanel.hidden = true;
      if (resetPanel) resetPanel.hidden = true;
    }
  };

  const setAdminSectionView = (targetSection = "access", options = {}) => {
    const shouldSyncUrl = options.syncUrl !== false;
    const sectionNames = dashboardSections.map((section) => section.getAttribute("data-admin-section"));
    const resolvedSection = sectionNames.includes(targetSection) ? targetSection : (sectionNames[0] || "access");

    dashboardSections.forEach((section) => {
      const sectionName = section.getAttribute("data-admin-section");
      section.hidden = sectionName !== resolvedSection;
    });
    menuButtons.forEach((button) => {
      button.classList.toggle("active", button.dataset.targetSection === resolvedSection);
    });
    sessionStorage.setItem(adminSelectedSectionKey, resolvedSection);
    if (shouldSyncUrl) {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("tab", resolvedSection);
      window.history.replaceState({}, "", nextUrl.toString());
    }
    const targetPanel = dashboardSections.find(
      (section) => section.getAttribute("data-admin-section") === resolvedSection
    );
    if (options.scroll !== false) {
      targetPanel?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const currentSession = readAdminSession();
  const isAuthenticated = Boolean(currentSession?.authenticated);
  if (isAuthenticated) {
    window.location.href = adminConsoleUrl;
    return;
  }
  refreshAdminSetupUi();
  toggleAdminView(isAuthenticated, currentSession);
  if (!isAuthenticated) {
    const errorMessage = queryParams.get("error");
    const successMessage = queryParams.get("success");
    if (errorMessage) {
      setLoginMessage(errorMessage, "#c62828");
    } else if (successMessage) {
      setLoginMessage(successMessage, "#157c49");
    }
  }
  showPassword?.addEventListener("click", () => {
    if (!passwordInput) return;
    const shouldShow = passwordInput.type === "password";
    passwordInput.type = shouldShow ? "text" : "password";
    showPassword.setAttribute("aria-pressed", shouldShow ? "true" : "false");
    showPassword.setAttribute("aria-label", shouldShow ? "Hide password" : "Show password");
  });

  setupForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(setupForm);
    const username = formData.get("username")?.toString().trim() || "";
    const email = formData.get("email")?.toString().trim() || "";
    const password = formData.get("password")?.toString() || "";
    const confirmPassword = formData.get("confirmPassword")?.toString() || "";

    if (!username || !email || !password || !confirmPassword) {
      setSetupMessage("Please fill in all setup fields.", "#c62828");
      return;
    }
    if (password.length < 6) {
      setSetupMessage("Password must be at least 6 characters.", "#c62828");
      return;
    }
    if (password !== confirmPassword) {
      setSetupMessage("Password and confirm password must match.", "#c62828");
      return;
    }

    clearAdminWorkspaceData();
    localStorage.setItem(adminSetupVersionKey, adminSetupVersion);
    const user = createFreshAdminAccount({ username, email, password });
    setupForm.reset();
    loginForm?.reset();
    if (loginForm) {
      const usernameField = loginForm.elements.namedItem("username");
      if (usernameField instanceof HTMLInputElement) {
        usernameField.value = user.email || user.username;
      }
    }
    setSetupMessage("Admin owner account created. Login with these credentials below.", "#157c49");
    setLoginMessage("Owner account saved successfully. Please sign in.", "#157c49");
    refreshAdminSetupUi();
  });

  loginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const username = formData.get("username")?.toString().trim().toLowerCase() || "";
    const password = formData.get("password")?.toString().trim() || "";
    const rememberSession = true;
    if (!username || !password) {
      setLoginMessage("Username/email and password are required.", "#c62828");
      return;
    }

    setLoginMessage("Signing in...", "#0d4e96");
    try {
      const response = await fetchApiJson("/api/admin/login", {}, {
        method: "POST",
        body: { username, password }
      });

      if (response?.token) {
        const adminInfo = response.admin || {};
        const session = {
          authenticated: true,
          token: response.token,
          username: adminInfo.username || adminInfo.email || username,
          role: adminInfo.role || "staff",
          email: adminInfo.email || "",
          loginAt: new Date().toISOString()
        };
        setAdminSession(session, rememberSession);
        setLoginMessage(`Login successful as ${session.username}.`, "#157c49");
        pendingOtpChallenge = null;
        pendingLoginPayload = null;
        if (otpPanel) otpPanel.hidden = true;
        loginForm?.reset();
        if (passwordInput) passwordInput.type = "password";
        showPassword?.setAttribute("aria-pressed", "false");
        showPassword?.setAttribute("aria-label", "Show password");
        window.location.href = adminConsoleUrl;
        return;
      }

      if (!response?.requiresOtp || !response?.challengeId) {
        setLoginMessage("Login failed. Please try again.", "#c62828");
        return;
      }

      pendingLoginPayload = { username, password };
      pendingOtpChallenge = {
        challengeId: response.challengeId,
        rememberSession,
        admin: response.admin || null
      };
      if (otpPanel) otpPanel.hidden = false;
      otpForm?.reset();

      const deliveryText = response.delivery === "email"
        ? "OTP sent to your email."
        : response.delivery === "sms"
          ? "OTP sent by SMS."
          : "OTP generated.";
      setLoginMessage(deliveryText, "#0d4e96");
    } catch (err) {
      setLoginMessage(`Login failed: ${err.message || "Server error"}`, "#c62828");
    }
  });

  otpForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!pendingOtpChallenge) {
      setLoginMessage("No OTP challenge found. Please login again.", "#c62828");
      return;
    }

    const formData = new FormData(otpForm);
    const enteredOtp = formData.get("otp")?.toString().trim() || "";
    if (!enteredOtp) {
      setLoginMessage("Please enter the 6-digit OTP.", "#c62828");
      return;
    }

    try {
      const response = await fetchApiJson("/api/admin/verify-otp", {}, {
        method: "POST",
        body: { challengeId: pendingOtpChallenge.challengeId, otp: enteredOtp }
      });

      if (!response?.token) {
        setLoginMessage("OTP verification failed.", "#c62828");
        return;
      }

      const adminInfo = response.admin || pendingOtpChallenge.admin || {};
      const session = {
        authenticated: true,
        token: response.token,
        username: adminInfo.username || adminInfo.email || "admin",
        role: adminInfo.role || "staff",
        email: adminInfo.email || "",
        loginAt: new Date().toISOString()
      };
      setAdminSession(session, pendingOtpChallenge.rememberSession);

      setLoginMessage(`Login successful as ${session.username}.`, "#157c49");
      pendingOtpChallenge = null;
      pendingLoginPayload = null;
        if (otpPanel) otpPanel.hidden = true;
        loginForm?.reset();
        otpForm?.reset();
        if (passwordInput) passwordInput.type = "password";
        showPassword?.setAttribute("aria-pressed", "false");
        showPassword?.setAttribute("aria-label", "Show password");
        window.location.href = adminConsoleUrl;
    } catch (err) {
      setLoginMessage(`OTP verification failed: ${err.message || "Server error"}`, "#c62828");
    }
  });

  resendOtpBtn?.addEventListener("click", async () => {
    if (!pendingLoginPayload) {
      setLoginMessage("Please login again to request a new OTP.", "#c62828");
      return;
    }
    setLoginMessage("Requesting a new OTP...", "#0d4e96");
    try {
      const response = await fetchApiJson("/api/admin/login", {}, {
        method: "POST",
        body: pendingLoginPayload
      });
      if (!response?.challengeId) {
        setLoginMessage("Unable to resend OTP. Please login again.", "#c62828");
        return;
      }
      pendingOtpChallenge = {
        challengeId: response.challengeId,
        rememberSession: pendingOtpChallenge?.rememberSession,
        admin: response.admin || null
      };
      const deliveryText = response.delivery === "email"
        ? "OTP sent to your email."
        : response.delivery === "sms"
          ? "OTP sent by SMS."
          : "OTP generated.";
      setLoginMessage(deliveryText, "#0d4e96");
    } catch (err) {
      setLoginMessage(`Unable to resend OTP: ${err.message || "Server error"}`, "#c62828");
    }
  });

  resetToggleBtn?.addEventListener("click", () => {
    window.location.href = "admin-reset.html";
  });

  sendResetCodeBtn?.addEventListener("click", async () => {
    if (!resetForm) return;
    const formData = new FormData(resetForm);
    const username = formData.get("username")?.toString().trim().toLowerCase() || "";
    if (!username) {
      setResetMessage("Username, email, or phone is required.", "#c62828");
      return;
    }
    setResetMessage("Requesting reset code...", "#0d4e96");
    try {
      const response = await fetchApiJson("/api/admin/reset/request", {}, {
        method: "POST",
        body: { username }
      });
      const deliveryText = response?.delivery === "sms"
        ? "Reset code sent by SMS."
        : response?.delivery === "email"
          ? "Reset code sent to your email."
          : "Reset code generated.";
      setResetMessage(deliveryText, "#0d4e96");
    } catch (err) {
      setResetMessage(`Reset request failed: ${err.message || "Server error"}`, "#c62828");
    }
  });

  resetForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(resetForm);
    const username = formData.get("username")?.toString().trim().toLowerCase() || "";
    const resetCode = formData.get("resetCode")?.toString().trim() || "";
    const newPassword = formData.get("newPassword")?.toString().trim() || "";
    if (newPassword.length < 6) {
      setResetMessage("New password must be at least 6 characters.", "#c62828");
      return;
    }

    try {
      await fetchApiJson("/api/admin/reset/confirm", {}, {
        method: "POST",
        body: { username, resetCode, newPassword }
      });
      setResetMessage("Password updated successfully. You can login with your new password.", "#157c49");
      resetForm.reset();
    } catch (err) {
      setResetMessage(`Reset failed: ${err.message || "Server error"}`, "#c62828");
    }
  });

  changeForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(changeForm);
    const previousLogin = formData.get("previousLogin")?.toString().trim() || "";
    const resetCode = formData.get("resetCode")?.toString().trim() || "";
    const newUsername = formData.get("newUsername")?.toString().trim() || "";
    const newEmail = formData.get("newEmail")?.toString().trim() || "";
    const newPhone = formData.get("newPhone")?.toString().trim() || "";
    const newPassword = formData.get("newPassword")?.toString().trim() || "";

    if (!previousLogin || !resetCode || !newUsername || !newEmail || !newPhone || !newPassword) {
      setChangeMessage("Please fill in all admin change fields.", "#c62828");
      return;
    }
    if (newPassword.length < 6) {
      setChangeMessage("New password must be at least 6 characters.", "#c62828");
      return;
    }

    setChangeMessage("Updating admin access...", "#0d4e96");
    try {
      const response = await fetchApiJson("/api/admin/reset/change-account", {}, {
        method: "POST",
        body: { previousLogin, resetCode, newUsername, newEmail, newPhone, newPassword }
      });
      setChangeMessage(response?.message || "Admin access updated successfully.", "#157c49");
      changeForm.reset();
    } catch (err) {
      setChangeMessage(`Admin update failed: ${err.message || "Server error"}`, "#c62828");
    }
  });

  logoutBtn?.addEventListener("click", () => {
    setAdminSession(null);
    setLoginMessage("You have logged out successfully.", "#157c49");
    if (loginForm) loginForm.reset();
    if (otpForm) otpForm.reset();
    if (passwordInput) passwordInput.type = "password";
    showPassword?.setAttribute("aria-pressed", "false");
    showPassword?.setAttribute("aria-label", "Show password");
    if (otpPanel) otpPanel.hidden = true;
    pendingOtpChallenge = null;
    toggleAdminView(false);
    sessionStorage.removeItem(adminSelectedSectionKey);
    setAdminSectionView("access");
  });

  freshResetBtn?.addEventListener("click", (event) => {
    if (freshResetBtn instanceof HTMLAnchorElement) return;
    event.preventDefault();
    window.location.href = "admin-reset.html#change-admin";
  });

  if (!window.__serviceHubAdminResizeBound) {
    window.addEventListener("resize", () => {
      if (document.body.dataset.page === "admin" && readAdminSession()?.authenticated) {
        renderAdminPerformanceChart(getCachedRequests());
        const cachedTrend = adminOverviewCache?.data?.trendPoints || null;
        renderOverviewTrendChart(getCachedRequests(), cachedTrend);
      }
    });
    window.__serviceHubAdminResizeBound = true;
  }

  trendMonthFilter?.addEventListener("change", () => {
    if (readAdminSession()?.authenticated) {
      const requests = getCachedRequests();
      renderOverviewTrendChart(requests);
      refreshAdminOverviewFromApi(buildLocalOverviewContext(requests), { force: true });
    }
  });

  trendSearch?.addEventListener("input", () => {
    if (readAdminSession()?.authenticated) {
      const requests = getCachedRequests();
      renderOverviewTrendChart(requests);
      refreshAdminOverviewFromApi(buildLocalOverviewContext(requests), { force: true });
    }
  });

  sideMenu?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const menuTarget = target.closest(".admin-menu-btn");
    if (!(menuTarget instanceof HTMLElement)) return;
    const section = menuTarget.dataset.targetSection || "access";
    const isLink = menuTarget.tagName === "A";
    if (isLink) return;
    setAdminSectionView(section);
  });

  document.body.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;
    const currentAdmin = readAdminSession();
    if (!currentAdmin?.authenticated) return;
    await ensureServiceData();

    const providerId = target.dataset.providerId;
    const requestId = target.dataset.requestId;
    const targetUsername = target.dataset.targetUser;
    const mapQuery = target.dataset.mapQuery;

    if (mapQuery && target.dataset.action === "focus-demo-store") {
      const frame = document.getElementById("adminRealtimeMapFrame");
      if (frame) {
        frame.src = `https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`;
      }
      setAdminSectionView("analytics");
      return;
    }

    if (target.dataset.action === "clear-audit-log") {
      if (!hasAdminPermission(currentAdmin, "clear_logs")) return;
      writeData(storageKeys.adminActivity, []);
      appendAdminActivity({
        actor: currentAdmin.username,
        role: currentAdmin.role,
        action: "Audit Log Cleared",
        details: "All admin activity records were cleared."
      });
      renderAdmin(readAdminSession());
      return;
    }

    if (providerId && target.dataset.action === "toggle-provider") {
      if (!hasAdminPermission(currentAdmin, "manage_providers")) return;
      const providers = getCachedProviders();
      const currentProvider = providers.find((provider) => String(provider.id) === String(providerId));
      const nextActive = !currentProvider?.active;
      try {
        await fetchServiceApiJson(`/api/service/providers/${providerId}`, {
          method: "PATCH",
          body: { active: nextActive, canServeCustomers: nextActive }
        });
        if (currentProvider) {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Provider Status Updated",
            details: `${currentProvider.name} marked as ${nextActive ? "Active" : "Inactive"}.`
          });
        }
        await refreshServiceData({ force: true });
        renderAdmin(readAdminSession());
      } catch (err) {
        appendAdminActivity({
          actor: currentAdmin.username,
          role: currentAdmin.role,
          action: "Provider Update Failed",
          details: `Unable to update provider status. ${err.message || ""}`.trim()
        });
      }
      return;
    }

    if (providerId && target.dataset.action === "accept-provider") {
      if (!hasAdminPermission(currentAdmin, "manage_providers")) return;
      const providers = getCachedProviders();
      const currentProvider = providers.find((provider) => String(provider.id) === String(providerId));
      try {
        await fetchServiceApiJson(`/api/service/providers/${providerId}`, {
          method: "PATCH",
          body: {
            active: true,
            canServeCustomers: true,
            verificationStatus: "Approved",
            documentStatus: currentProvider?.documentStatus || "Verified"
          }
        });
        if (currentProvider) {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Provider Accepted",
            details: `${currentProvider.name} has been accepted and marked approved.`
          });
        }
        await refreshServiceData({ force: true });
        renderAdmin(readAdminSession());
      } catch (err) {
        appendAdminActivity({
          actor: currentAdmin.username,
          role: currentAdmin.role,
          action: "Provider Update Failed",
          details: `Unable to accept provider. ${err.message || ""}`.trim()
        });
      }
      return;
    }

    if (providerId && target.dataset.action === "reject-provider") {
      if (!hasAdminPermission(currentAdmin, "manage_providers")) return;
      const providers = getCachedProviders();
      const currentProvider = providers.find((provider) => String(provider.id) === String(providerId));
      try {
        await fetchServiceApiJson(`/api/service/providers/${providerId}`, {
          method: "PATCH",
          body: { active: false, canServeCustomers: false, verificationStatus: "Rejected" }
        });
        if (currentProvider) {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Provider Rejected",
            details: `${currentProvider.name} rejected for onboarding.`
          });
        }
        await refreshServiceData({ force: true });
        renderAdmin(readAdminSession());
      } catch (err) {
        appendAdminActivity({
          actor: currentAdmin.username,
          role: currentAdmin.role,
          action: "Provider Update Failed",
          details: `Unable to reject provider. ${err.message || ""}`.trim()
        });
      }
      return;
    }

    if (providerId && target.dataset.action === "check-provider-docs") {
      if (!hasAdminPermission(currentAdmin, "manage_providers")) return;
      const providers = getCachedProviders();
      const currentProvider = providers.find((provider) => String(provider.id) === String(providerId));
      const currentDoc = getProviderDocumentStatus(currentProvider);
      const nextDoc =
        currentDoc === "Pending Check" ? "Verified" : currentDoc === "Verified" ? "Need Reupload" : "Verified";
      try {
        await fetchServiceApiJson(`/api/service/providers/${providerId}`, {
          method: "PATCH",
          body: { documentStatus: nextDoc }
        });
        if (currentProvider) {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Document Check",
            details: `${currentProvider.name} document status updated to ${nextDoc}.`
          });
        }
        await refreshServiceData({ force: true });
        renderAdmin(readAdminSession());
      } catch (err) {
        appendAdminActivity({
          actor: currentAdmin.username,
          role: currentAdmin.role,
          action: "Provider Update Failed",
          details: `Unable to update document status. ${err.message || ""}`.trim()
        });
      }
      return;
    }

    if (requestId && target.dataset.action === "advance-request") {
      if (!hasAdminPermission(currentAdmin, "manage_requests")) return;
      const nextStatus = {
        Pending: "In Progress",
        "In Progress": "Completed",
        Rejected: "Rejected",
        Completed: "Completed"
      };

      const requests = getCachedRequests();
      const currentRequest = requests.find((request) => String(request.id) === String(requestId));
      const previousStatus = currentRequest?.status || "Pending";
      const next = nextStatus[previousStatus] || "Pending";
      try {
        await fetchServiceApiJson(`/api/service/requests/${requestId}`, {
          method: "PATCH",
          body: { status: next }
        });
        if (currentRequest) {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Request Status Updated",
            details: `${currentRequest.category} for ${currentRequest.name}: ${previousStatus} -> ${next}.`
          });
        }
        await refreshServiceData({ force: true });
        renderAdmin(readAdminSession());
      } catch (err) {
        appendAdminActivity({
          actor: currentAdmin.username,
          role: currentAdmin.role,
          action: "Request Update Failed",
          details: `Unable to update request status. ${err.message || ""}`.trim()
        });
      }
      return;
    }

    if (requestId && target.dataset.action === "accept-request") {
      if (!hasAdminPermission(currentAdmin, "manage_requests")) return;
      const requests = getCachedRequests();
      const currentRequest = requests.find((request) => String(request.id) === String(requestId));
      const previousStatus = currentRequest?.status || "Pending";
      const next = previousStatus === "Completed" ? "Completed" : "In Progress";
      try {
        await fetchServiceApiJson(`/api/service/requests/${requestId}`, {
          method: "PATCH",
          body: { status: next }
        });
        if (currentRequest) {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Request Accepted",
            details: `${currentRequest.category} for ${currentRequest.name}: ${previousStatus} -> ${next}.`
          });
        }
        await refreshServiceData({ force: true });
        renderAdmin(readAdminSession());
      } catch (err) {
        appendAdminActivity({
          actor: currentAdmin.username,
          role: currentAdmin.role,
          action: "Request Update Failed",
          details: `Unable to accept request. ${err.message || ""}`.trim()
        });
      }
      return;
    }

    if (requestId && target.dataset.action === "reject-request") {
      if (!hasAdminPermission(currentAdmin, "manage_requests")) return;
      const requests = getCachedRequests();
      const currentRequest = requests.find((request) => String(request.id) === String(requestId));
      const previousStatus = currentRequest?.status || "Pending";
      try {
        await fetchServiceApiJson(`/api/service/requests/${requestId}`, {
          method: "PATCH",
          body: { status: "Rejected" }
        });
        if (currentRequest) {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Request Rejected",
            details: `${currentRequest.category} for ${currentRequest.name}: ${previousStatus} -> Rejected.`
          });
        }
        await refreshServiceData({ force: true });
        renderAdmin(readAdminSession());
      } catch (err) {
        appendAdminActivity({
          actor: currentAdmin.username,
          role: currentAdmin.role,
          action: "Request Update Failed",
          details: `Unable to reject request. ${err.message || ""}`.trim()
        });
      }
      return;
    }

    if (targetUsername && target.dataset.action === "change-role") {
      if (!hasAdminPermission(currentAdmin, "manage_roles")) return;
      const roleSelect = document.querySelector(`[data-role-select-for="${targetUsername}"]`);
      if (!(roleSelect instanceof HTMLSelectElement)) return;
      const nextRole = roleSelect.value;
      const users = readAdminUsers();
      const userIndex = users.findIndex((item) => item.username === targetUsername);
      if (userIndex === -1 || !roleConfig[nextRole]) return;
      const oldRole = users[userIndex].role;
      users[userIndex] = { ...users[userIndex], role: nextRole };
      writeAdminUsers(users);
      appendAdminActivity({
        actor: currentAdmin.username,
        role: currentAdmin.role,
        action: "Role Updated",
        details: `${targetUsername} role changed from ${formatRoleLabel(oldRole)} to ${formatRoleLabel(nextRole)}.`
      });

      const refreshedSession = readAdminSession();
      if (refreshedSession?.username === targetUsername) {
        const isPersistent = Boolean(localStorage.getItem(storageKeys.adminSession));
        setAdminSession({ ...refreshedSession, role: nextRole }, isPersistent);
      }
      renderAdmin(readAdminSession());
    }
  });
}

function renderAdmin(session = readAdminSession()) {
  const providers = getCachedProviders();
  const requests = getCachedRequests();

  const stats = document.getElementById("adminStats");
  const providerContainer = document.getElementById("adminProviders");
  const requestContainer = document.getElementById("adminRequests");
  const canManageProviders = hasAdminPermission(session, "manage_providers");
  const canManageRequests = hasAdminPermission(session, "manage_requests");

  const activeProviders = providers.filter((item) => item.active).length;
  const inactiveProviders = providers.length - activeProviders;
  const pendingRequests = requests.filter((item) => item.status === "Pending").length;
  const completedRequests = requests.filter((item) => item.status === "Completed").length;
  const now = new Date();
  const currentMonthIncome = requests.filter((item) => {
    if (item.status !== "Completed") return false;
    const ts = parseTimestamp(item.createdAt) || parseTimestamp(item.date);
    if (!ts) return false;
    const d = new Date(ts);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length * 799;
  const totalUsers = new Set(
    requests
      .map((item) => item.phone || item.name)
      .filter(Boolean)
      .map((value) => value.toString().trim())
  ).size;
  const totalServices = new Set(providers.map((item) => item.category).filter(Boolean)).size;
  const estimatedRevenue = completedRequests * 799;

  if (stats) {
    stats.innerHTML = `
      <article class="stat-card"><h3>${totalUsers}</h3><p>Total Users</p></article>
      <article class="stat-card"><h3>${requests.length}</h3><p>Total Orders</p></article>
      <article class="stat-card"><h3>${totalServices}</h3><p>Total Services</p></article>
      <article class="stat-card"><h3>${activeProviders}</h3><p>Active Providers</p></article>
      <article class="stat-card"><h3>${pendingRequests}</h3><p>Pending Requests</p></article>
      <article class="stat-card"><h3>${formatCurrencyINR(currentMonthIncome)}</h3><p>This Month Income</p></article>
      <article class="stat-card"><h3>${formatCurrencyINR(estimatedRevenue)}</h3><p>Estimated Revenue</p></article>
      <article class="stat-card"><h3>${formatRoleLabel(session?.role)}</h3><p>Current Role</p></article>
    `;
  }

  if (providerContainer) {
    providerContainer.innerHTML = "";
    if (!providers.length) {
      providerContainer.appendChild(createItem("<p>No providers registered.</p>"));
    } else {
      providers.forEach((provider) => {
        const verificationStatus = getProviderVerificationStatus(provider);
        const documentStatus = getProviderDocumentStatus(provider);
        providerContainer.appendChild(
          createItem(`
            <span class="badge ${getAdminStatusBadgeClass(provider.active ? "Active" : "Inactive")}">${provider.active ? "Active" : "Inactive"}</span>
            <span class="badge ${getAdminStatusBadgeClass(verificationStatus)}">${verificationStatus}</span>
            <span class="badge ${getAdminStatusBadgeClass(documentStatus)}">Docs: ${documentStatus}</span>
            <h4>${provider.name}</h4>
            <p><strong>Category:</strong> ${provider.category}</p>
            <p><strong>Email:</strong> ${provider.email}</p>
            <p><strong>Phone:</strong> ${provider.phone}</p>
            <div class="inline-actions">
              <button data-provider-id="${provider.id}" data-action="accept-provider" ${canManageProviders ? "" : "disabled"}>
                ${canManageProviders ? "Accept" : "No Access"}
              </button>
              <button class="danger-btn" data-provider-id="${provider.id}" data-action="reject-provider" ${canManageProviders ? "" : "disabled"}>
                ${canManageProviders ? "Reject" : "No Access"}
              </button>
              <button class="secondary-btn" data-provider-id="${provider.id}" data-action="check-provider-docs" ${canManageProviders ? "" : "disabled"}>
                ${canManageProviders ? "Document Check" : "No Access"}
              </button>
              <button data-provider-id="${provider.id}" data-action="toggle-provider" ${canManageProviders ? "" : "disabled"}>
                ${canManageProviders ? (provider.active ? "Deactivate" : "Activate") : "No Access"}
              </button>
            </div>
          `)
        );
      });
    }
  }

  if (requestContainer) {
    requestContainer.innerHTML = "";
    if (!requests.length) {
      requestContainer.appendChild(createItem("<p>No customer requests yet.</p>"));
    } else {
      requests.forEach((request) => {
        requestContainer.appendChild(
          createItem(`
            <span class="badge ${getAdminStatusBadgeClass(request.status)}">${request.status}</span>
            <h4>${request.category}</h4>
            <p><strong>Customer:</strong> ${request.name} (${request.phone})</p>
            <p><strong>Date:</strong> ${formatDate(request.date)}</p>
            <p><strong>Address:</strong> ${request.address}</p>
            <p>${request.details}</p>
            <div class="inline-actions">
              <button data-request-id="${request.id}" data-action="accept-request" ${canManageRequests ? "" : "disabled"}>
                ${canManageRequests ? "Accept" : "No Access"}
              </button>
              <button class="danger-btn" data-request-id="${request.id}" data-action="reject-request" ${canManageRequests ? "" : "disabled"}>
                ${canManageRequests ? "Reject" : "No Access"}
              </button>
              <button class="secondary-btn" data-request-id="${request.id}" data-action="advance-request" ${canManageRequests ? "" : "disabled"}>
                ${canManageRequests ? "Mark Next Stage" : "No Access"}
              </button>
            </div>
          `)
        );
      });
    }
  }

  renderAdminInsights({
    providers,
    requests,
    metrics: {
      totalUsers,
      activeProviders,
      inactiveProviders,
      pendingRequests,
      completedRequests,
      estimatedRevenue,
      currentMonthIncome
    }
  });
  renderProviderPerformance({ providers, requests, totalUsers });
  renderAdminPerformanceChart(requests);
  renderAdminOverview({ providers, requests, totalUsers, completedRequests, estimatedRevenue });
  renderAdminAccessSummary(session);
  renderAdminRoleMatrix(session);
  renderAdminAuditLog();
}

function buildLocalOverviewContext(requestsInput = null) {
  const requests = Array.isArray(requestsInput) ? requestsInput : getCachedRequests();
  const completedRequests = requests.filter((item) => item.status === "Completed").length;
  const totalUsers = new Set(
    requests
      .map((item) => item.phone || item.name)
      .filter(Boolean)
      .map((value) => value.toString().trim())
  ).size;
  return {
    requests,
    totalUsers,
    completedRequests,
    estimatedRevenue: completedRequests * 799
  };
}

function applyOverviewMetrics(data) {
  const salesEl = document.getElementById("adminOverviewSales");
  const earningsEl = document.getElementById("adminOverviewEarnings");
  const visitorsEl = document.getElementById("adminOverviewVisitors");
  const ordersEl = document.getElementById("adminOverviewOrders");
  const salesTrendEl = document.getElementById("adminOverviewSalesTrend");
  const earningsTrendEl = document.getElementById("adminOverviewEarningsTrend");
  const visitorsTrendEl = document.getElementById("adminOverviewVisitorsTrend");
  const ordersTrendEl = document.getElementById("adminOverviewOrdersTrend");

  if (salesEl) salesEl.textContent = toNumber(data.sales).toLocaleString("en-IN");
  if (earningsEl) earningsEl.textContent = formatCurrencyINR(toNumber(data.earnings));
  if (visitorsEl) visitorsEl.textContent = toNumber(data.visitors).toLocaleString("en-IN");
  if (ordersEl) ordersEl.textContent = toNumber(data.orders).toLocaleString("en-IN");

  setTrendText(salesTrendEl, toNumber(data.salesTrend));
  setTrendText(earningsTrendEl, toNumber(data.earningsTrend));
  setTrendText(visitorsTrendEl, toNumber(data.visitorsTrend));
  setTrendText(ordersTrendEl, toNumber(data.ordersTrend));
}

function setOverviewSourceLabel(text) {
  const meta = document.getElementById("adminOverviewSourceMeta");
  if (!meta) return;
  meta.textContent = `Source: ${text}`;
}

function getOverviewFilterState() {
  const monthFilter = document.getElementById("adminTrendMonthFilter");
  const searchInput = document.getElementById("adminTrendSearch");
  const monthSpan = monthFilter?.value || "12";
  const query = searchInput?.value?.trim() || "";
  return { monthSpan, query };
}

async function refreshAdminOverviewFromApi(localContext, options = {}) {
  const { monthSpan, query } = getOverviewFilterState();
  const cacheKey = `${monthSpan}::${query.toLowerCase()}`;
  const now = Date.now();
  const force = Boolean(options.force);
  if (!force && adminOverviewCache.key === cacheKey && now - adminOverviewCache.ts < adminApiConfig.cacheTtlMs) {
    applyOverviewMetrics(adminOverviewCache.data);
    renderOverviewTrendChart(localContext.requests, adminOverviewCache.data.trendPoints);
    renderOverviewBrowserUsage(localContext.totalUsers, adminOverviewCache.data.browserSegments);
    setOverviewSourceLabel(adminOverviewCache.data.sourceLabel || "Backend API (cached)");
    return;
  }

  const requestId = ++adminOverviewRequestId;
  try {
    const [overviewResult, trendResult, browsersResult] = await Promise.allSettled([
      fetchApiJson(adminApiConfig.endpoints.overview, { range: monthSpan, q: query }),
      fetchApiJson(adminApiConfig.endpoints.trend, { range: monthSpan, q: query }),
      fetchApiJson(adminApiConfig.endpoints.browsers, { range: monthSpan })
    ]);
    if (requestId !== adminOverviewRequestId) return;

    const overviewRaw = overviewResult.status === "fulfilled" ? overviewResult.value : null;
    const trendRaw = trendResult.status === "fulfilled" ? trendResult.value : null;
    const browsersRaw = browsersResult.status === "fulfilled" ? browsersResult.value : null;
    if (!overviewRaw && !trendRaw && !browsersRaw) return;

    const normalizedOverview = normalizeOverviewPayload(overviewRaw);
    const normalizedTrend = normalizeTrendPoints((trendRaw?.data || trendRaw)?.trendPoints || (trendRaw?.data || trendRaw)?.trend);
    const normalizedBrowsers = normalizeBrowserSegments((browsersRaw?.data || browsersRaw)?.browserUsage || (browsersRaw?.data || browsersRaw)?.browsers);
    const merged = {
      ...normalizedOverview,
      trendPoints: normalizedTrend.length ? normalizedTrend : normalizedOverview.trendPoints,
      browserSegments: normalizedBrowsers.length ? normalizedBrowsers : normalizedOverview.browserSegments
    };

    if (!overviewRaw) {
      merged.sales = localContext.completedRequests;
      merged.earnings = localContext.estimatedRevenue;
      merged.visitors = localContext.totalUsers * 3 + 1200;
      merged.orders = localContext.requests.length;
      merged.salesTrend = 4.3;
      merged.earningsTrend = 6.8;
      merged.visitorsTrend = 5.2;
      merged.ordersTrend = -2.1;
      merged.sourceLabel = "Backend trend + Local KPIs";
    }

    adminOverviewCache.key = cacheKey;
    adminOverviewCache.ts = now;
    adminOverviewCache.data = merged;

    applyOverviewMetrics(merged);
    renderOverviewTrendChart(localContext.requests, merged.trendPoints);
    renderOverviewBrowserUsage(localContext.totalUsers, merged.browserSegments);
    setOverviewSourceLabel(merged.sourceLabel || "Backend API");
  } catch {
    // Keep local metrics when API is unavailable.
    setOverviewSourceLabel("Local cache data");
  }
}

function renderAdminOverview({ providers, requests, totalUsers, completedRequests, estimatedRevenue }) {
  const localMetrics = {
    sales: completedRequests,
    earnings: estimatedRevenue,
    visitors: totalUsers * 3 + 1200,
    orders: requests.length,
    salesTrend: 4.3,
    earningsTrend: 6.8,
    visitorsTrend: 5.2,
    ordersTrend: -2.1
  };

  applyOverviewMetrics(localMetrics);
  setOverviewSourceLabel("Local cache data");

  renderOverviewTrendChart(requests);
  renderOverviewCalendar();
  renderAdminDemoStores(providers);
  renderRealtimeProviderMap(providers);
  renderOverviewBrowserUsage(totalUsers);
  refreshAdminOverviewFromApi({ requests, totalUsers, completedRequests, estimatedRevenue });
}

function setTrendText(target, value) {
  if (!target) return;
  const signed = `${value >= 0 ? "+" : ""}${value.toFixed(1)}% Since last week`;
  target.textContent = signed;
  target.classList.remove("positive", "negative");
  target.classList.add(value >= 0 ? "positive" : "negative");
}

function renderOverviewTrendChart(requests, customTrendPoints = null) {
  const canvas = document.getElementById("adminOverviewTrendChart");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const width = Math.max(canvas.clientWidth, 320);
  const height = 260;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  let labels = [];
  let monthlyOrders = [];
  if (Array.isArray(customTrendPoints) && customTrendPoints.length) {
    labels = customTrendPoints.map((point) => String(point.label || ""));
    monthlyOrders = customTrendPoints.map((point) => toNumber(point.value, 0));
  } else {
    const monthFilter = document.getElementById("adminTrendMonthFilter");
    const searchInput = document.getElementById("adminTrendSearch");
    const filterValue = monthFilter?.value || "12";
    const query = searchInput?.value?.trim().toLowerCase() || "";
    const span = filterValue === "all" ? 12 : Math.max(6, Number.parseInt(filterValue, 10) || 12);
    const now = new Date();
    const months = Array.from({ length: span }, (_, index) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (span - 1 - index), 1);
      return d;
    });

    labels = months.map((month) => month.toLocaleDateString("en-US", { month: "short" }));
    monthlyOrders = months.map((monthStart) => {
      const start = monthStart.getTime();
      const end = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1).getTime();
      return requests.filter((request) => {
        const ts = parseTimestamp(request.createdAt) || parseTimestamp(request.date);
        const category = (request.category || "").toLowerCase();
        const searchable = query ? category.includes(query) || (request.name || "").toLowerCase().includes(query) : true;
        return ts >= start && ts < end && searchable;
      }).length;
    });
  }

  if (!monthlyOrders.length) {
    labels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
    monthlyOrders = [0, 0, 0, 0, 0, 0];
  }

  const maxValue = Math.max(...monthlyOrders, 1);
  const padding = { top: 16, right: 20, bottom: 34, left: 32 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  ctx.strokeStyle = "#e2edf9";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const y = padding.top + (chartHeight / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();
  }

  const points = monthlyOrders.map((value, index) => {
    const x = padding.left + (chartWidth / (monthlyOrders.length - 1 || 1)) * index;
    const y = padding.top + chartHeight - (value / maxValue) * chartHeight;
    return { x, y, value, label: labels[index] || `M${index + 1}` };
  });

  const area = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartHeight);
  area.addColorStop(0, "rgba(43, 128, 240, 0.25)");
  area.addColorStop(1, "rgba(43, 128, 240, 0)");

  ctx.beginPath();
  points.forEach((point, idx) => {
    if (idx === 0) ctx.moveTo(point.x, point.y);
    else {
      const prev = points[idx - 1];
      const cpX = (prev.x + point.x) / 2;
      ctx.quadraticCurveTo(cpX, prev.y, point.x, point.y);
    }
  });
  ctx.lineTo(points[points.length - 1]?.x || padding.left, padding.top + chartHeight);
  ctx.lineTo(points[0]?.x || padding.left, padding.top + chartHeight);
  ctx.closePath();
  ctx.fillStyle = area;
  ctx.fill();

  ctx.beginPath();
  points.forEach((point, idx) => {
    if (idx === 0) ctx.moveTo(point.x, point.y);
    else {
      const prev = points[idx - 1];
      const cpX = (prev.x + point.x) / 2;
      ctx.quadraticCurveTo(cpX, prev.y, point.x, point.y);
    }
  });
  ctx.strokeStyle = "#2d84ec";
  ctx.lineWidth = 3;
  ctx.stroke();

  points.forEach((point) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "#2d84ec";
    ctx.fill();
  });

  ctx.fillStyle = "#6b88a8";
  ctx.font = "12px Segoe UI";
  points.forEach((point) => {
    ctx.fillText(point.label, point.x - 10, height - 12);
  });
}

function renderOverviewCalendar() {
  const label = document.getElementById("adminCalendarLabel");
  const grid = document.getElementById("adminCalendarGrid");
  if (!label || !grid) return;

  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const firstDay = new Date(year, month, 1);
  const startDay = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  label.textContent = today.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  grid.innerHTML = "";

  dayNames.forEach((name) => {
    const item = document.createElement("span");
    item.className = "day-name";
    item.textContent = name;
    grid.appendChild(item);
  });

  for (let i = 0; i < startDay; i += 1) {
    const empty = document.createElement("span");
    empty.textContent = "";
    grid.appendChild(empty);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const item = document.createElement("span");
    item.textContent = String(day);
    if (day === today.getDate()) {
      item.classList.add("active-day");
    }
    grid.appendChild(item);
  }
}

function renderRealtimeProviderMap(providers) {
  const frame = document.getElementById("adminRealtimeMapFrame");
  const list = document.getElementById("adminRealtimeStoreList");
  const meta = document.getElementById("adminRealtimeMapMeta");
  if (!frame || !list || !meta) return;
  const locations = getRealtimeLocations(providers);

  const mapQuery = locations
    .slice(0, 6)
    .map((item) => `${item.category} ${item.area}`)
    .join(" | ");
  frame.src = `https://www.google.com/maps?q=${encodeURIComponent(mapQuery || "service stores near me")}&output=embed`;
  meta.textContent = `${locations.length} active location(s) displayed on live map`;

  list.innerHTML = "";
  locations.slice(0, 6).forEach((item) => {
    const row = document.createElement("article");
    row.className = "admin-realtime-store-item";
    row.innerHTML = `
      <h4>${item.name}</h4>
      <p>${item.category} • ${item.area}</p>
    `;
    list.appendChild(row);
  });
}

function getRealtimeLocations(providers) {
  const fallbackLocations = [
    { name: "Mira Road Medico", category: "Medical Store", area: "Mira Road East 401101", source: "demo" },
    { name: "Fresh Basket Mart", category: "Grocery", area: "Naya Nagar 401101", source: "demo" },
    { name: "QuickFix Hardware", category: "Hardware", area: "Shanti Park 401101", source: "demo" },
    { name: "Power Help Point", category: "Electrician", area: "Mira Bhayandar 401101", source: "demo" }
  ];

  const activeProviders = providers
    .filter((provider) => provider.active)
    .map((provider) => ({
      name: provider.name || "Provider",
      category: provider.category || "Service",
      area: provider.area || "Location not set",
      source: "live"
    }));
  return activeProviders.length ? activeProviders : fallbackLocations;
}

function renderAdminDemoStores(providers) {
  const container = document.getElementById("adminDemoStores");
  if (!container) return;

  const locations = getRealtimeLocations(providers);
  container.innerHTML = "";

  locations.slice(0, 6).forEach((store) => {
    const card = document.createElement("article");
    card.className = "admin-demo-store-card";
    const badge = document.createElement("span");
    badge.className = `badge ${getAdminStatusBadgeClass(store.source === "live" ? "Approved" : "Pending Check")}`;
    badge.textContent = store.source === "live" ? "Live Store" : "Demo Store";

    const title = document.createElement("h4");
    title.textContent = store.name;

    const category = document.createElement("p");
    const categoryStrong = document.createElement("strong");
    categoryStrong.textContent = store.category;
    category.appendChild(categoryStrong);

    const area = document.createElement("p");
    area.textContent = store.area;

    const actions = document.createElement("div");
    actions.className = "inline-actions";

    const mapBtn = document.createElement("button");
    mapBtn.type = "button";
    mapBtn.className = "secondary-btn";
    mapBtn.dataset.action = "focus-demo-store";
    mapBtn.dataset.mapQuery = `${store.category} ${store.area}`;
    mapBtn.textContent = "Show on Map";

    actions.appendChild(mapBtn);
    card.appendChild(badge);
    card.appendChild(title);
    card.appendChild(category);
    card.appendChild(area);
    card.appendChild(actions);
    container.appendChild(card);
  });
}

function renderOverviewBrowserUsage(totalUsers, customSegments = null) {
  const legend = document.getElementById("adminBrowserLegend");
  const donut = document.getElementById("adminBrowserDonut");
  if (!legend || !donut) return;

  const base = Math.max(totalUsers * 4, 2000);
  const fallbackSegments = [
    { name: "Chrome", color: "#2f86ff", value: Math.round(base * 0.34) },
    { name: "Firefox", color: "#f5b739", value: Math.round(base * 0.26) },
    { name: "Edge", color: "#e14b63", value: Math.round(base * 0.19) },
    { name: "Other", color: "#6f7d92", value: Math.round(base * 0.21) }
  ];
  const segments =
    Array.isArray(customSegments) && customSegments.length
      ? customSegments.map((item, index) => ({
          name: item.name || `Segment ${index + 1}`,
          value: toNumber(item.value, 0),
          color: item.color || fallbackSegments[index % fallbackSegments.length].color
        }))
      : fallbackSegments;

  const total = segments.reduce((sum, item) => sum + item.value, 0) || 1;
  let cumulative = 0;
  const stops = segments.map((item) => {
    const start = (cumulative / total) * 360;
    cumulative += item.value;
    const end = (cumulative / total) * 360;
    return `${item.color} ${start.toFixed(1)}deg ${end.toFixed(1)}deg`;
  });
  donut.style.background = `conic-gradient(${stops.join(",")})`;

  legend.innerHTML = "";
  segments.forEach((item) => {
    const row = document.createElement("p");
    row.innerHTML = `<span><i style="background:${item.color}"></i>${item.name}</span><strong>${item.value.toLocaleString("en-IN")}</strong>`;
    legend.appendChild(row);
  });
}

function renderAdminAccessSummary(session) {
  const currentUser = document.getElementById("adminCurrentUser");
  const loginTime = document.getElementById("adminLoginTime");
  const roleBadge = document.getElementById("adminRoleBadge");
  const chipsWrap = document.getElementById("adminPermissionChips");
  if (!currentUser || !loginTime || !roleBadge || !chipsWrap) return;

  const roleInfo = getRoleInfo(session?.role);
  currentUser.textContent = session?.username || "Unknown";
  loginTime.textContent = session?.loginAt ? new Date(session.loginAt).toLocaleString() : "N/A";
  roleBadge.textContent = roleInfo.label;
  chipsWrap.innerHTML = "";
  roleInfo.permissions.forEach((permission) => {
    const chip = document.createElement("span");
    chip.textContent = permission.replace(/_/g, " ");
    chipsWrap.appendChild(chip);
  });
}

function renderAdminRoleMatrix(session) {
  const container = document.getElementById("adminRoleMatrix");
  if (!container) return;

  const users = readAdminUsers();
  const canManageRoles = hasAdminPermission(session, "manage_roles");
  container.innerHTML = "";

  users.forEach((user) => {
    const item = document.createElement("article");
    item.className = "admin-role-item";
    const options = Object.keys(roleConfig)
      .map((roleKey) => {
        const selected = roleKey === user.role ? "selected" : "";
        return `<option value="${roleKey}" ${selected}>${formatRoleLabel(roleKey)}</option>`;
      })
      .join("");

    item.innerHTML = `
      <h4>${user.username}</h4>
      <p><strong>Email:</strong> ${user.email || "N/A"}</p>
      <p><strong>Current Role:</strong> ${formatRoleLabel(user.role)}</p>
      <div class="admin-role-actions">
        <select data-role-select-for="${user.username}" ${canManageRoles ? "" : "disabled"}>
          ${options}
        </select>
        <button type="button" data-action="change-role" data-target-user="${user.username}" ${canManageRoles ? "" : "disabled"}>
          Update Role
        </button>
      </div>
    `;
    container.appendChild(item);
  });
}

function renderAdminAuditLog() {
  const container = document.getElementById("adminAuditLog");
  const clearBtn = document.getElementById("adminClearAuditLogBtn");
  const session = readAdminSession();
  if (!container) return;

  if (clearBtn) {
    clearBtn.dataset.action = "clear-audit-log";
    clearBtn.disabled = !hasAdminPermission(session, "clear_logs");
  }

  const logs = readData(storageKeys.adminActivity);
  container.innerHTML = "";
  if (!logs.length) {
    container.appendChild(createItem("<p>No activity logged yet.</p>"));
    return;
  }

  logs.slice(0, 30).forEach((log) => {
    container.appendChild(
      createItem(`
        <div class="audit-meta">
          <span class="audit-role">${formatRoleLabel(log.role)}</span>
          <strong>${log.actor}</strong>
          <time>${log.timestamp ? new Date(log.timestamp).toLocaleString() : "Unknown time"}</time>
        </div>
        <h4>${log.action || "Activity"}</h4>
        <p>${log.details || "No details available."}</p>
      `)
    );
  });
}

function parseTimestamp(value) {
  const parsed = Date.parse(value || "");
  return Number.isNaN(parsed) ? 0 : parsed;
}

function formatCurrencyINR(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(value);
}

function renderAdminInsights({ providers, requests, metrics }) {
  const revenueTrafficEl = document.getElementById("adminRevenueTraffic");
  const recentActivityEl = document.getElementById("adminRecentActivity");
  const notificationsEl = document.getElementById("adminNotifications");
  if (!revenueTrafficEl || !recentActivityEl || !notificationsEl) return;

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const requestsWithTime = requests.map((item) => ({
    ...item,
    ts: parseTimestamp(item.createdAt) || parseTimestamp(item.date)
  }));

  const current30 = requestsWithTime.filter((item) => item.ts >= now - 30 * dayMs).length;
  const previous30 = requestsWithTime.filter(
    (item) => item.ts < now - 30 * dayMs && item.ts >= now - 60 * dayMs
  ).length;
  const trafficGrowth =
    previous30 === 0 ? (current30 > 0 ? 100 : 0) : ((current30 - previous30) / previous30) * 100;
  const conversionRate = metrics.totalUsers
    ? ((requests.length / metrics.totalUsers) * 100).toFixed(1)
    : "0.0";
  const avgOrderValue = metrics.completedRequests
    ? Math.round(metrics.estimatedRevenue / metrics.completedRequests)
    : 0;

  revenueTrafficEl.innerHTML = `
    <article class="admin-mini-card">
      <h3>${formatCurrencyINR(metrics.estimatedRevenue)}</h3>
      <p>Estimated Revenue</p>
    </article>
    <article class="admin-mini-card">
      <h3>${formatCurrencyINR(metrics.currentMonthIncome)}</h3>
      <p>Current Month Income</p>
    </article>
    <article class="admin-mini-card">
      <h3>${current30}</h3>
      <p>Traffic (30 Days)</p>
    </article>
    <article class="admin-mini-card">
      <h3>${trafficGrowth >= 0 ? "+" : ""}${trafficGrowth.toFixed(1)}%</h3>
      <p>Traffic Growth</p>
    </article>
    <article class="admin-mini-card">
      <h3>${conversionRate}%</h3>
      <p>Order Conversion</p>
    </article>
    <article class="admin-mini-card">
      <h3>${formatCurrencyINR(avgOrderValue)}</h3>
      <p>Avg. Order Value</p>
    </article>
    <article class="admin-mini-card">
      <h3>${providers.length}</h3>
      <p>Total Providers</p>
    </article>
    <article class="admin-mini-card">
      <h3>${metrics.totalUsers}</h3>
      <p>Total Clients/Customers</p>
    </article>
  `;

  const activityFeed = [];
  providers.forEach((provider) => {
    activityFeed.push({
      ts: parseTimestamp(provider.createdAt),
      message: `New provider registered: ${provider.name} (${provider.category})`
    });
  });
  requests.forEach((request) => {
    activityFeed.push({
      ts: parseTimestamp(request.createdAt) || parseTimestamp(request.date),
      message: `Order received: ${request.category} by ${request.name}`
    });
  });

  activityFeed.sort((a, b) => b.ts - a.ts);
  recentActivityEl.innerHTML = "";
  if (!activityFeed.length) {
    recentActivityEl.innerHTML = `
      <article class="activity-item">
        <p>No recent activity yet.</p>
      </article>
    `;
  } else {
    activityFeed.slice(0, 6).forEach((item) => {
      const card = document.createElement("article");
      card.className = "activity-item";
      card.innerHTML = `
        <p>${item.message}</p>
        <time>${item.ts ? new Date(item.ts).toLocaleString() : "Time unavailable"}</time>
      `;
      recentActivityEl.appendChild(card);
    });
  }

  const notifications = [];
  if (metrics.pendingRequests > 0) {
    notifications.push(`${metrics.pendingRequests} order(s) are still pending action.`);
  }
  if (metrics.inactiveProviders > 0) {
    notifications.push(`${metrics.inactiveProviders} provider(s) are inactive and need review.`);
  }
  if (metrics.activeProviders === 0) {
    notifications.push("No active provider available right now.");
  }
  if (metrics.completedRequests === 0 && requests.length > 0) {
    notifications.push("No completed orders yet. Follow up on in-progress requests.");
  }
  if (requests.length === 0) {
    notifications.push("No customer orders yet. Promote services to increase traffic.");
  }

  notificationsEl.innerHTML = "";
  if (!notifications.length) {
    notifications.push("All systems normal. No critical alerts right now.");
  }
  notifications.forEach((message) => {
    const card = document.createElement("article");
    card.className = "notification-item";
    card.innerHTML = `<p>${message}</p>`;
    notificationsEl.appendChild(card);
  });
}

function renderProviderPerformance({ providers, requests, totalUsers }) {
  const container = document.getElementById("adminProviderPerformance");
  if (!container) return;

  container.innerHTML = "";
  if (!providers.length) {
    container.innerHTML = `
      <article class="admin-provider-card">
        <h3>No provider data</h3>
        <p>Add provider records to view monthly performance.</p>
      </article>
    `;
    return;
  }

  const activeProviders = providers.filter((provider) => provider.active);
  const providerPool = activeProviders.length ? activeProviders : providers;
  const completedOrders = requests.filter((item) => item.status === "Completed").length;
  const totalOrders = requests.length;
  const totalRevenue = completedOrders * 799;
  const totalExperienceScore = providerPool.reduce((sum, provider) => {
    const exp = Number.parseFloat(provider.experience || "0");
    return sum + (Number.isFinite(exp) ? exp : 0) + (provider.active ? 2 : 1);
  }, 0) || providerPool.length;

  providerPool.slice(0, 8).forEach((provider) => {
    const exp = Number.parseFloat(provider.experience || "0");
    const weight = ((Number.isFinite(exp) ? exp : 0) + (provider.active ? 2 : 1)) / totalExperienceScore;
    const handledOrders = Math.max(0, Math.round(totalOrders * weight));
    const monthlyIncome = Math.max(0, Math.round(totalRevenue * weight));
    const customerCount = Math.max(0, Math.round(totalUsers * weight));

    const card = document.createElement("article");
    card.className = "admin-provider-card";
    card.innerHTML = `
      <h3>${provider.name}</h3>
      <p><strong>Service:</strong> ${provider.category || "General Service"}</p>
      <p><strong>Clients Served:</strong> ${customerCount}</p>
      <p><strong>Orders Handled:</strong> ${handledOrders}</p>
      <p><strong>Monthly Income:</strong> ${formatCurrencyINR(monthlyIncome)}</p>
    `;
    container.appendChild(card);
  });
}

function renderAdminPerformanceChart(requests) {
  const canvas = document.getElementById("adminPerformanceChart");
  const legend = document.getElementById("adminChartLegend");
  const meta = document.getElementById("adminPerformanceMeta");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const width = Math.max(canvas.clientWidth, 320);
  const height = 340;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const now = new Date();
  const months = Array.from({ length: 6 }, (_, index) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
    return d;
  });

  const monthStats = months.map((monthStart) => {
    const start = monthStart.getTime();
    const end = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1).getTime();
    const monthRequests = requests.filter((request) => {
      const ts = parseTimestamp(request.createdAt) || parseTimestamp(request.date);
      return ts >= start && ts < end;
    });
    const completed = monthRequests.filter((item) => item.status === "Completed").length;
    return {
      orders: monthRequests.length,
      revenue: completed * 799
    };
  });

  const orderCounts = monthStats.map((item) => item.orders);
  const revenueValues = monthStats.map((item) => item.revenue);

  const maxOrders = Math.max(...orderCounts, 1);
  const maxRevenue = Math.max(...revenueValues, 1000);
  const padding = { top: 28, right: 70, bottom: 54, left: 72 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const chartBg = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartHeight);
  chartBg.addColorStop(0, "rgba(255, 255, 255, 0.9)");
  chartBg.addColorStop(1, "rgba(235, 244, 255, 0.75)");
  ctx.fillStyle = chartBg;
  ctx.fillRect(padding.left, padding.top, chartWidth, chartHeight);

  ctx.strokeStyle = "#d8e7fa";
  ctx.lineWidth = 1.05;
  ctx.setLineDash([4, 5]);
  for (let i = 0; i <= 4; i += 1) {
    const y = padding.top + (chartHeight / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const barWidth = Math.min(36, chartWidth / (months.length * 1.8));
  monthStats.forEach((item, index) => {
    const x = padding.left + (chartWidth / months.length) * index + (chartWidth / months.length - barWidth) / 2;
    const barHeight = (item.revenue / maxRevenue) * chartHeight;
    const y = padding.top + chartHeight - barHeight;

    const barGradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
    barGradient.addColorStop(0, "rgba(58, 149, 247, 0.95)");
    barGradient.addColorStop(1, "rgba(58, 149, 247, 0.28)");
    ctx.fillStyle = barGradient;
    const radius = Math.min(8, barWidth / 2, barHeight / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + barWidth - radius, y);
    ctx.quadraticCurveTo(x + barWidth, y, x + barWidth, y + radius);
    ctx.lineTo(x + barWidth, y + barHeight);
    ctx.lineTo(x, y + barHeight);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    ctx.fill();
  });

  const points = monthStats.map((item, index) => {
    const slotCenter = padding.left + (chartWidth / months.length) * index + chartWidth / months.length / 2;
    const y = padding.top + chartHeight - (item.orders / maxOrders) * chartHeight;
    return { x: slotCenter, y };
  });

  const trendArea = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartHeight);
  trendArea.addColorStop(0, "rgba(15, 87, 167, 0.24)");
  trendArea.addColorStop(1, "rgba(15, 87, 167, 0)");

  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) {
      ctx.moveTo(point.x, point.y);
    } else {
      const prev = points[index - 1];
      const cpX = (prev.x + point.x) / 2;
      ctx.quadraticCurveTo(cpX, prev.y, point.x, point.y);
    }
  });
  const lastPoint = points[points.length - 1];
  const firstPoint = points[0];
  if (lastPoint && firstPoint) {
    ctx.lineTo(lastPoint.x, padding.top + chartHeight);
    ctx.lineTo(firstPoint.x, padding.top + chartHeight);
    ctx.closePath();
    ctx.fillStyle = trendArea;
    ctx.fill();
  }

  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) {
      ctx.moveTo(point.x, point.y);
    } else {
      const prev = points[index - 1];
      const cpX = (prev.x + point.x) / 2;
      ctx.quadraticCurveTo(cpX, prev.y, point.x, point.y);
    }
  });
  ctx.strokeStyle = "#0b4f95";
  ctx.lineWidth = 3.2;
  ctx.shadowColor = "rgba(11, 79, 149, 0.24)";
  ctx.shadowBlur = 8;
  ctx.stroke();
  ctx.shadowBlur = 0;

  points.forEach((point) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 4.4, 0, Math.PI * 2);
    ctx.fillStyle = "#0b4f95";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(point.x, point.y, 2.25, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  });

  ctx.fillStyle = "#3f648f";
  ctx.font = "600 11px Segoe UI";
  for (let i = 0; i <= 4; i += 1) {
    const revenueTick = Math.round((maxRevenue / 4) * (4 - i));
    const y = padding.top + (chartHeight / 4) * i + 3;
    ctx.fillText(formatCurrencyINR(revenueTick), 8, y);
  }

  ctx.fillStyle = "#3f638a";
  ctx.font = "700 12px Segoe UI";
  months.forEach((monthStart, index) => {
    const x = padding.left + (chartWidth / months.length) * index + chartWidth / months.length / 2 - 14;
    ctx.fillText(
      monthStart.toLocaleDateString(undefined, { month: "short" }),
      x,
      height - 18
    );
  });

  ctx.fillStyle = "#2f5683";
  ctx.font = "600 11px Segoe UI";
  for (let i = 0; i <= 4; i += 1) {
    const ordersTick = Math.round((maxOrders / 4) * (4 - i));
    const y = padding.top + (chartHeight / 4) * i + 3;
    const label = `${ordersTick} ord`;
    ctx.fillText(label, width - padding.right + 12, y);
  }

  ctx.strokeStyle = "#bdd6f5";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, padding.top + chartHeight);
  ctx.lineTo(padding.left + chartWidth, padding.top + chartHeight);
  ctx.stroke();

  if (legend) {
    legend.innerHTML = `
      <span><i style="background: rgba(58, 149, 247, 0.9)"></i>Revenue (INR)</span>
      <span><i style="background: #0b4f95"></i>Orders Count</span>
    `;
  }

  const peakOrders = Math.max(...orderCounts);
  const peakRevenue = Math.max(...revenueValues);
  const peakOrdersMonth = months[orderCounts.indexOf(peakOrders)];
  const peakRevenueMonth = months[revenueValues.indexOf(peakRevenue)];
  if (meta) {
    meta.textContent = `Peak orders: ${peakOrders} (${peakOrdersMonth.toLocaleDateString(undefined, { month: "long" })}) | Peak revenue: ${formatCurrencyINR(peakRevenue)} (${peakRevenueMonth.toLocaleDateString(undefined, { month: "long" })})`;
  }
}

function initHome() {
  // Home page only needs navigation cards.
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

function bindCustomerHeaderFooterActions() {
  const bookNowBtn = document.getElementById("headerBookNow");
  const myRequestsBtn = document.getElementById("headerMyRequests");
  const requestSection = document.getElementById("requestSection");
  const requestsList = document.getElementById("customerRequests");
  const backToTopBtn = document.getElementById("backToTop");
  const footerYear = document.getElementById("footerYear");
  const themeSwitch = document.getElementById("themeSwitch");
  const footerSubscribeForm = document.getElementById("footerSubscribeForm");
  const footerSubscribeMsg = document.getElementById("footerSubscribeMsg");
  const openAuthModalBtn = document.getElementById("openAuthModal");
  const authModal = document.getElementById("authModal");
  const closeAuthModalBtn = document.getElementById("closeAuthModal");
  const authMessage = document.getElementById("authMessage");
  const authTabs = document.querySelectorAll(".auth-tab");
  const authPanels = document.querySelectorAll(".auth-form");
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");

  if (footerYear) {
    footerYear.textContent = String(new Date().getFullYear());
  }

  if (themeSwitch) {
    const savedTheme = localStorage.getItem("serviceHubCustomerTheme");
    if (savedTheme === "dark") {
      document.body.classList.add("theme-dark");
      themeSwitch.checked = true;
    }

    themeSwitch.addEventListener("change", () => {
      const dark = themeSwitch.checked;
      document.body.classList.toggle("theme-dark", dark);
      localStorage.setItem("serviceHubCustomerTheme", dark ? "dark" : "light");
    });
  }

  bookNowBtn?.addEventListener("click", () => {
    requestSection?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector("#customerRequestForm input[name='name']")?.focus();
  });

  myRequestsBtn?.addEventListener("click", () => {
    requestsList?.scrollIntoView({ behavior: "smooth", block: "center" });
  });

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

  const setAuthTab = (tab) => {
    authTabs.forEach((btn) => btn.classList.toggle("active", btn.dataset.authTab === tab));
    authPanels.forEach((panel) => panel.classList.toggle("active", panel.dataset.authPanel === tab));
    if (authMessage) authMessage.textContent = "";
  };

  openAuthModalBtn?.addEventListener("click", () => {
    authModal?.classList.add("open");
    authModal?.setAttribute("aria-hidden", "false");
    setAuthTab("login");
  });

  const closeAuthModal = () => {
    authModal?.classList.remove("open");
    authModal?.setAttribute("aria-hidden", "true");
  };

  closeAuthModalBtn?.addEventListener("click", closeAuthModal);
  authModal?.addEventListener("click", (event) => {
    if (event.target === authModal) closeAuthModal();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && authModal?.classList.contains("open")) {
      closeAuthModal();
    }
  });

  authTabs.forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      const tab = tabBtn.dataset.authTab || "login";
      setAuthTab(tab);
    });
  });

  loginForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (authMessage) authMessage.textContent = "Login successful (demo).";
    loginForm.reset();
  });

  registerForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (authMessage) authMessage.textContent = "Registration successful (demo).";
    registerForm.reset();
  });
}

function bindIntroInteractions() {
  const cards = document.querySelectorAll(".intro-card");
  const titleEl = document.getElementById("introLiveTitle");
  const textEl = document.getElementById("introLiveText");

  if (!cards.length) return;

  const activateCard = (card) => {
    cards.forEach((item) => item.classList.remove("active"));
    card.classList.add("active");
    if (titleEl && textEl) {
      titleEl.textContent = card.dataset.title || "Service Highlight";
      textEl.textContent = card.dataset.text || "";
    }
  };

  cards.forEach((card) => {
    card.addEventListener("mouseenter", () => activateCard(card));
    card.addEventListener("click", () => activateCard(card));
    card.addEventListener("focus", () => activateCard(card));
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activateCard(card);
      }
    });
  });
}

function initIntroSlider() {
  const slider = document.getElementById("introSlider");
  if (!slider) return;

  const slides = Array.from(slider.querySelectorAll(".intro-slide"));
  if (!slides.length) return;

  const dotsWrap = slider.querySelector(".intro-dots");
  const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  let currentIndex = 0;
  let timerId = null;
  const intervalMs = 4200;
  const fallbackImages = [
    "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1527515637462-cff94eecc1ac?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1621905252507-b35492cc74b4?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1621905251918-48416bd8575a?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=1200&q=80"
  ];

  slides.forEach((slide, index) => {
    slide.loading = "lazy";
    slide.decoding = "async";
    slide.addEventListener("error", () => {
      slide.src = fallbackImages[index % fallbackImages.length];
    });
  });

  const setActive = (index) => {
    currentIndex = index;
    slides.forEach((slide, i) => slide.classList.toggle("active", i === index));
    dotsWrap?.querySelectorAll(".intro-dot").forEach((dot, i) => {
      dot.style.setProperty("--dot-duration", `${intervalMs}ms`);
      dot.classList.remove("active");
      // Force reflow so progress fill restarts each time slide changes.
      void dot.offsetWidth;
      dot.classList.toggle("active", i === index);
    });
  };

  const buildDots = () => {
    if (!dotsWrap) return;
    dotsWrap.innerHTML = "";
    slides.forEach((_, i) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "intro-dot";
      dot.setAttribute("aria-label", `Show slide ${i + 1}`);
      dot.addEventListener("click", () => {
        setActive(i);
        restart();
      });
      dotsWrap.appendChild(dot);
    });
  };

  const next = () => {
    const nextIndex = (currentIndex + 1) % slides.length;
    setActive(nextIndex);
  };

  const stop = () => {
    if (timerId) {
      window.clearInterval(timerId);
      timerId = null;
    }
  };

  const start = () => {
    if (prefersReducedMotion) return;
    stop();
    timerId = window.setInterval(next, intervalMs);
    setActive(currentIndex);
  };

  const restart = () => {
    if (prefersReducedMotion) return;
    stop();
    start();
  };

  buildDots();
  setActive(currentIndex);
  start();

  slider.addEventListener("mouseenter", stop);
  slider.addEventListener("mouseleave", start);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stop();
    } else {
      start();
    }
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

(function initializeApp() {
  const page = document.body.dataset.page;

  if (page === "customer") initCustomer();
  if (page === "provider") initProvider();
  if (page === "admin") initAdmin();
  if (page === "home") initHome();
  if (page !== "customer") bindGlobalFooterActions();

  setActiveNavLink();
  applyRevealAnimations();
})();








