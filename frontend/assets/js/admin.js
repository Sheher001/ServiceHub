const adminDataCache = {
  providers: [],
  requests: []
};

async function fetchAdminProviders() {
  try {
    const rows = await fetchServiceJson("/api/service/providers");
    return Array.isArray(rows) ? rows.map((provider) => normalizeProviderFromApi(provider)) : [];
  } catch {
    return [];
  }
}

async function fetchAdminRequests() {
  try {
    const rows = await fetchServiceJson("/api/service/requests");
    return Array.isArray(rows) ? rows.map((request) => normalizeRequestFromApi(request)) : [];
  } catch {
    return [];
  }
}

async function loadAdminData() {
  const [providers, requests] = await Promise.all([fetchAdminProviders(), fetchAdminRequests()]);
  adminDataCache.providers = providers;
  adminDataCache.requests = requests;
  return { providers, requests };
}

async function refreshAdminDashboard(session = readAdminSession()) {
  const data = await loadAdminData();
  renderAdmin(session, data);
}
function initAdmin() {
  const authPanel = document.getElementById("adminAuthPanel");
  const dashboard = document.getElementById("adminDashboard");
  const loginForm = document.getElementById("adminLoginForm");
  const otpPanel = document.getElementById("adminOtpPanel");
  const otpForm = document.getElementById("adminOtpForm");
  const resendOtpBtn = document.getElementById("adminResendOtpBtn");
  const resetToggleBtn = document.getElementById("adminResetToggleBtn");
  const resetPanel = document.getElementById("adminResetPanel");
  const resetForm = document.getElementById("adminResetForm");
  const sendResetCodeBtn = document.getElementById("adminSendResetCodeBtn");
  const resetMessage = document.getElementById("adminResetMessage");
  const trendMonthFilter = document.getElementById("adminTrendMonthFilter");
  const trendSearch = document.getElementById("adminTrendSearch");
  const sideMenu = document.getElementById("adminSideMenu");
  const menuButtons = Array.from(document.querySelectorAll(".admin-menu-btn"));
  const dashboardSections = Array.from(document.querySelectorAll("[data-admin-section]"));
  const message = document.getElementById("adminLoginMessage");
  const showPassword = document.getElementById("adminShowPassword");
  const passwordInput = document.getElementById("adminPasswordInput");
  const logoutBtn = document.getElementById("adminLogoutBtn");
  const headerNote = document.getElementById("adminHeaderNote");
  const appointmentsRefreshBtn = document.getElementById("adminAppointmentsRefresh");
  const queryParams = new URLSearchParams(window.location.search);
  let pendingOtpChallenge = null;

  const setLoginMessage = (text, color = "#157c49") => {
    if (!message) return;
    message.textContent = text;
    message.style.color = color;
  };

  const setResetMessage = (text, color = "#157c49") => {
    if (!resetMessage) return;
    resetMessage.textContent = text;
    resetMessage.style.color = color;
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
  toggleAdminView(isAuthenticated, currentSession);
  if (isAuthenticated) {
    const targetSection = getAdminSectionFromUrl() || sessionStorage.getItem(adminSelectedSectionKey) || "command";
    setAdminSectionView(targetSection, { scroll: false });
  }
  if (!isAuthenticated) {
    const errorMessage = queryParams.get("error");
    const successMessage = queryParams.get("success");
    if (errorMessage) {
      setLoginMessage(errorMessage, "#c62828");
    } else if (successMessage) {
      setLoginMessage(successMessage, "#157c49");
    }
  }
  showPassword?.addEventListener("change", () => {
    if (!passwordInput) return;
    passwordInput.type = showPassword.checked ? "text" : "password";
  });

  loginForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const username = formData.get("username")?.toString().trim().toLowerCase() || "";
    const password = formData.get("password")?.toString().trim() || "";
    const rememberSession = formData.get("rememberSession") === "on";
    if (!username || !password) {
      setLoginMessage("Username/email and password are required.", "#c62828");
      return;
    }

    adminLogin({ username, password })
      .then((response) => {
        if (!response?.requiresOtp) {
          setLoginMessage("Login response invalid. Please try again.", "#c62828");
          return;
        }

        pendingOtpChallenge = {
          challengeId: response.challengeId,
          username: response.admin?.username || username,
          role: response.admin?.role || "staff",
          rememberSession
        };
        if (otpPanel) otpPanel.hidden = false;
        otpForm?.reset();
        const otpNote = response.otp
          ? ` OTP: ${response.otp} (valid for 5 minutes).`
          : " OTP sent to your email/SMS.";
        setLoginMessage(`Password verified.${otpNote}`, "#0d4e96");
        appendAdminActivity({
          actor: pendingOtpChallenge.username,
          role: pendingOtpChallenge.role,
          action: "OTP Sent",
          details: "Primary credentials verified; OTP challenge issued."
        });
      })
      .catch((err) => {
        setLoginMessage(err?.message || "Login failed. Please try again.", "#c62828");
        appendAdminActivity({
          actor: username || "unknown",
          role: "staff",
          action: "Failed Login",
          details: "Username/password validation failed."
        });
      });
  });

  otpForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!pendingOtpChallenge) {
      setLoginMessage("No OTP challenge found. Please login again.", "#c62828");
      return;
    }

    const formData = new FormData(otpForm);
    const enteredOtp = formData.get("otp")?.toString().trim() || "";
    adminVerifyOtp({ challengeId: pendingOtpChallenge.challengeId, otp: enteredOtp })
      .then((response) => {
        const session = {
          authenticated: true,
          username: response?.admin?.username || pendingOtpChallenge.username,
          role: response?.admin?.role || pendingOtpChallenge.role,
          loginAt: new Date().toISOString(),
          token: response?.token || ""
        };
        setAdminSession(session, pendingOtpChallenge.rememberSession);
        appendAdminActivity({
          actor: session.username,
          role: session.role,
          action: "Login Success",
          details: "2FA login completed successfully."
        });

        setLoginMessage(`Login successful as ${session.username} (${formatRoleLabel(session.role)}).`, "#157c49");
        pendingOtpChallenge = null;
        if (otpPanel) otpPanel.hidden = true;
        loginForm?.reset();
        otpForm?.reset();
        if (passwordInput) passwordInput.type = "password";
        toggleAdminView(true, session);
        const targetSection = getAdminSectionFromUrl() || sessionStorage.getItem(adminSelectedSectionKey) || "command";
        setAdminSectionView(targetSection, { scroll: false });
        refreshAdminDashboard(session);
      })
      .catch((err) => {
        setLoginMessage(err?.message || "Invalid OTP. Please try again.", "#c62828");
        appendAdminActivity({
          actor: pendingOtpChallenge.username,
          role: pendingOtpChallenge.role,
          action: "Invalid OTP",
          details: "OTP verification failed."
        });
      });
  });

  resendOtpBtn?.addEventListener("click", () => {
    setLoginMessage("OTP resend requires a fresh login. Please submit username and password again.", "#0d4e96");
  });

  resetToggleBtn?.addEventListener("click", () => {
    if (!resetPanel) return;
    resetPanel.hidden = !resetPanel.hidden;
    if (!resetPanel.hidden) {
      setResetMessage("Use 'Send Reset Code' first, then update your password.", "#0d4e96");
    }
  });

  sendResetCodeBtn?.addEventListener("click", () => {
    if (!resetForm) return;
    const formData = new FormData(resetForm);
    const username = formData.get("username")?.toString().trim().toLowerCase() || "";
    if (!username) {
      setResetMessage("Please enter your username/email.", "#c62828");
      return;
    }

    adminResetRequest({ username })
      .then((response) => {
        const codeText = response?.resetCode ? ` Code: ${response.resetCode}` : "";
        setResetMessage(`Reset code issued.${codeText} (valid for 10 minutes).`, "#0d4e96");
        appendAdminActivity({
          actor: username,
          role: "staff",
          action: "Password Reset Code",
          details: "Password reset code requested."
        });
      })
      .catch((err) => {
        setResetMessage(err?.message || "Failed to generate reset code.", "#c62828");
      });
  });

  resetForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(resetForm);
    const username = formData.get("username")?.toString().trim().toLowerCase() || "";
    const resetCode = formData.get("resetCode")?.toString().trim() || "";
    const newPassword = formData.get("newPassword")?.toString().trim() || "";
    if (newPassword.length < 6) {
      setResetMessage("New password must be at least 6 characters.", "#c62828");
      return;
    }

    adminResetConfirm({ username, resetCode, newPassword })
      .then(() => {
        setResetMessage("Password updated successfully. You can login with your new password.", "#157c49");
        appendAdminActivity({
          actor: username,
          role: "staff",
          action: "Password Reset Complete",
          details: "Admin password changed via reset flow."
        });
        resetForm.reset();
      })
      .catch((err) => {
        setResetMessage(err?.message || "Reset failed. Please try again.", "#c62828");
      });
  });

  logoutBtn?.addEventListener("click", () => {
    const activeSession = readAdminSession();
    if (activeSession?.authenticated) {
      appendAdminActivity({
        actor: activeSession.username,
        role: activeSession.role,
        action: "Logout",
        details: "Admin logged out from dashboard."
      });
    }
    setAdminSession(null);
    setLoginMessage("You have logged out successfully.", "#157c49");
    if (loginForm) loginForm.reset();
    if (otpForm) otpForm.reset();
    if (passwordInput) passwordInput.type = "password";
    if (otpPanel) otpPanel.hidden = true;
    pendingOtpChallenge = null;
    toggleAdminView(false);
    sessionStorage.removeItem(adminSelectedSectionKey);
    setAdminSectionView("access");
  });

  if (!window.__serviceHubAdminResizeBound) {
    window.addEventListener("resize", () => {
      if (document.body.dataset.page === "admin" && readAdminSession()?.authenticated) {
        renderAdminPerformanceChart(adminDataCache.requests);
        const cachedTrend = adminOverviewCache?.data?.trendPoints || null;
        renderOverviewTrendChart(adminDataCache.requests, cachedTrend);
      }
    });
    window.__serviceHubAdminResizeBound = true;
  }

  trendMonthFilter?.addEventListener("change", () => {
    if (readAdminSession()?.authenticated) {
      const requests = adminDataCache.requests;
      renderOverviewTrendChart(requests);
      refreshAdminOverviewFromApi(buildLocalOverviewContext(requests), { force: true });
    }
  });

  trendSearch?.addEventListener("input", () => {
    if (readAdminSession()?.authenticated) {
      const requests = adminDataCache.requests;
      renderOverviewTrendChart(requests);
      refreshAdminOverviewFromApi(buildLocalOverviewContext(requests), { force: true });
    }
  });

  appointmentsRefreshBtn?.addEventListener("click", () => {
    if (readAdminSession()?.authenticated) {
      refreshAdminDashboard(readAdminSession());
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

  document.body.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;
    const currentAdmin = readAdminSession();
    if (!currentAdmin?.authenticated) return;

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
      clearAdminActivity()
        .then(() => {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Audit Log Cleared",
            details: "All admin activity records were cleared."
          });
          refreshAdminDashboard(readAdminSession());
        })
        .catch(() => {});
      return;
    }

    if (providerId && target.dataset.action === "toggle-provider") {
      if (!hasAdminPermission(currentAdmin, "manage_providers")) return;
      const provider = adminDataCache.providers.find((item) => item.id === providerId);
      if (!provider || !isProviderApproved(provider)) return;
      const nextActive = !provider.active;
      fetchServiceJson(`/api/service/providers/${providerId}`, {
        method: "PATCH",
        body: {
          active: nextActive,
          canServeCustomers: nextActive && isProviderApproved(provider)
        }
      })
        .then(() => {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Provider Status Updated",
            details: `${provider.name} marked as ${nextActive ? "Active" : "Inactive"}.`
          });
          refreshAdminDashboard(readAdminSession());
        })
        .catch(() => {
          // no-op
        });
    }

    if (providerId && target.dataset.action === "accept-provider") {
      if (!hasAdminPermission(currentAdmin, "manage_providers")) return;
      const provider = adminDataCache.providers.find((item) => item.id === providerId);
      if (!provider) return;
      const documentStatus =
        provider.documentStatus === "Need Reupload" ? "Verified" : (provider.documentStatus || "Verified");
      fetchServiceJson(`/api/service/providers/${providerId}`, {
        method: "PATCH",
        body: {
          active: true,
          canServeCustomers: true,
          verificationStatus: "Approved",
          documentStatus,
          onboardingStage: "Approved for Customer Bookings",
          adminRejectionReason: "Approved by admin"
        }
      })
        .then(() => {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Provider Accepted",
            details: `${provider.name} has been accepted and marked approved.`
          });
          refreshAdminDashboard(readAdminSession());
        })
        .catch(() => {});
      return;
    }

    if (providerId && target.dataset.action === "reject-provider") {
      if (!hasAdminPermission(currentAdmin, "manage_providers")) return;
      const provider = adminDataCache.providers.find((item) => item.id === providerId);
      if (!provider) return;
      const rejectionReason = window.prompt("Reject reason likhiye taaki service provider ko reason dikh sake:", provider.adminRejectionReason || "");
      if (rejectionReason === null) return;
      const cleanReason = rejectionReason.trim();
      if (!cleanReason) {
        window.alert("Reject karne ke liye reason dena zaroori hai.");
        return;
      }
      fetchServiceJson(`/api/service/providers/${providerId}`, {
        method: "PATCH",
        body: {
          active: false,
          canServeCustomers: false,
          verificationStatus: "Rejected",
          onboardingStage: "Rejected by Admin",
          adminRejectionReason: cleanReason
        }
      })
        .then(() => {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Provider Rejected",
            details: `${provider.name} rejected for onboarding. Reason: ${cleanReason}`
          });
          refreshAdminDashboard(readAdminSession());
        })
        .catch(() => {});
      return;
    }

    if (providerId && target.dataset.action === "check-provider-docs") {
      if (!hasAdminPermission(currentAdmin, "manage_providers")) return;
      const provider = adminDataCache.providers.find((item) => item.id === providerId);
      if (!provider) return;
      const currentDoc = getProviderDocumentStatus(provider);
      const nextDoc =
        currentDoc === "Pending Check" ? "Verified" : currentDoc === "Verified" ? "Need Reupload" : "Verified";
      const nextVerification =
        nextDoc === "Need Reupload" && getProviderVerificationStatus(provider) === "Approved"
          ? "Changes Required"
          : getProviderVerificationStatus(provider);
      const nextActive = nextDoc === "Verified" && nextVerification === "Approved";
      fetchServiceJson(`/api/service/providers/${providerId}`, {
        method: "PATCH",
        body: {
          documentStatus: nextDoc,
          verificationStatus: nextVerification,
          onboardingStage: nextDoc === "Need Reupload" ? "Reupload Documents" : provider.onboardingStage,
          adminRejectionReason: nextDoc === "Need Reupload"
            ? (provider.adminRejectionReason || "Documents need reupload.")
            : provider.adminRejectionReason,
          active: nextActive,
          canServeCustomers: nextActive
        }
      })
        .then(() => {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Document Check",
            details: `${provider.name} document status updated to ${nextDoc}.`
          });
          refreshAdminDashboard(readAdminSession());
        })
        .catch(() => {});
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

      const request = adminDataCache.requests.find((item) => item.id === requestId);
      if (!request) return;
      const previousStatus = request.status;
      const next = nextStatus[request.status] || "Pending";
      fetchServiceJson(`/api/service/requests/${requestId}`, {
        method: "PATCH",
        body: { status: next }
      })
        .then(() => {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Request Status Updated",
            details: `${request.category} for ${request.name}: ${previousStatus} -> ${next}.`
          });
          refreshAdminDashboard(readAdminSession());
        })
        .catch(() => {});
      return;
    }

    if (requestId && target.dataset.action === "accept-request") {
      if (!hasAdminPermission(currentAdmin, "manage_requests")) return;
      const request = adminDataCache.requests.find((item) => item.id === requestId);
      if (!request) return;
      const previousStatus = request.status;
      const next = request.status === "Completed" ? "Completed" : "In Progress";
      fetchServiceJson(`/api/service/requests/${requestId}`, {
        method: "PATCH",
        body: { status: next }
      })
        .then(() => {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Request Accepted",
            details: `${request.category} for ${request.name}: ${previousStatus} -> ${next}.`
          });
          refreshAdminDashboard(readAdminSession());
        })
        .catch(() => {});
      return;
    }

    if (requestId && target.dataset.action === "reject-request") {
      if (!hasAdminPermission(currentAdmin, "manage_requests")) return;
      const request = adminDataCache.requests.find((item) => item.id === requestId);
      if (!request) return;
      const previousStatus = request.status;
      fetchServiceJson(`/api/service/requests/${requestId}`, {
        method: "PATCH",
        body: { status: "Rejected" }
      })
        .then(() => {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Request Rejected",
            details: `${request.category} for ${request.name}: ${previousStatus} -> Rejected.`
          });
          refreshAdminDashboard(readAdminSession());
        })
        .catch(() => {});
      return;
    }

    if (target.dataset.action === "change-role") {
      if (!hasAdminPermission(currentAdmin, "manage_roles")) return;
      const targetUserId = target.dataset.targetUserId;
      if (!targetUserId) return;
      const roleSelect = document.querySelector(`[data-role-select-for="${targetUserId}"]`);
      if (!(roleSelect instanceof HTMLSelectElement)) return;
      const nextRole = roleSelect.value;
      if (!roleConfig[nextRole]) return;
      updateAdminRole(targetUserId, nextRole)
        .then(() => {
          appendAdminActivity({
            actor: currentAdmin.username,
            role: currentAdmin.role,
            action: "Role Updated",
            details: `Admin role changed to ${formatRoleLabel(nextRole)}.`
          });
          renderAdmin(readAdminSession());
        })
        .catch(() => {});
    }
  });
}

