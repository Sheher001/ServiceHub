"use strict";

const sidebarToggleBtn = document.getElementById("sidebarToggle");
const profileMenuBtn = document.getElementById("profileMenuBtn");
const profileDropdown = document.getElementById("profileDropdown");
const sidebarMenuItems = Array.from(document.querySelectorAll(".menu-item"));
const adminViews = Array.from(document.querySelectorAll(".admin-view"));
const adminThemeSwitch = document.getElementById("adminThemeSwitch");
const topbarTitle = document.querySelector(".topbar-left h2");

const logoutUrl = (typeof window !== "undefined" && window.SERVICE_HUB_ADMIN_LOGOUT_URL) || "../admin.html";
const themeStorageKey = "serviceHubAdminTheme";
const viewStorageKey = "serviceHubProAdminView";

const chartInstances = {};
const adminData = {
  providers: [],
  requests: []
};

function getApiBaseUrl() {
  const configured = (window.SERVICE_HUB_API_BASE || "").toString().trim();
  const cleaned = configured || "http://localhost:5000";
  return cleaned.replace(/\/+$/, "");
}

async function fetchServiceJson(path, { method = "GET", body = null, headers = {} } = {}) {
  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
  const response = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `HTTP ${response.status}`);
  }
  return response.json();
}

const viewFromMenu = {
  dashboard: "dashboard",
  users: "users",
  "service providers": "service-providers",
  services: "services",
  bookings: "bookings",
  payments: "payments",
  reviews: "reviews",
  settings: "settings"
};

const titleByView = {
  dashboard: "Service Hub Admin Panel",
  users: "User Management Console",
  "service-providers": "Service Provider Hub",
  services: "Services Control Center",
  bookings: "Bookings Operations Board",
  payments: "Payments and Settlements",
  reviews: "Reviews and Quality Desk",
  settings: "Platform Settings"
};

function normalizeProvider(provider = {}) {
  const verificationStatus = provider.verification_status || provider.verificationStatus || "Pending Review";
  const documentStatus = provider.document_status || provider.documentStatus || "Pending Check";
  const canServeCustomers = Boolean(provider.can_serve_customers ?? provider.canServeCustomers ?? provider.active ?? provider.is_active ?? false);
  return {
    id: provider.id,
    name: provider.name || provider.full_name || "Provider",
    email: provider.email || "",
    phone: provider.phone || "",
    category: provider.category || provider.category_name || provider.categoryName || "General",
    area: provider.area || provider.service_area || provider.serviceArea || "",
    experience: provider.experience || provider.experience_years || provider.experienceYears || "",
    documentStatus,
    verificationStatus,
    onboardingStage: provider.onboarding_stage || provider.onboardingStage || "Sent to Admin Verification",
    documentNames: provider.document_names || provider.documentNames || "",
    submittedToAdminAt: provider.submitted_to_admin_at || provider.submittedToAdminAt || provider.created_at || provider.createdAt || "",
    canServeCustomers,
    active: canServeCustomers
  };
}

function normalizeRequest(request = {}) {
  return {
    id: request.id,
    name: request.name || request.customer_name || request.customerName || "Customer",
    phone: request.phone || "",
    category: request.category || request.service_title || request.serviceTitle || "Service",
    address: request.address || "",
    date: request.date || request.service_date || request.preferred_date || "",
    createdAt: request.created_at || request.createdAt || "",
    details: request.details || "",
    status: request.status || "Pending"
  };
}

function parseTimestamp(value) {
  const parsed = Date.parse(value || "");
  return Number.isNaN(parsed) ? 0 : parsed;
}

function formatDate(value) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toISOString().slice(0, 10);
}

function getProviderTone(provider = {}) {
  const verification = (provider.verificationStatus || "").toLowerCase();
  const docs = (provider.documentStatus || "").toLowerCase();
  if (provider.active || verification.includes("approved")) return "success";
  if (verification.includes("reject")) return "danger";
  if (docs.includes("need") || docs.includes("reupload")) return "danger";
  if (docs.includes("verified")) return "progress";
  return "pending";
}

function getRequestTone(status = "") {
  const normalized = String(status || "").toLowerCase();
  if (normalized.includes("complete")) return "success";
  if (normalized.includes("progress")) return "progress";
  if (normalized.includes("reject")) return "danger";
  return "pending";
}

function isPendingProvider(provider = {}) {
  const verification = String(provider.verificationStatus || "").toLowerCase();
  return !provider.active && !verification.includes("approved") && !verification.includes("reject");
}

