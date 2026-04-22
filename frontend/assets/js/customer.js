let customerProviderCache = {
  ts: 0,
  data: []
};

let customerRequestCache = {
  ts: 0,
  data: []
};

async function fetchProvidersFromApi(force = false) {
  const now = Date.now();
  if (!force && customerProviderCache.data.length && now - customerProviderCache.ts < 20 * 1000) {
    return customerProviderCache.data;
  }
  try {
    const rows = await fetchServiceJson("/api/service/providers");
    const providers = Array.isArray(rows) ? rows.map((provider) => normalizeProviderFromApi(provider)) : [];
    customerProviderCache = { ts: now, data: providers };
    return providers;
  } catch {
    return customerProviderCache.data || [];
  }
}

async function fetchRequestsFromApi(force = false) {
  const now = Date.now();
  if (!force && customerRequestCache.data.length && now - customerRequestCache.ts < 20 * 1000) {
    return customerRequestCache.data;
  }
  try {
    const rows = await fetchServiceJson("/api/service/requests");
    const requests = Array.isArray(rows) ? rows.map((request) => normalizeRequestFromApi(request)) : [];
    customerRequestCache = { ts: now, data: requests };
    return requests;
  } catch {
    return customerRequestCache.data || [];
  }
}

function initCustomer() {
  fillCategoryOptions("customerCategory");
  const openServiceDetail = createServiceDetailHandler();
  initializeStoreMapFinder({ onProviderSelect: openServiceDetail });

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
        <span class="category-icon">${categoryIcons[category] || "??"}</span>
        <span class="category-name">${category}</span>
      `;
      chip.setAttribute("role", "button");
      chip.tabIndex = 0;
      chip.addEventListener("click", () => {
        if (category === "All Services") {
          selectedCategory = "";
          if (categorySearch) categorySearch.value = "";
          renderCategoryCards("all");
          return;
        }
        selectedCategory = category;
        setCategoryInForm(category);
        renderCategoryCards(categorySearch?.value || "");
        openServiceDetail({ category });
      });
      chip.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          chip.click();
        }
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
        openServiceDetail({ category });
      }
    });
  });

  renderCategoryCards("");

  const customerRecord = JSON.parse(localStorage.getItem(storageKeys.customer) || "null");
  if (customerRecord && requestForm) {
    requestForm.name.value = customerRecord.name || "";
    requestForm.phone.value = customerRecord.phone || "";
  }

  requestForm?.addEventListener("submit", (event) => {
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

    fetchServiceJson("/api/service/requests", {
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
    })
      .then(() => {
        customerRequestCache.ts = 0;
        localStorage.setItem(storageKeys.customer, JSON.stringify({ name: request.name, phone: request.phone }));
        requestForm.reset();
        requestForm.name.value = request.name;
        requestForm.phone.value = request.phone;
        message.textContent = "Service request submitted successfully.";
        renderCustomerRequests();
      })
      .catch(() => {
        message.textContent = "Request submit failed. Please check API connection.";
      });
  });

  renderCustomerRequests();
  bindCustomerHeaderFooterActions();
  bindIntroInteractions();
  initIntroSlider();
}

function initializeStoreMapFinder({ onProviderSelect } = {}) {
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
      card.className = "pin-service-card clickable";
      card.innerHTML = `
        <h4>${provider.category}</h4>
        <p><strong>Provider:</strong> ${provider.name}</p>
        <p><strong>Area:</strong> ${provider.area}</p>
        <p><strong>Phone:</strong> ${provider.phone}</p>
      `;
      card.addEventListener("click", () => {
        if (typeof onProviderSelect === "function") {
          onProviderSelect({ category: provider.category, provider });
        }
      });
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

    const allProviders = await fetchProvidersFromApi();
    const providerMatches = allProviders.filter((provider) => {
      const area = provider.area?.toString().toLowerCase() || "";
      return canProviderServeCustomers(provider) && area.includes(pinCode);
    });
    const providers = [...providerMatches];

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

function createServiceDetailHandler() {
  const modal = document.getElementById("serviceDetailModal");
  const closeBtn = document.getElementById("closeServiceDetail");
  const titleEl = document.getElementById("serviceDetailTitle");
  const subtitleEl = document.getElementById("serviceDetailSubtitle");
  const priceEl = document.getElementById("serviceDetailPrice");
  const etaEl = document.getElementById("serviceDetailEta");
  const descEl = document.getElementById("serviceDetailDescription");
  const providerNameEl = document.getElementById("serviceDetailProviderName");
  const providerMetaEl = document.getElementById("serviceDetailProviderMeta");
  const providerExpEl = document.getElementById("serviceDetailProviderExperience");
  const providerRatingEl = document.getElementById("serviceDetailProviderRating");
  const categoryInput = document.getElementById("serviceDetailCategory");
  const providerIdHidden = document.getElementById("serviceDetailProviderIdHidden");
  const providerHidden = document.getElementById("serviceDetailProviderHidden");
  const form = document.getElementById("serviceDetailForm");
  const messageEl = document.getElementById("serviceDetailMessage");
  const submitBtn = form?.querySelector("button[type='submit']");

  const serviceCatalog = {
    Electrician: {
      price: "â‚¹299 onwards",
      description: "Wiring fixes, switch repair, fuse replacement, and full electrical diagnostics."
    },
    Plumber: {
      price: "â‚¹249 onwards",
      description: "Leak repair, tap installation, bathroom fittings, and pipeline checks."
    },
    "AC Repair Technician": {
      price: "â‚¹499 onwards",
      description: "Cooling performance check, gas refill, and AC servicing."
    },
    "Refrigerator Repair Service": {
      price: "â‚¹399 onwards",
      description: "Cooling issues, compressor check, and full refrigerator diagnostics."
    },
    "Washing Machine Repair": {
      price: "â‚¹349 onwards",
      description: "Drum issues, drainage fixes, and motor diagnostics."
    },
    "Cleaning Service (Deep Cleaning)": {
      price: "â‚¹799 onwards",
      description: "Deep cleaning for kitchen, bathroom, and full home."
    }
  };

  const dummyProviders = {};

  const closeModal = () => {
    modal?.classList.remove("open");
    modal?.setAttribute("aria-hidden", "true");
    if (messageEl) messageEl.textContent = "";
  };

  closeBtn?.addEventListener("click", closeModal);
  modal?.addEventListener("click", (event) => {
    if (event.target === modal) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modal?.classList.contains("open")) {
      closeModal();
    }
  });

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form) return;
    if (!form.reportValidity()) return;
    const formData = new FormData(form);
    const request = {
      id: crypto.randomUUID(),
      name: formData.get("name")?.toString().trim(),
      phone: formData.get("phone")?.toString().trim(),
      category: formData.get("category")?.toString().trim(),
      providerId: formData.get("providerId")?.toString().trim(),
      providerName: formData.get("providerName")?.toString().trim(),
      address: formData.get("address")?.toString().trim(),
      date: formData.get("date")?.toString(),
      details: formData.get("details")?.toString().trim(),
      status: "Pending",
      createdAt: new Date().toISOString()
    };

    if (!request.name || !request.phone || !request.category || !request.address || !request.details) {
      if (messageEl) {
        messageEl.textContent = "Please fill all required fields.";
        messageEl.style.color = "#c62828";
      }
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Booking...";
    }
    if (messageEl) {
      messageEl.textContent = "Submitting your booking...";
      messageEl.style.color = "#185f9e";
    }

    fetchServiceJson("/api/service/requests", {
      method: "POST",
      body: {
        id: request.id,
        name: request.name,
        phone: request.phone,
        category: request.category,
        providerId: request.providerId,
        providerName: request.providerName,
        address: request.address,
        date: request.date,
        details: request.details,
        status: request.status
      }
    })
      .then(() => {
        customerRequestCache.ts = 0;
        localStorage.setItem(storageKeys.customer, JSON.stringify({ name: request.name, phone: request.phone }));
        if (messageEl) {
          messageEl.textContent = "Appointment booked! Provider will contact you soon.";
          messageEl.style.color = "#157c49";
        }
        renderCustomerRequests();
        form.reset();
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Book Now";
        }
      })
      .catch((err) => {
        if (messageEl) {
          const errorText = (err?.message || "Booking failed. Please check API/server connection.")
            .replace(/^\{"message":"?/, "")
            .replace(/"?\}$/, "");
          messageEl.textContent = errorText;
          messageEl.style.color = "#c62828";
        }
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Book Now";
        }
      });
  });

  const getServiceMeta = (category) => {
    const meta = serviceCatalog[category];
    if (meta) return meta;
    return {
      price: "â‚¹199 onwards",
      description: "Verified professionals with quick turnaround and guaranteed support."
    };
  };

  const getProviderForCategory = async (category) => {
    const providers = await fetchProvidersFromApi();
    const match = providers.find(
      (provider) => canProviderServeCustomers(provider) && (provider.category || "").toLowerCase() === category.toLowerCase()
    );
    if (match) return match;
    return dummyProviders[category] || null;
  };

  return async ({ category, provider } = {}) => {
    if (!modal) return;
    const categoryName = category || "Service";
    const meta = getServiceMeta(categoryName);
    const providerInfo = provider || (await getProviderForCategory(categoryName));

    if (titleEl) titleEl.textContent = categoryName;
    if (subtitleEl) subtitleEl.textContent = "Click book to confirm appointment and get instant confirmation.";
    if (priceEl) priceEl.textContent = providerInfo?.basePrice || meta.price;
    if (etaEl) etaEl.textContent = providerInfo?.availability || "Available Today";
    if (descEl) descEl.textContent = meta.description;

    const providerName = providerInfo?.name || "Assigned on booking";
    if (providerNameEl) providerNameEl.textContent = providerName;
    if (providerMetaEl) {
      const areaText = providerInfo?.area ? `Area: ${providerInfo.area}` : "Area will be confirmed on call.";
      const phoneText = providerInfo?.phone ? `Phone: ${providerInfo.phone}` : "Phone shared after confirmation.";
      providerMetaEl.textContent = `${areaText} â€¢ ${phoneText}`;
    }
    if (providerExpEl) {
      providerExpEl.textContent = providerInfo?.experience ? `${providerInfo.experience}` : "3+ years";
    }
    if (providerRatingEl) {
      providerRatingEl.textContent = providerInfo?.rating ? `${providerInfo.rating} â˜…` : "4.7 â˜…";
    }

    if (categoryInput) categoryInput.value = categoryName;
    if (providerIdHidden) providerIdHidden.value = providerInfo?.id ? String(providerInfo.id) : "";
    if (providerHidden) providerHidden.value = providerName;

    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
  };
}

async function renderCustomerRequests() {
  const container = document.getElementById("customerRequests");
  if (!container) return;

  const customerData = JSON.parse(localStorage.getItem(storageKeys.customer) || "null");
  const phone = customerData?.phone;
  const allRequests = await fetchRequestsFromApi();
  const requests = allRequests.filter((item) => (phone ? item.phone === phone : false));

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
  const resetForm = document.getElementById("resetForm");
  const showResetFormBtn = document.getElementById("showResetForm");
  const backToLoginBtn = document.getElementById("backToLoginBtn");
  const sendResetCodeBtn = document.getElementById("sendResetCodeBtn");
  const resetCompletionFields = document.getElementById("resetCompletionFields");
  const resetCodeInput = document.getElementById("resetCode");
  const resetNewPasswordInput = document.getElementById("resetNewPassword");
  const userBadge = document.getElementById("userBadge");
  const profileModal = document.getElementById("profileModal");
  const closeProfileModalBtn = document.getElementById("closeProfileModal");
  const profileCloseBtn = document.getElementById("profileCloseBtn");
  const profileLogoutBtn = document.getElementById("profileLogoutBtn");
  const profileAvatar = document.getElementById("profileAvatar");
  const profileName = document.getElementById("profileName");
  const profileEmail = document.getElementById("profileEmail");
  const profilePhone = document.getElementById("profilePhone");
  const profileRole = document.getElementById("profileRole");
  const profileSince = document.getElementById("profileSince");
  const customerThemeStorageKey = "serviceHubCustomerTheme";
  let resetCodeRequested = false;

  const applyCustomerTheme = (theme) => {
    const dark = theme === "dark";
    document.body.classList.toggle("theme-dark", dark);
    if (themeSwitch) {
      themeSwitch.checked = dark;
    }
  };

  if (footerYear) {
    footerYear.textContent = String(new Date().getFullYear());
  }

  if (themeSwitch) {
    const savedTheme = localStorage.getItem(customerThemeStorageKey) || "light";
    applyCustomerTheme(savedTheme);

    themeSwitch.addEventListener("change", () => {
      const nextTheme = themeSwitch.checked ? "dark" : "light";
      applyCustomerTheme(nextTheme);
      localStorage.setItem(customerThemeStorageKey, nextTheme);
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
    if (tab !== "reset") {
      resetCodeRequested = false;
      resetForm?.reset();
      if (resetCompletionFields) resetCompletionFields.hidden = true;
    }
    if (tab === "reset") {
      setTimeout(() => {
        resetForm?.querySelector("input[name='email']")?.focus();
      }, 0);
    }
  };

  const getCustomerRecord = () => {
    try {
      const record = JSON.parse(localStorage.getItem(storageKeys.customer) || "null");
      if (record && (record.email || record.name || record.phone)) return record;
    } catch {
      return null;
    }
    return null;
  };

  const formatDateTime = (value) => {
    if (!value) return "--";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "--";
    return date.toLocaleString();
  };

  const getInitials = (name, email) => {
    const safeName = (name || "").trim();
    if (safeName) {
      const parts = safeName.split(/\s+/).filter(Boolean);
      const initials = parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
      return initials || safeName[0]?.toUpperCase() || "U";
    }
    const safeEmail = (email || "").trim();
    return safeEmail ? safeEmail[0].toUpperCase() : "U";
  };

  const updateUserBadge = (record) => {
    if (!userBadge) return;
    if (!record) {
      userBadge.textContent = "";
      userBadge.classList.remove("show");
      return;
    }
    userBadge.textContent = getInitials(record.name, record.email);
    userBadge.classList.add("show");
  };

  const renderProfile = (record) => {
    if (!record) return;
    const initials = getInitials(record.name, record.email);
    if (profileAvatar) profileAvatar.textContent = initials;
    if (profileName) profileName.textContent = record.name || "--";
    if (profileEmail) profileEmail.textContent = record.email || "--";
    if (profilePhone) profilePhone.textContent = record.phone || "--";
    if (profileRole) profileRole.textContent = record.role || "customer";
    if (profileSince) profileSince.textContent = formatDateTime(record.loggedInAt || record.createdAt);
  };

  const openProfileModal = () => {
    const record = getCustomerRecord();
    if (!record || !profileModal) return;
    renderProfile(record);
    profileModal.classList.add("open");
    profileModal.setAttribute("aria-hidden", "false");
  };

  const closeProfileModal = () => {
    profileModal?.classList.remove("open");
    profileModal?.setAttribute("aria-hidden", "true");
  };

  const storeCustomerRecord = (user, token) => {
    const existing = getCustomerRecord() || {};
    const payload = {
      id: user?.id ?? existing.id ?? "",
      name: user?.name ?? existing.name ?? "",
      email: user?.email ?? existing.email ?? "",
      phone: user?.phone ?? existing.phone ?? "",
      role: user?.role ?? existing.role ?? "customer",
      token: token ?? existing.token ?? "",
      loggedInAt: existing.loggedInAt || new Date().toISOString()
    };
    localStorage.setItem(storageKeys.customer, JSON.stringify(payload));
    return payload;
  };

  updateUserBadge(getCustomerRecord());

  openAuthModalBtn?.addEventListener("click", () => {
    const record = getCustomerRecord();
    if (record) {
      openProfileModal();
      return;
    }
    authModal?.classList.add("open");
    authModal?.setAttribute("aria-hidden", "false");
    setAuthTab("login");
  });

  const closeAuthModal = () => {
    authModal?.classList.remove("open");
    authModal?.setAttribute("aria-hidden", "true");
  };

  closeAuthModalBtn?.addEventListener("click", closeAuthModal);
  closeProfileModalBtn?.addEventListener("click", closeProfileModal);
  profileCloseBtn?.addEventListener("click", closeProfileModal);
  authModal?.addEventListener("click", (event) => {
    if (event.target === authModal) closeAuthModal();
  });
  profileModal?.addEventListener("click", (event) => {
    if (event.target === profileModal) closeProfileModal();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && authModal?.classList.contains("open")) {
      closeAuthModal();
    }
    if (event.key === "Escape" && profileModal?.classList.contains("open")) {
      closeProfileModal();
    }
  });

  authTabs.forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      const tab = tabBtn.dataset.authTab || "login";
      setAuthTab(tab);
    });
  });

  showResetFormBtn?.addEventListener("click", () => {
    setAuthTab("reset");
  });

  backToLoginBtn?.addEventListener("click", () => {
    setAuthTab("login");
  });

  sendResetCodeBtn?.addEventListener("click", async () => {
    const emailInput = resetForm?.querySelector("input[name='email']");
    const email = emailInput?.value.trim() || "";
    if (!email) {
      if (authMessage) authMessage.textContent = "Enter your email to get a reset code.";
      emailInput?.focus();
      return;
    }

    if (sendResetCodeBtn) {
      sendResetCodeBtn.disabled = true;
      sendResetCodeBtn.textContent = "Sending...";
    }

    try {
      const response = await fetchServiceJson("/api/auth/customer/reset/request", {
        method: "POST",
        body: { email }
      });
      resetCodeRequested = true;
      if (resetCompletionFields) resetCompletionFields.hidden = false;
      if (resetCodeInput) resetCodeInput.disabled = false;
      if (resetNewPasswordInput) resetNewPasswordInput.disabled = false;
      if (authMessage) {
        authMessage.textContent = response?.resetCode
          ? `Reset code sent. Demo code: ${response.resetCode}`
          : "Reset code sent. Check your email.";
      }
      resetCodeInput?.focus();
    } catch (err) {
      if (authMessage) authMessage.textContent = err?.message || "Could not send reset code.";
    } finally {
      if (sendResetCodeBtn) {
        sendResetCodeBtn.disabled = false;
        sendResetCodeBtn.textContent = "Send Code";
      }
    }
  });

  loginForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const email = formData.get("email")?.toString().trim() || "";
    const password = formData.get("password")?.toString().trim() || "";
    fetchServiceJson("/api/auth/customer/login", {
      method: "POST",
      body: { email, password }
    })
      .then((response) => {
        const user = response?.user;
        const saved = storeCustomerRecord(user || { email }, response?.token);
        updateUserBadge(saved);
        if (authMessage) authMessage.textContent = "Login successful.";
        closeAuthModal();
        openProfileModal();
        loginForm.reset();
        renderCustomerRequests();
      })
      .catch((err) => {
        if (authMessage) authMessage.textContent = err?.message || "Login failed. Check email/password.";
      });
  });

  registerForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(registerForm);
    const name = formData.get("name")?.toString().trim() || "";
    const email = formData.get("email")?.toString().trim() || "";
    const password = formData.get("password")?.toString().trim() || "";
    fetchServiceJson("/api/auth/customer/register", {
      method: "POST",
      body: {
        full_name: name,
        email,
        password
      }
    })
      .then((response) => {
        const user = response?.user;
        const saved = storeCustomerRecord(user || { name, email }, response?.token);
        updateUserBadge(saved);
        if (authMessage) authMessage.textContent = "Registration successful.";
        closeAuthModal();
        openProfileModal();
        registerForm.reset();
      })
      .catch((err) => {
        if (authMessage) authMessage.textContent = err?.message || "Registration failed. Try another email.";
      });
  });

  resetForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!resetCodeRequested) {
      if (authMessage) authMessage.textContent = "First send a reset code.";
      return;
    }

    const formData = new FormData(resetForm);
    const email = formData.get("email")?.toString().trim() || "";
    const resetCode = formData.get("resetCode")?.toString().trim() || "";
    const newPassword = formData.get("newPassword")?.toString().trim() || "";

    if (!email || !resetCode || !newPassword) {
      if (authMessage) authMessage.textContent = "Enter code and new password to continue.";
      return;
    }

    try {
      await fetchServiceJson("/api/auth/customer/reset/confirm", {
        method: "POST",
        body: {
          email,
          resetCode,
          newPassword
        }
      });
      resetForm.reset();
      resetCodeRequested = false;
      if (resetCompletionFields) resetCompletionFields.hidden = true;
      setAuthTab("login");
      if (authMessage) authMessage.textContent = "Password updated successfully. Please login.";
    } catch (err) {
      if (authMessage) authMessage.textContent = err?.message || "Reset failed. Check the code and try again.";
    }
  });

  profileLogoutBtn?.addEventListener("click", () => {
    localStorage.removeItem(storageKeys.customer);
    updateUserBadge(null);
    closeProfileModal();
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

(function initializeCustomerPage() {
  if (document.body.dataset.page !== "customer") return;
  initCustomer();
  setActiveNavLink();
  applyRevealAnimations();
})();