function renderAdmin(session = readAdminSession(), data = {}) {
  const providers = Array.isArray(data.providers)
    ? data.providers.map((provider) => normalizeProviderRecord(provider))
    : adminDataCache.providers.map((provider) => normalizeProviderRecord(provider));
  const requests = Array.isArray(data.requests) ? data.requests : adminDataCache.requests;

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
        const canToggleProvider = canManageProviders && isProviderApproved(provider);
        providerContainer.appendChild(
          createItem(`
            <span class="badge ${getAdminStatusBadgeClass(provider.active ? "Active" : "Inactive")}">${provider.active ? "Active" : "Inactive"}</span>
            <span class="badge ${getAdminStatusBadgeClass(verificationStatus)}">${verificationStatus}</span>
            <span class="badge ${getAdminStatusBadgeClass(documentStatus)}">Docs: ${documentStatus}</span>
            <h4>${provider.name}</h4>
            <p><strong>Category:</strong> ${provider.category}</p>
            <p><strong>Email:</strong> ${provider.email}</p>
            <p><strong>Phone:</strong> ${provider.phone}</p>
            <p><strong>Onboarding Stage:</strong> ${provider.onboardingStage}</p>
            <p><strong>Customer Access:</strong> ${canProviderServeCustomers(provider) ? "Enabled" : isProviderApproved(provider) ? "Approved but inactive" : "Locked"}</p>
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
              <button data-provider-id="${provider.id}" data-action="toggle-provider" ${canToggleProvider ? "" : "disabled"}>
                ${canToggleProvider ? (provider.active ? "Deactivate" : "Activate") : "Approval Required"}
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

  renderAdminAppointments(requests);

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

function renderAdminAppointments(requests = []) {
  const list = document.getElementById("adminAppointmentsList");
  const totalEl = document.getElementById("adminAppointmentsTotal");
  const pendingEl = document.getElementById("adminAppointmentsPending");
  const completedEl = document.getElementById("adminAppointmentsCompleted");
  if (!list) return;

  const normalized = requests.map((item) => normalizeRequestFromApi(item));
  const total = normalized.length;
  const pending = normalized.filter((item) => (item.status || "").toLowerCase() === "pending").length;
  const completed = normalized.filter((item) => (item.status || "").toLowerCase() === "completed").length;
  if (totalEl) totalEl.textContent = String(total);
  if (pendingEl) pendingEl.textContent = String(pending);
  if (completedEl) completedEl.textContent = String(completed);

  list.innerHTML = "";
  if (!normalized.length) {
    list.appendChild(createItem("<p>No appointments yet.</p>"));
    return;
  }

  normalized.slice(0, 12).forEach((request) => {
    list.appendChild(
      createItem(`
        <span class="badge ${getAdminStatusBadgeClass(request.status)}">${request.status}</span>
        <h4>${request.category}</h4>
        <p><strong>Customer:</strong> ${request.name || "Customer"} ${request.phone ? `(${request.phone})` : ""}</p>
        <p><strong>Date:</strong> ${formatDate(request.date || request.createdAt)}</p>
        <p><strong>Address:</strong> ${request.address || "Not shared"}</p>
        <p>${request.details || ""}</p>
        <div class="inline-actions">
          <button data-request-id="${request.id}" data-action="accept-request">Accept</button>
          <button class="danger-btn" data-request-id="${request.id}" data-action="reject-request">Reject</button>
          <button class="secondary-btn" data-request-id="${request.id}" data-action="advance-request">Mark Next Stage</button>
        </div>
      `)
    );
  });
}

function buildLocalOverviewContext(requestsInput = null) {
  const requests = Array.isArray(requestsInput) ? requestsInput : adminDataCache.requests;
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
  const activeProviders = providers
    .filter((provider) => provider.active)
    .map((provider) => ({
      name: provider.name || "Provider",
      category: provider.category || "Service",
      area: provider.area || "Location not set",
      source: "live"
    }));
  return activeProviders;
}

function renderAdminDemoStores(providers) {
  const container = document.getElementById("adminDemoStores");
  if (!container) return;

  const locations = getRealtimeLocations(providers);
    container.innerHTML = "";

  if (!locations.length) {
    container.appendChild(createItem("<p>No active provider locations yet.</p>"));
    return;
  }
  locations.slice(0, 6).forEach((store) => {
    const card = document.createElement("article");
    card.className = "admin-demo-store-card";
    const badge = document.createElement("span");
    badge.className = `badge ${getAdminStatusBadgeClass("Approved")}`;
    badge.textContent = "Live Store";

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

  let segments = [];
  if (Array.isArray(customSegments) && customSegments.length) {
    segments = customSegments.map((item, index) => ({
      name: item.name || `Segment ${index + 1}`,
      value: toNumber(item.value, 0),
      color: item.color || ["#2f86ff", "#f5b739", "#e14b63", "#6f7d92"][index % 4]
    }));
  } else if (totalUsers > 0) {
    segments = [{ name: "Direct", color: "#2f86ff", value: totalUsers }];
  }

  if (!segments.length) {
    donut.style.background = "conic-gradient(#d7e5f5 0deg 360deg)";
    legend.innerHTML = "<p>No browser data yet.</p>";
    return;
  }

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

async function renderAdminRoleMatrix(session) {
  const container = document.getElementById("adminRoleMatrix");
  if (!container) return;

  let users = [];
  try {
    const rows = await fetchAdminUsers();
    users = Array.isArray(rows) ? rows : [];
  } catch {
    users = [];
  }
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
      <h4>${user.username || user.full_name || "Admin"}</h4>
      <p><strong>Email:</strong> ${user.email || "N/A"}</p>
      <p><strong>Current Role:</strong> ${formatRoleLabel(user.role)}</p>
      <div class="admin-role-actions">
        <select data-role-select-for="${user.id}" ${canManageRoles ? "" : "disabled"}>
          ${options}
        </select>
        <button type="button" data-action="change-role" data-target-user-id="${user.id}" ${canManageRoles ? "" : "disabled"}>
          Update Role
        </button>
      </div>
    `;
    container.appendChild(item);
  });
}

async function renderAdminAuditLog() {
  const container = document.getElementById("adminAuditLog");
  const clearBtn = document.getElementById("adminClearAuditLogBtn");
  const session = readAdminSession();
  if (!container) return;

  if (clearBtn) {
    clearBtn.dataset.action = "clear-audit-log";
    clearBtn.disabled = !hasAdminPermission(session, "clear_logs");
  }

  let logs = [];
  try {
    const rows = await fetchAdminActivity(40);
    logs = Array.isArray(rows) ? rows : [];
  } catch {
    logs = [];
  }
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

(function initializeAdminPage() {
  if (document.body.dataset.page !== "admin") return;
  initAdmin();
  setActiveNavLink();
  applyRevealAnimations();
  if (readAdminSession()?.authenticated) {
    refreshAdminDashboard(readAdminSession());
  }
})();