function getFilteredProviders() {
  const input = document.getElementById("providerSearchInput");
  const query = (input?.value || "").trim().toLowerCase();
  const providers = Array.isArray(adminData.providers) ? [...adminData.providers] : [];
  const sorted = providers.sort((a, b) => {
    const aWeight = isPendingProvider(a) ? 0 : a.active ? 2 : 1;
    const bWeight = isPendingProvider(b) ? 0 : b.active ? 2 : 1;
    if (aWeight !== bWeight) return aWeight - bWeight;
    return parseTimestamp(b.submittedToAdminAt) - parseTimestamp(a.submittedToAdminAt);
  });
  if (!query) return sorted;
  return sorted.filter((provider) => {
    const haystack = [
      provider.name,
      provider.category,
      provider.area,
      provider.email,
      provider.phone,
      provider.onboardingStage,
      provider.verificationStatus
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

async function refreshAdminData() {
  try {
    const [providersRaw, requestsRaw] = await Promise.all([
      fetchServiceJson("/api/service/providers"),
      fetchServiceJson("/api/service/requests")
    ]);
    adminData.providers = Array.isArray(providersRaw) ? providersRaw.map(normalizeProvider) : [];
    adminData.requests = Array.isArray(requestsRaw) ? requestsRaw.map(normalizeRequest) : [];
  } catch (err) {
    showToast(`API error: ${err.message || "Connection failed"}`);
    adminData.providers = [];
    adminData.requests = [];
  }
  return adminData;
}

function readAdminSession() {
  try {
    const temp = JSON.parse(sessionStorage.getItem("serviceHubAdminSessionTemp") || "null");
    if (temp?.authenticated) return temp;
    const saved = JSON.parse(localStorage.getItem("serviceHubAdminSession") || "null");
    if (saved?.authenticated) return saved;
  } catch {
    return null;
  }
  return null;
}

function clearAdminSession() {
  sessionStorage.removeItem("serviceHubAdminSessionTemp");
  localStorage.removeItem("serviceHubAdminSession");
}

const currentAdminSession = readAdminSession();
if (!currentAdminSession?.authenticated) {
  window.location.href = logoutUrl;
}

const profileName = document.querySelector(".profile-trigger span");
if (profileName && currentAdminSession?.username) {
  profileName.textContent = currentAdminSession.username;
}

function getCurrentTheme() {
  const saved = localStorage.getItem(themeStorageKey);
  if (saved === "dark" || saved === "light") return saved;
  return "light";
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.body.classList.toggle("theme-dark", isDark);
  localStorage.setItem(themeStorageKey, isDark ? "dark" : "light");
  if (adminThemeSwitch) adminThemeSwitch.checked = isDark;
}

function setSidebarExpandedState(expanded) {
  document.body.classList.toggle("sidebar-collapsed", !expanded);
  sidebarToggleBtn?.setAttribute("aria-expanded", String(expanded));
}

function toggleProfileDropdown(show) {
  if (!profileDropdown || !profileMenuBtn) return;
  const shouldShow = typeof show === "boolean" ? show : profileDropdown.hasAttribute("hidden");
  profileDropdown.toggleAttribute("hidden", !shouldShow);
  profileMenuBtn.setAttribute("aria-expanded", String(shouldShow));
}

function getValidViews() {
  return new Set(adminViews.map((view) => view.dataset.view).filter(Boolean));
}

function showAdminView(viewName) {
  const validViews = getValidViews();
  const resolved = validViews.has(viewName) ? viewName : "dashboard";
  adminViews.forEach((view) => {
    view.hidden = view.dataset.view !== resolved;
  });

  sidebarMenuItems.forEach((item) => {
    const key = (item.dataset.menu || "").trim().toLowerCase();
    item.classList.toggle("active", viewFromMenu[key] === resolved);
  });

  if (topbarTitle) {
    topbarTitle.textContent = titleByView[resolved] || titleByView.dashboard;
  }

  localStorage.setItem(viewStorageKey, resolved);
}

function getInitialView() {
  const fromQuery = new URLSearchParams(window.location.search).get("view");
  const fromStorage = localStorage.getItem(viewStorageKey);
  return fromQuery || fromStorage || "dashboard";
}

function getThemeColors() {
  const dark = document.body.classList.contains("theme-dark");
  return {
    dark,
    axis: dark ? "#a9c1e2" : "#5e7496",
    grid: dark ? "rgba(123, 157, 199, 0.28)" : "rgba(147, 177, 220, 0.35)",
    line: dark ? "#72b0ff" : "#1e72f6",
    fill: dark ? "rgba(98, 167, 255, 0.22)" : "rgba(30, 114, 246, 0.16)",
    bars: dark
      ? ["#72b0ff", "#639ce9", "#5a8bd1", "#4b76b8", "#3f649c"]
      : ["#1e72f6", "#4d91ff", "#6aa4ff", "#8ab8ff", "#a6cbff"]
  };
}

function buildChart({ id, type, data, options }) {
  if (typeof Chart === "undefined") return;
  const canvas = document.getElementById(id);
  if (!canvas) return;
  if (chartInstances[id]) chartInstances[id].destroy();
  chartInstances[id] = new Chart(canvas, { type, data, options });
}

function buildCharts(data = adminData) {
  const palette = getThemeColors();
  const requests = Array.isArray(data.requests) ? data.requests : [];
  const providers = Array.isArray(data.providers) ? data.providers : [];

  const now = new Date();
  const monthLabels = Array.from({ length: 6 }, (_, index) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
    return d.toLocaleDateString(undefined, { month: "short" });
  });
  const monthlyCounts = monthLabels.map((_, index) => {
    const monthStart = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1).getTime();
    const monthEnd = new Date(now.getFullYear(), now.getMonth() - (4 - index), 1).getTime();
    return requests.filter((request) => {
      const ts = parseTimestamp(request.createdAt) || parseTimestamp(request.date);
      return ts >= monthStart && ts < monthEnd;
    }).length;
  });

  const categoryCounts = requests.reduce((acc, item) => {
    const key = (item.category || "Other").toString();
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  if (!Object.keys(categoryCounts).length) {
    providers.forEach((provider) => {
      const key = (provider.category || "Other").toString();
      categoryCounts[key] = (categoryCounts[key] || 0) + 1;
    });
  }
  const topCategories = Object.entries(categoryCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const categoryLabels = topCategories.map((item) => item[0]);
  const categoryValues = topCategories.map((item) => item[1]);

  const demandLabels = categoryLabels.length ? categoryLabels : ["Services"];
  const demandValues = categoryValues.length
    ? categoryValues.map((value) => Math.min(100, 40 + value * 5))
    : [60];
  const pricingValues = demandValues.map((value) => Math.max(40, value - 12));

  const days = Array.from({ length: 6 }, (_, index) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (5 - index));
    return d.toLocaleDateString(undefined, { weekday: "short" });
  });
  const statusCounts = (status) =>
    days.map((_, index) => {
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (5 - index)).setHours(0, 0, 0, 0);
      const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (5 - index)).setHours(23, 59, 59, 999);
      return requests.filter((req) => {
        const ts = parseTimestamp(req.createdAt) || parseTimestamp(req.date);
        return ts >= dayStart && ts <= dayEnd && (req.status || "").toLowerCase() === status;
      }).length;
    });

  buildChart({
    id: "bookingChart",
    type: "line",
    data: {
      labels: monthLabels,
      datasets: [
        {
          label: "Bookings",
          data: monthlyCounts,
          borderColor: palette.line,
          backgroundColor: palette.fill,
          borderWidth: 3,
          fill: true,
          tension: 0.36,
          pointRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: true, labels: { color: palette.axis } } },
      scales: {
        x: { grid: { color: palette.grid }, ticks: { color: palette.axis } },
        y: { beginAtZero: true, grid: { color: palette.grid }, ticks: { color: palette.axis } }
      }
    }
  });

  buildChart({
    id: "serviceChart",
    type: "bar",
    data: {
      labels: categoryLabels.length ? categoryLabels : ["No Data"],
      datasets: [{ data: categoryValues.length ? categoryValues : [0], borderRadius: 10, backgroundColor: palette.bars }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { color: palette.axis } },
        y: { beginAtZero: true, grid: { color: palette.grid }, ticks: { color: palette.axis } }
      }
    }
  });

  buildChart({
    id: "servicesTrendChart",
    type: "line",
    data: {
      labels: demandLabels,
      datasets: [
        {
          label: "Demand Index",
          data: demandValues,
          borderColor: palette.line,
          backgroundColor: palette.fill,
          fill: true,
          tension: 0.35
        },
        {
          label: "Pricing Index",
          data: pricingValues,
          borderColor: palette.dark ? "#90d8ff" : "#31a2eb",
          borderDash: [6, 5],
          tension: 0.35
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: palette.axis } } },
      scales: {
        x: { grid: { color: palette.grid }, ticks: { color: palette.axis } },
        y: { beginAtZero: true, max: 100, grid: { color: palette.grid }, ticks: { color: palette.axis } }
      }
    }
  });

  buildChart({
    id: "bookingsPipelineChart",
    type: "bar",
    data: {
      labels: days,
      datasets: [
        { label: "Pending", data: statusCounts("pending"), backgroundColor: palette.dark ? "#efb04b" : "#f4b851" },
        { label: "In Progress", data: statusCounts("in progress"), backgroundColor: palette.dark ? "#72b0ff" : "#4d91ff" },
        { label: "Completed", data: statusCounts("completed"), backgroundColor: palette.dark ? "#57cb8e" : "#37b774" }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: palette.axis } } },
      scales: {
        x: { stacked: true, grid: { display: false }, ticks: { color: palette.axis } },
        y: { stacked: true, beginAtZero: true, grid: { color: palette.grid }, ticks: { color: palette.axis } }
      }
    }
  });

  buildChart({
    id: "paymentsFlowChart",
    type: "line",
    data: {
      labels: ["Week 1", "Week 2", "Week 3", "Week 4"],
      datasets: [
        {
          label: "Collection",
          data: [5.2, 5.8, 6.1, 6.4],
          borderColor: palette.line,
          backgroundColor: palette.fill,
          fill: true,
          tension: 0.35
        },
        { label: "Payout", data: [3.8, 4.2, 4.5, 4.7], borderColor: palette.dark ? "#57cb8e" : "#2ea96b", tension: 0.35 },
        { label: "Refund", data: [0.26, 0.22, 0.3, 0.28], borderColor: palette.dark ? "#f06b6b" : "#db4242", tension: 0.35 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: palette.axis } },
        tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: INR ${ctx.parsed.y}L` } }
      },
      scales: {
        x: { grid: { color: palette.grid }, ticks: { color: palette.axis } },
        y: { beginAtZero: true, grid: { color: palette.grid }, ticks: { color: palette.axis } }
      }
    }
  });

  buildChart({
    id: "reviewsSentimentChart",
    type: "doughnut",
    data: {
      labels: ["5 Star", "4 Star", "3 Star", "2 Star", "1 Star"],
      datasets: [
        {
          data: [56, 25, 10, 6, 3],
          backgroundColor: palette.dark
            ? ["#57cb8e", "#72b0ff", "#a2bcdd", "#efb04b", "#f06b6b"]
            : ["#30b978", "#4d91ff", "#96b5df", "#f4b851", "#db4242"],
          borderWidth: 0
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { color: palette.axis } } }
    }
  });
}

function ensureToastWrap() {
  let wrap = document.getElementById("adminToastWrap");
  if (wrap) return wrap;
  wrap = document.createElement("div");
  wrap.id = "adminToastWrap";
  wrap.className = "admin-toast-wrap";
  document.body.appendChild(wrap);
  return wrap;
}

function showToast(message) {
  const wrap = ensureToastWrap();
  const toast = document.createElement("div");
  toast.className = "admin-toast";
  toast.textContent = message;
  wrap.appendChild(toast);
  window.setTimeout(() => toast.classList.add("show"), 10);
  window.setTimeout(() => {
    toast.classList.remove("show");
    window.setTimeout(() => toast.remove(), 240);
  }, 1900);
}

function bindTableInteractions() {
  const tableBodies = Array.from(document.querySelectorAll("tbody"));
  tableBodies.forEach((body) => {
    const rows = Array.from(body.querySelectorAll("tr"));
    rows.forEach((row) => {
      row.addEventListener("mouseenter", () => row.classList.add("table-row-hover"));
      row.addEventListener("mouseleave", () => row.classList.remove("table-row-hover"));
    });
  });

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;
    if (!target.classList.contains("table-btn")) return;
    if (target.dataset.providerAction) return;

    const row = target.closest("tr");
    const rowId = row?.children[0]?.textContent?.trim();
    const action = (target.textContent || "Action").trim();

    if (target.classList.contains("delete-row")) {
      row?.remove();
      showToast(`${rowId || "Item"} removed`);
      return;
    }

    if (rowId) {
      showToast(`${action} applied on ${rowId}`);
    } else {
      showToast(`${action} updated`);
    }
  });
}

function bindSettingsToggles() {
  const toggleButtons = Array.from(document.querySelectorAll(".settings-toggle-btn"));
  toggleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const isOn = button.classList.contains("is-on");
      const onLabel = button.dataset.onLabel || "On";
      const offLabel = button.dataset.offLabel || "Off";
      const nextOn = !isOn;
      button.classList.toggle("is-on", nextOn);
      button.classList.toggle("is-off", !nextOn);
      button.classList.toggle("danger", !nextOn);
      button.textContent = nextOn ? onLabel : offLabel;
      button.setAttribute("aria-pressed", String(nextOn));
      showToast(`${button.parentElement?.querySelector("span")?.textContent || "Setting"}: ${nextOn ? onLabel : offLabel}`);
    });
  });
}

function bindServicesControls() {
  const searchInput = document.getElementById("servicesSearchInput");
  const chips = Array.from(document.querySelectorAll(".services-filter-chip"));
  const body = document.getElementById("servicesTableBody");
  if (!body) return;

  const rows = Array.from(body.querySelectorAll("tr"));
  let activeFilter = "all";

  const matchesFilter = (row, filter) => {
    if (filter === "all") return true;
    const status = (row.querySelector(".status-pill")?.textContent || "").trim().toLowerCase();
    if (filter === "active") return status.includes("active");
    if (filter === "paused") return status.includes("paused");
    if (filter === "review") return status.includes("review") || status.includes("draft");
    return true;
  };

  const matchesSearch = (row, query) => {
    if (!query) return true;
    const text = row.textContent?.toLowerCase() || "";
    return text.includes(query);
  };

  const applyServiceFilters = () => {
    const query = (searchInput?.value || "").trim().toLowerCase();
    rows.forEach((row) => {
      row.hidden = !(matchesFilter(row, activeFilter) && matchesSearch(row, query));
    });
  };

  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      chips.forEach((button) => button.classList.remove("active"));
      chip.classList.add("active");
      activeFilter = chip.dataset.filter || "all";
      applyServiceFilters();
    });
  });

  searchInput?.addEventListener("input", applyServiceFilters);
  applyServiceFilters();
}

function bindBookingsControls() {
  const searchInput = document.getElementById("bookingsSearchInput");
  const chips = Array.from(document.querySelectorAll(".bookings-filter-chip"));
  const body = document.getElementById("bookingsQueueTableBody");
  if (!body) return;

  const rows = Array.from(body.querySelectorAll("tr"));
  let activeFilter = "all";

  const matchesFilter = (row, filter) => {
    if (filter === "all") return true;
    const status = (row.querySelector(".status-pill")?.textContent || "").trim().toLowerCase();
    if (filter === "pending") return status.includes("pending");
    if (filter === "progress") return status.includes("progress");
    if (filter === "completed") return status.includes("completed");
    return true;
  };

  const matchesSearch = (row, query) => {
    if (!query) return true;
    const text = row.textContent?.toLowerCase() || "";
    return text.includes(query);
  };

  const applyBookingFilters = () => {
    const query = (searchInput?.value || "").trim().toLowerCase();
    rows.forEach((row) => {
      row.hidden = !(matchesFilter(row, activeFilter) && matchesSearch(row, query));
    });
  };

  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      chips.forEach((button) => button.classList.remove("active"));
      chip.classList.add("active");
      activeFilter = chip.dataset.filter || "all";
      applyBookingFilters();
    });
  });

  searchInput?.addEventListener("input", applyBookingFilters);
  applyBookingFilters();
}

function renderDashboard(data = adminData) {
  const requests = data.requests || [];
  const providers = data.providers || [];
  const statNumbers = Array.from(document.querySelectorAll(".stats-grid .stat-number"));
  const pendingProviders = providers.filter((item) => isPendingProvider(item)).length;
  const activeProviders = providers.filter((item) => item.active).length;
  const pendingBookings = requests.filter((item) => (item.status || "").toLowerCase() === "pending").length;
  const totalUsers = new Set(
    requests
      .map((item) => item.phone || item.name)
      .filter(Boolean)
      .map((value) => value.toString().trim())
  ).size;
  const totalServices = new Set(
    [...requests.map((item) => item.category), ...providers.map((item) => item.category)].filter(Boolean)
  ).size;
  const totalBookings = requests.length;
  const completedBookings = requests.filter((item) => (item.status || "").toLowerCase() === "completed").length;
  const revenue = completedBookings * 799;

  if (statNumbers.length >= 4) {
    statNumbers[0].textContent = totalUsers.toLocaleString("en-IN");
    statNumbers[1].textContent = totalServices.toLocaleString("en-IN");
    statNumbers[2].textContent = totalBookings.toLocaleString("en-IN");
    statNumbers[3].textContent = `INR ${revenue.toLocaleString("en-IN")}`;
  }

  const pendingProvidersEl = document.getElementById("adminHeroPendingProviders");
  const pendingBookingsEl = document.getElementById("adminHeroPendingBookings");
  const activeProvidersEl = document.getElementById("adminHeroActiveProviders");
  if (pendingProvidersEl) pendingProvidersEl.textContent = pendingProviders.toLocaleString("en-IN");
  if (pendingBookingsEl) pendingBookingsEl.textContent = pendingBookings.toLocaleString("en-IN");
  if (activeProvidersEl) activeProvidersEl.textContent = activeProviders.toLocaleString("en-IN");

  const bookingsBody = document.getElementById("bookingsTableBody");
  if (bookingsBody) {
    const sorted = [...requests].sort(
      (a, b) => parseTimestamp(b.createdAt || b.date) - parseTimestamp(a.createdAt || a.date)
    );
    bookingsBody.innerHTML = "";
    if (!sorted.length) {
      bookingsBody.innerHTML = `<tr><td colspan="6">No bookings yet.</td></tr>`;
    } else {
      sorted.slice(0, 6).forEach((request) => {
        const statusClass = getRequestTone(request.status || "Pending");
        bookingsBody.insertAdjacentHTML(
          "beforeend",
          `
          <tr>
            <td>#BKG-${request.id}</td>
            <td>${request.name || "Customer"}</td>
            <td>${request.category}</td>
            <td>${formatDate(request.date || request.createdAt)}</td>
            <td><span class="status-pill ${statusClass}">${request.status || "Pending"}</span></td>
            <td class="row-actions">
              <button type="button" class="table-btn">View</button>
              <button type="button" class="table-btn danger delete-row">Delete</button>
            </td>
          </tr>
          `
        );
      });
    }
  }

  renderApprovalInbox(data);
}

function renderProvidersView(data = adminData) {
  const providers = getFilteredProviders();
  const providersKpis = Array.from(document.querySelectorAll(".providers-kpi-card h4"));
  const activeCount = providers.filter((item) => item.active).length;
  const pendingCount = providers.filter((item) => isPendingProvider(item)).length;
  const topRatedCount = providers.filter((item) => item.active).length;
  const avgResponse = providers.length ? `${Math.max(6, 18 - pendingCount)}m` : "0m";
  if (providersKpis.length >= 4) {
    providersKpis[0].textContent = activeCount.toLocaleString("en-IN");
    providersKpis[1].textContent = pendingCount.toLocaleString("en-IN");
    providersKpis[2].textContent = topRatedCount.toLocaleString("en-IN");
    providersKpis[3].textContent = avgResponse;
  }

  const highlightGrid = document.querySelector(".providers-grid");
  if (highlightGrid) {
    highlightGrid.innerHTML = "";
    const topProviders = providers.slice(0, 3);
    if (!topProviders.length) {
      highlightGrid.innerHTML = `<article class="provider-highlight-card"><p>No providers yet.</p></article>`;
    } else {
      topProviders.forEach((provider) => {
        const tone = getProviderTone(provider);
        highlightGrid.insertAdjacentHTML(
          "beforeend",
          `
          <article class="provider-highlight-card">
            <div class="provider-highlight-top">
              <span class="status-pill ${tone}">${provider.verificationStatus}</span>
              <span class="provider-rating">${provider.active ? "Live" : "Review"}</span>
            </div>
            <h4>${provider.name}</h4>
            <p>Category: ${provider.category}</p>
            <p>City: ${provider.area || "N/A"}</p>
            <p>Stage: ${provider.onboardingStage || "Pending"}</p>
            <div class="row-actions">
              <button type="button" class="table-btn" data-provider-action="approve" data-provider-id="${provider.id}">Approve</button>
              <button type="button" class="table-btn table-btn-muted" data-provider-action="documents" data-provider-id="${provider.id}">Docs</button>
              <button type="button" class="table-btn danger" data-provider-action="reject" data-provider-id="${provider.id}">Reject</button>
            </div>
          </article>
          `
        );
      });
    }
  }

  const providersTableBody = document.getElementById("providersTableBody");
  if (providersTableBody) {
    providersTableBody.innerHTML = "";
    if (!providers.length) {
      providersTableBody.innerHTML = `<tr><td colspan="8">No providers registered.</td></tr>`;
    } else {
      providers.forEach((provider) => {
        const tone = getProviderTone(provider);
        const docsTone = getProviderTone({ documentStatus: provider.documentStatus, verificationStatus: provider.documentStatus });
        providersTableBody.insertAdjacentHTML(
          "beforeend",
          `
          <tr>
            <td>#PRV-${provider.id}</td>
            <td>${provider.name}</td>
            <td>${provider.category}</td>
            <td>${provider.area || "N/A"}</td>
            <td><span class="status-pill ${docsTone}">${provider.documentStatus || "Pending"}</span></td>
            <td>${provider.onboardingStage || "Pending"}</td>
            <td><span class="status-pill ${tone}">${provider.active ? "Active" : provider.verificationStatus}</span></td>
            <td class="row-actions">
              <button type="button" class="table-btn" data-provider-action="approve" data-provider-id="${provider.id}">Approve</button>
              <button type="button" class="table-btn table-btn-muted" data-provider-action="documents" data-provider-id="${provider.id}">Docs</button>
              <button type="button" class="table-btn danger" data-provider-action="reject" data-provider-id="${provider.id}">Reject</button>
            </td>
          </tr>
          `
        );
      });
    }
  }
}

function renderApprovalInbox(data = adminData) {
  const inbox = document.getElementById("providerApprovalInbox");
  if (!inbox) return;

  const providers = (data.providers || [])
    .filter((provider) => isPendingProvider(provider) || (provider.documentStatus || "").toLowerCase().includes("verified"))
    .sort((a, b) => parseTimestamp(b.submittedToAdminAt) - parseTimestamp(a.submittedToAdminAt))
    .slice(0, 6);

  inbox.innerHTML = "";
  if (!providers.length) {
    inbox.innerHTML = `<article class="approval-card-empty">No pending provider approvals right now.</article>`;
    return;
  }

  providers.forEach((provider) => {
    inbox.insertAdjacentHTML(
      "beforeend",
      `
      <article class="approval-card">
        <div class="approval-card-top">
          <span class="status-pill ${getProviderTone(provider)}">${provider.verificationStatus}</span>
          <span class="approval-card-date">${formatDate(provider.submittedToAdminAt)}</span>
        </div>
        <h4>${provider.name}</h4>
        <p>${provider.category} in ${provider.area || "N/A"}</p>
        <div class="approval-card-meta">
          <span>Docs: ${provider.documentStatus}</span>
          <span>Stage: ${provider.onboardingStage || "Pending"}</span>
        </div>
        <div class="row-actions">
          <button type="button" class="table-btn" data-provider-action="approve" data-provider-id="${provider.id}">Approve</button>
          <button type="button" class="table-btn table-btn-muted" data-provider-action="documents" data-provider-id="${provider.id}">Docs OK</button>
          <button type="button" class="table-btn danger" data-provider-action="reject" data-provider-id="${provider.id}">Reject</button>
        </div>
      </article>
      `
    );
  });
}
function renderServicesView(data = adminData) {
  const providers = data.providers || [];
  const requests = data.requests || [];
  const servicesTableBody = document.getElementById("servicesTableBody");
  const allServices = new Map();

  providers.forEach((provider) => {
    const key = provider.category || "General";
    const existing = allServices.get(key) || { category: key, providers: 0 };
    existing.providers += 1;
    allServices.set(key, existing);
  });

  requests.forEach((request) => {
    const key = request.category || "General";
    const existing = allServices.get(key) || { category: key, providers: 0, bookings: 0 };
    existing.bookings = (existing.bookings || 0) + 1;
    allServices.set(key, existing);
  });

  if (servicesTableBody) {
    servicesTableBody.innerHTML = "";
    const rows = Array.from(allServices.values());
    if (!rows.length) {
      servicesTableBody.innerHTML = `<tr><td colspan="8">No services data yet.</td></tr>`;
    } else {
      rows.forEach((service, index) => {
        servicesTableBody.insertAdjacentHTML(
          "beforeend",
          `
          <tr>
            <td>#SRV-${1100 + index}</td>
            <td>${service.category}</td>
            <td>General</td>
            <td>₹${(799 + index * 50).toLocaleString("en-IN")}</td>
            <td>${service.providers || 0}</td>
            <td>${service.bookings ? "High" : "Low"}</td>
            <td><span class="status-pill success">Active</span></td>
            <td class="row-actions"><button class="table-btn" type="button">Edit</button></td>
          </tr>
          `
        );
      });
    }
  }

  const serviceChips = Array.from(document.querySelectorAll(".services-filter-chip"));
  if (serviceChips.length) {
    const total = allServices.size;
    serviceChips.forEach((chip) => {
      const filter = chip.dataset.filter;
      if (filter === "all") chip.textContent = `All: ${total}`;
      if (filter === "active") chip.textContent = `Active: ${total}`;
      if (filter === "paused") chip.textContent = "Paused: 0";
      if (filter === "review") chip.textContent = "Draft/Review: 0";
    });
  }
}

function renderBookingsView(data = adminData) {
  const bookingsBody = document.getElementById("bookingsQueueTableBody");
  if (!bookingsBody) return;
  bookingsBody.innerHTML = "";
  const requests = data.requests || [];
  if (!requests.length) {
    bookingsBody.innerHTML = `<tr><td colspan="7">No bookings available.</td></tr>`;
    return;
  }
  requests.slice(0, 10).forEach((request) => {
    const status = (request.status || "Pending").toLowerCase();
    const statusClass =
      status === "completed" ? "success" : status === "in progress" ? "progress" : "pending";
    bookingsBody.insertAdjacentHTML(
      "beforeend",
      `
      <tr>
        <td>#BKG-${request.id}</td>
        <td>${request.name || "Customer"}</td>
        <td>${request.category}</td>
        <td>${request.providerName || "Unassigned"}</td>
        <td>${formatDate(request.date || request.createdAt)}</td>
        <td><span class="status-pill ${statusClass}">${request.status || "Pending"}</span></td>
        <td class="row-actions"><button class="table-btn" type="button">Track</button></td>
      </tr>
      `
    );
  });

  const chips = Array.from(document.querySelectorAll(".bookings-filter-chip"));
  if (chips.length) {
    const total = requests.length;
    const pending = requests.filter((item) => (item.status || "").toLowerCase() === "pending").length;
    const progress = requests.filter((item) => (item.status || "").toLowerCase() === "in progress").length;
    const completed = requests.filter((item) => (item.status || "").toLowerCase() === "completed").length;
    chips.forEach((chip) => {
      const filter = chip.dataset.filter;
      if (filter === "all") chip.textContent = `All ${total}`;
      if (filter === "pending") chip.textContent = `Pending ${pending}`;
      if (filter === "progress") chip.textContent = `In Progress ${progress}`;
      if (filter === "completed") chip.textContent = `Completed ${completed}`;
    });
  }
}

function rerenderAdminViews(data = adminData) {
  renderDashboard(data);
  renderProvidersView(data);
  renderServicesView(data);
  renderBookingsView(data);
  renderUsersPage(data);
  renderNotifications(data);
  clearUnsupportedDemos();
  buildCharts(data);
  bindTableInteractions();
  bindServicesControls();
  bindBookingsControls();
}

async function updateProviderStatus(providerId, patch, successMessage) {
  try {
    await fetchServiceJson(`/api/service/providers/${providerId}`, {
      method: "PATCH",
      body: patch
    });
    const data = await refreshAdminData();
    rerenderAdminViews(data);
    showToast(successMessage);
  } catch (err) {
    showToast(`Provider update failed: ${err.message || "Unknown error"}`);
  }
}

function clearUnsupportedDemos() {
  const paymentsBody = document.getElementById("paymentsTableBody");
  if (paymentsBody) {
    paymentsBody.innerHTML = `<tr><td colspan="8">No payment data available.</td></tr>`;
  }
  const reviewsFeed = document.querySelector(".review-feed");
  if (reviewsFeed) {
    reviewsFeed.innerHTML = `<article class="review-item"><p>No reviews available.</p></article>`;
  }
}

function renderUsersPage(data = adminData) {
  const usersBody = document.getElementById("usersTableBody");
  if (!usersBody) return;
  const requests = data.requests || [];
  const usersMap = new Map();
  requests.forEach((request) => {
    const key = request.phone || request.name;
    if (!key) return;
    if (!usersMap.has(key)) {
      usersMap.set(key, {
        name: request.name || "Customer",
        phone: request.phone || "--",
        email: "N/A",
        city: "N/A",
        createdAt: request.createdAt || request.date
      });
    }
  });

  const users = Array.from(usersMap.values());
  usersBody.innerHTML = "";
  if (!users.length) {
    usersBody.innerHTML = `<tr><td colspan="9">No users available.</td></tr>`;
    return;
  }
  users.forEach((user, index) => {
    usersBody.insertAdjacentHTML(
      "beforeend",
      `
      <tr>
        <td>#USR-${3000 + index}</td>
        <td><div class="users-avatar">${user.name?.[0] || "U"}</div></td>
        <td>${user.name}</td>
        <td>${user.email}</td>
        <td>${user.phone}</td>
        <td>${user.city}</td>
        <td>${formatDate(user.createdAt)}</td>
        <td><span class="status-pill success">Active</span></td>
        <td class="row-actions"><button type="button" class="table-btn">View</button></td>
      </tr>
      `
    );
  });

  const usersTotal = document.getElementById("usersTotalCount");
  const usersActive = document.getElementById("usersActiveCount");
  const usersNew = document.getElementById("usersNewMonthCount");
  if (usersTotal) usersTotal.textContent = String(users.length);
  if (usersActive) usersActive.textContent = String(users.length);
  if (usersNew) usersNew.textContent = String(users.length);
}

function renderNotifications(data = adminData) {
  const notificationBtn = document.querySelector(".topbar-right .icon-btn[aria-label='Notifications']");
  const pending = data.requests.filter((item) => (item.status || "").toLowerCase() === "pending").length;
  if (!notificationBtn) return;
  notificationBtn.dataset.count = String(pending);
  notificationBtn.classList.toggle("has-notifications", pending > 0);
  if (pending > 0) {
    showToast(`${pending} pending booking(s) need review`);
  }
}

sidebarToggleBtn?.addEventListener("click", () => {
  const currentlyExpanded = sidebarToggleBtn.getAttribute("aria-expanded") !== "false";
  setSidebarExpandedState(!currentlyExpanded);
});

toggleProfileDropdown(false);

profileMenuBtn?.addEventListener("click", (event) => {
  event.stopPropagation();
  toggleProfileDropdown();
});

document.addEventListener("click", (event) => {
  if (!profileDropdown || !profileMenuBtn) return;
  const clickedInsideDropdown = profileDropdown.contains(event.target);
  const clickedTrigger = profileMenuBtn.contains(event.target);
  if (!clickedInsideDropdown && !clickedTrigger) {
    toggleProfileDropdown(false);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") toggleProfileDropdown(false);
});

profileDropdown?.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement)) return;
  const action = target.dataset.profileAction || "";
  if (action === "sign-out") {
    clearAdminSession();
    window.location.href = logoutUrl;
    return;
  }
  if (action === "my-profile") {
    showAdminView("users");
    toggleProfileDropdown(false);
    showToast(`Signed in as ${currentAdminSession?.username || "admin"}`);
    return;
  }
  if (action === "account-settings") {
    showAdminView("settings");
    toggleProfileDropdown(false);
    showToast("Account settings opened");
    return;
  }
  if (action === "help-center") {
    toggleProfileDropdown(false);
    showToast("Help center: support@servicehub.local");
  }
});

adminThemeSwitch?.addEventListener("change", () => {
  applyTheme(adminThemeSwitch.checked ? "dark" : "light");
  buildCharts(adminData);
});

document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement)) return;

  const providerAction = target.dataset.providerAction || "";
  const providerId = target.dataset.providerId || "";
  if (!providerAction || !providerId) return;

  const provider = adminData.providers.find((item) => String(item.id) === String(providerId));
  if (!provider) return;

  if (providerAction === "approve") {
    updateProviderStatus(
      providerId,
      {
        active: true,
        canServeCustomers: true,
        verificationStatus: "Approved",
        documentStatus: provider.documentStatus === "Pending Check" ? "Verified" : provider.documentStatus,
        onboardingStage: "Approved for Customer Bookings"
      },
      `${provider.name} approved`
    );
    return;
  }

  if (providerAction === "documents") {
    const nextDocumentStatus = provider.documentStatus === "Verified" ? "Need Reupload" : "Verified";
    const nextVerificationStatus = nextDocumentStatus === "Need Reupload" ? "Changes Required" : provider.verificationStatus;
    updateProviderStatus(
      providerId,
      {
        documentStatus: nextDocumentStatus,
        verificationStatus: nextVerificationStatus,
        onboardingStage: nextDocumentStatus === "Need Reupload" ? "Reupload Documents" : "Documents Verified",
        active: nextDocumentStatus === "Verified" && provider.verificationStatus === "Approved",
        canServeCustomers: nextDocumentStatus === "Verified" && provider.verificationStatus === "Approved"
      },
      `${provider.name} document status updated`
    );
    return;
  }

  if (providerAction === "reject") {
    updateProviderStatus(
      providerId,
      {
        active: false,
        canServeCustomers: false,
        verificationStatus: "Rejected",
        onboardingStage: "Rejected by Admin"
      },
      `${provider.name} rejected`
    );
  }
});

sidebarMenuItems.forEach((item) => {
  item.addEventListener("click", (event) => {
    event.preventDefault();
    const key = (item.dataset.menu || "").trim().toLowerCase();
    if (key === "logout") {
      clearAdminSession();
      window.location.href = logoutUrl;
      return;
    }
    showAdminView(viewFromMenu[key] || "dashboard");
  });
});

document.getElementById("providersRefreshBtn")?.addEventListener("click", async () => {
  const data = await refreshAdminData();
  rerenderAdminViews(data);
  showToast("Provider list refreshed");
});

document.getElementById("providerInboxRefreshBtn")?.addEventListener("click", async () => {
  const data = await refreshAdminData();
  rerenderAdminViews(data);
  showToast("Approval inbox refreshed");
});

document.getElementById("providerSearchInput")?.addEventListener("input", () => {
  renderProvidersView(adminData);
});

applyTheme(getCurrentTheme());
showAdminView(getInitialView());
bindTableInteractions();
bindSettingsToggles();
bindServicesControls();
bindBookingsControls();
refreshAdminData().then((data) => {
  rerenderAdminViews(data);
});

window.addEventListener("resize", () => {
  window.clearTimeout(window.__serviceHubProAdminResizeTimer);
  window.__serviceHubProAdminResizeTimer = window.setTimeout(() => buildCharts(adminData), 180);
});
