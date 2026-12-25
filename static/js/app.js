/**
 * TeamPulse – Team Availability Tracker
 * Frontend controller enforcing server-as-source-of-truth updates.
 *
 * Flow on toggle:
 *   User click -> save original state -> disable toggle + show spinner
 *   -> PATCH /members/<id> -> wait for Flask/SQLite confirmation
 *   -> only on confirmed success: update card, counts, and percentage
 *   -> on failure: restore original toggle & card state, keep counts unchanged, show error toast
 */

(() => {
  "use strict";

  const API_BASE = "/members";

  // Map member names to local high-res avatar portraits in /static/images/
  const AVATAR_MAP = {
    rithika: "/static/images/rithika.png",
    nishalini: "/static/images/nishalini.png",
    shalini: "/static/images/shalini.png",
    blesswin: "/static/images/blesswin.png",
    john: "https://randomuser.me/api/portraits/men/32.jpg",
    priya: "https://randomuser.me/api/portraits/women/44.jpg",
    arun: "/static/images/arun.png",
    divya: "https://randomuser.me/api/portraits/women/68.jpg",
  };

  // Fallback gradient palettes for generated initials avatars
  const INITIALS_GRADIENTS = [
    "linear-gradient(135deg, #4f46e5, #7c3aed)",
    "linear-gradient(135deg, #2563eb, #4f46e5)",
    "linear-gradient(135deg, #7c3aed, #a855f7)",
    "linear-gradient(135deg, #0ea5e9, #2563eb)",
    "linear-gradient(135deg, #4338ca, #6366f1)",
    "linear-gradient(135deg, #6d28d9, #ec4899)",
  ];

  // Application state sourced from Flask/SQLite
  const state = {
    members: [],
    filter: "all", // "all" | "available" | "unavailable"
    searchQuery: "",
    updatingIds: new Set(),
  };

  // Cached DOM references
  const dom = {
    membersGrid: document.getElementById("membersGrid"),
    searchInput: document.getElementById("searchInput"),
    searchClearBtn: document.getElementById("searchClearBtn"),
    filterBtns: Array.from(document.querySelectorAll(".filter-btn")),
    emptyState: document.getElementById("emptyState"),
    clearFiltersBtn: document.getElementById("clearFiltersBtn"),
    loadError: document.getElementById("loadError"),
    loadErrorText: document.getElementById("loadErrorText"),
    retryLoadBtn: document.getElementById("retryLoadBtn"),
    refreshBtn: document.getElementById("refreshBtn"),
    mobileRefreshBtn: document.getElementById("mobileRefreshBtn"),
    refreshIcon: document.getElementById("refreshIcon"),
    syncStatus: document.getElementById("syncStatus"),
    syncText: document.getElementById("syncText"),
    statTotal: document.getElementById("statTotal"),
    statAvailable: document.getElementById("statAvailable"),
    statUnavailable: document.getElementById("statUnavailable"),
    statRate: document.getElementById("statRate"),
    statProgressFill: document.getElementById("statProgressFill"),
    navAvailableSummary: document.getElementById("navAvailableSummary"),
    heroAvailableCount: document.getElementById("heroAvailableCount"),
    heroAvailabilityRate: document.getElementById("heroAvailabilityRate"),
    heroProgressFill: document.getElementById("heroProgressFill"),
    countAll: document.getElementById("countAll"),
    countAvailable: document.getElementById("countAvailable"),
    countUnavailable: document.getElementById("countUnavailable"),
    toastContainer: document.getElementById("toastContainer"),
    heroIllustration: document.getElementById("heroIllustration"),
    heroFallback: document.getElementById("heroFallback"),
    mobileMenuBtn: document.getElementById("mobileMenuBtn"),
    mobileDrawer: document.getElementById("mobileDrawer"),
  };

  /* ------------------------------------------------------------------------
     Helper utilities
     ------------------------------------------------------------------------ */
  function getInitials(name) {
    const parts = String(name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (
      parts[0].charAt(0) + parts[parts.length - 1].charAt(0)
    ).toUpperCase();
  }

  function getAvatarUrl(name) {
    const key = String(name || "").trim().toLowerCase();
    return AVATAR_MAP[key] || "";
  }

  function getInitialsGradient(id) {
    const index = Math.abs(Number(id) || 0) % INITIALS_GRADIENTS.length;
    return INITIALS_GRADIENTS[index];
  }

  function formatPercentage(availableCount, totalCount) {
    if (totalCount === 0) return "0%";
    const pct = (availableCount / totalCount) * 100;
    return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
  }

  function setSyncState(mode, text) {
    dom.syncStatus.classList.remove("is-connected", "is-error");
    if (mode === "connected") {
      dom.syncStatus.classList.add("is-connected");
    } else if (mode === "error") {
      dom.syncStatus.classList.add("is-error");
    }
    dom.syncText.textContent = text;
  }

  function animateStatBump(el) {
    el.classList.remove("bump");
    // Trigger reflow to restart subtle bump animation
    void el.offsetWidth;
    el.classList.add("bump");
  }

  /* ------------------------------------------------------------------------
     Toast Notification System
     ------------------------------------------------------------------------ */
  function showToast(message, type = "info", duration = 3500) {
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.setAttribute("role", type === "error" ? "alert" : "status");

    const iconWrap = document.createElement("span");
    iconWrap.className = "toast-icon";
    iconWrap.setAttribute("aria-hidden", "true");

    if (type === "info") {
      const spinner = document.createElement("span");
      spinner.className = "toast-spinner";
      iconWrap.appendChild(spinner);
    } else if (type === "success") {
      iconWrap.textContent = "✅";
    } else {
      iconWrap.textContent = "❌";
    }

    const msgEl = document.createElement("span");
    msgEl.className = "toast-message";
    msgEl.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close";
    closeBtn.setAttribute("aria-label", "Dismiss notification");
    closeBtn.innerHTML = "&times;";

    toast.append(iconWrap, msgEl, closeBtn);
    dom.toastContainer.appendChild(toast);

    let removed = false;
    let timer = null;

    function dismiss() {
      if (removed) return;
      removed = true;
      if (timer) window.clearTimeout(timer);
      toast.classList.add("is-leaving");
      window.setTimeout(() => toast.remove(), 240);
    }

    closeBtn.addEventListener("click", dismiss);

    if (duration > 0) {
      timer = window.setTimeout(dismiss, duration);
    }

    return dismiss;
  }

  /* ------------------------------------------------------------------------
     Statistics & Dynamic Counters
     ------------------------------------------------------------------------ */
  function updateStatistics(animateChanges = false) {
    const total = state.members.length;
    const available = state.members.filter((m) => m.available).length;
    const unavailable = total - available;
    const rateLabel = formatPercentage(available, total);
    const rateNumeric = total > 0 ? (available / total) * 100 : 0;

    const prevTotal = dom.statTotal.textContent;
    const prevAvailable = dom.statAvailable.textContent;
    const prevUnavailable = dom.statUnavailable.textContent;
    const prevRate = dom.statRate.textContent;

    dom.statTotal.textContent = String(total);
    dom.statAvailable.textContent = String(available);
    dom.statUnavailable.textContent = String(unavailable);
    dom.statRate.textContent = rateLabel;

    if (animateChanges) {
      if (prevTotal !== String(total)) animateStatBump(dom.statTotal);
      if (prevAvailable !== String(available)) animateStatBump(dom.statAvailable);
      if (prevUnavailable !== String(unavailable)) animateStatBump(dom.statUnavailable);
      if (prevRate !== rateLabel) animateStatBump(dom.statRate);
    }

    const widthStyle = `${rateNumeric.toFixed(1)}%`;
    dom.statProgressFill.style.width = widthStyle;
    dom.heroProgressFill.style.width = widthStyle;

    const summaryText = `${available} / ${total} Members Available`;
    dom.navAvailableSummary.textContent = summaryText;
    dom.heroAvailableCount.textContent = summaryText;
    dom.heroAvailabilityRate.textContent = `${rateLabel} Availability`;

    dom.countAll.textContent = String(total);
    dom.countAvailable.textContent = String(available);
    dom.countUnavailable.textContent = String(unavailable);
  }

  /* ------------------------------------------------------------------------
     Card Rendering & Avatar Fallback
     ------------------------------------------------------------------------ */
  function createAvatarElement(member) {
    const wrap = document.createElement("div");
    wrap.className = "avatar-wrap";

    const initialsEl = document.createElement("div");
    initialsEl.className = "avatar-initials";
    initialsEl.textContent = getInitials(member.name);
    if (!member.available) {
      initialsEl.style.background = "";
    } else {
      initialsEl.style.background = getInitialsGradient(member.id);
    }
    initialsEl.setAttribute("aria-hidden", "true");

    const imgUrl = getAvatarUrl(member.name);
    if (imgUrl) {
      const img = document.createElement("img");
      img.className = "member-avatar";
      img.src = imgUrl;
      img.alt = `${member.name} – ${member.role}`;
      img.loading = "lazy";
      initialsEl.hidden = true;

      // Automatic initials fallback if profile image fails to load
      img.addEventListener("error", () => {
        img.hidden = true;
        initialsEl.hidden = false;
      });

      wrap.appendChild(img);
    }

    wrap.appendChild(initialsEl);

    const dot = document.createElement("span");
    dot.className = "avatar-status-dot";
    dot.setAttribute("aria-hidden", "true");
    wrap.appendChild(dot);

    return wrap;
  }

  function applyCardVisualState(card, member, isUpdating) {
    card.classList.toggle("is-available", member.available);
    card.classList.toggle("is-unavailable", !member.available);
    card.classList.toggle("is-updating", isUpdating);

    const badgeText = card.querySelector(".status-label");
    if (badgeText) {
      badgeText.textContent = member.available ? "Available" : "Unavailable";
    }

    const input = card.querySelector(".toggle-input");
    const switchLabel = card.querySelector(".toggle-switch");
    const toggleText = card.querySelector(".toggle-text");
    const toggleCaption = card.querySelector(".toggle-caption");
    const initialsEl = card.querySelector(".avatar-initials");

    if (input) {
      input.checked = member.available;
      input.disabled = isUpdating;
      input.setAttribute(
        "aria-label",
        `Toggle availability for ${member.name}`
      );
      input.setAttribute("aria-busy", String(isUpdating));
    }

    if (switchLabel) {
      switchLabel.classList.toggle("is-disabled", isUpdating);
    }

    if (toggleText) {
      toggleText.textContent = member.available ? "ON" : "OFF";
    }

    if (toggleCaption) {
      toggleCaption.textContent = isUpdating
        ? "Updating..."
        : member.available
        ? "Ready to collaborate"
        : "Currently away";
    }

    if (initialsEl) {
      initialsEl.style.background = member.available
        ? getInitialsGradient(member.id)
        : "";
    }
  }

  function createMemberCard(member, index) {
    const card = document.createElement("article");
    card.className = `member-card ${
      member.available ? "is-available" : "is-unavailable"
    }`;
    card.dataset.memberId = String(member.id);
    card.style.animationDelay = `${Math.min(index * 40, 280)}ms`;

    // Top section: avatar, name, role, status badge
    const top = document.createElement("div");
    top.className = "member-card-top";

    const avatar = createAvatarElement(member);

    const info = document.createElement("div");
    info.className = "member-info";

    const nameEl = document.createElement("h3");
    nameEl.className = "member-name";
    nameEl.textContent = member.name;

    const roleEl = document.createElement("p");
    roleEl.className = "member-role";
    roleEl.textContent = member.role;

    info.append(nameEl, roleEl);

    const badge = document.createElement("span");
    badge.className = "status-badge";

    const statusDot = document.createElement("span");
    statusDot.className = "status-dot";
    statusDot.setAttribute("aria-hidden", "true");

    const statusLabel = document.createElement("span");
    statusLabel.className = "status-label";
    statusLabel.textContent = member.available ? "Available" : "Unavailable";

    badge.append(statusDot, statusLabel);
    top.append(avatar, info, badge);

    // Footer section: status hint + spinner + animated toggle
    const footer = document.createElement("div");
    footer.className = "member-card-footer";

    const caption = document.createElement("span");
    caption.className = "toggle-caption";

    const control = document.createElement("div");
    control.className = "toggle-control";

    const spinner = document.createElement("span");
    spinner.className = "toggle-spinner";
    spinner.setAttribute("aria-hidden", "true");

    const switchLabel = document.createElement("label");
    switchLabel.className = "toggle-switch";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "toggle-input";
    input.checked = member.available;

    const track = document.createElement("span");
    track.className = "toggle-track";

    const text = document.createElement("span");
    text.className = "toggle-text";
    text.textContent = member.available ? "ON" : "OFF";

    const thumb = document.createElement("span");
    thumb.className = "toggle-thumb";

    track.append(text, thumb);
    switchLabel.append(input, track);
    control.append(spinner, switchLabel);
    footer.append(caption, control);

    card.append(top, footer);

    applyCardVisualState(card, member, state.updatingIds.has(member.id));

    // Strict server-verified toggle handler
    input.addEventListener("change", () => {
      handleToggleAvailability(member.id, card, input);
    });

    return card;
  }

  function getFilteredMembers() {
    const query = state.searchQuery.trim().toLowerCase();
    return state.members.filter((member) => {
      const matchesFilter =
        state.filter === "all" ||
        (state.filter === "available" && member.available) ||
        (state.filter === "unavailable" && !member.available);

      if (!matchesFilter) return false;
      if (!query) return true;

      return (
        member.name.toLowerCase().includes(query) ||
        member.role.toLowerCase().includes(query)
      );
    });
  }

  function renderMembers() {
    const filtered = getFilteredMembers();
    dom.membersGrid.innerHTML = "";

    if (state.members.length === 0) {
      dom.emptyState.hidden = true;
      return;
    }

    if (filtered.length === 0) {
      dom.emptyState.hidden = false;
      return;
    }

    dom.emptyState.hidden = true;
    const fragment = document.createDocumentFragment();
    filtered.forEach((member, idx) => {
      fragment.appendChild(createMemberCard(member, idx));
    });
    dom.membersGrid.appendChild(fragment);
  }

  /* ------------------------------------------------------------------------
     API Calls (GET /members & PATCH /members/<id>)
     ------------------------------------------------------------------------ */
  async function loadMembers({ showRefreshFeedback = false } = {}) {
    dom.loadError.hidden = true;
    dom.refreshIcon.classList.add("spin");
    setSyncState("loading", "Syncing...");

    try {
      const response = await fetch(API_BASE, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });

      let data = null;
      try {
        data = await response.json();
      } catch (_parseErr) {
        throw new Error("Invalid server response received.");
      }

      if (!response.ok || !data || data.success !== true || !Array.isArray(data.members)) {
        const message = (data && data.error) || "Failed to load team members.";
        throw new Error(message);
      }

      state.members = data.members.map((m) => ({
        id: Number(m.id),
        name: String(m.name),
        role: String(m.role),
        available: Boolean(m.available),
      }));

      updateStatistics(false);
      renderMembers();
      setSyncState("connected", "Synced with SQLite");

      if (showRefreshFeedback) {
        showToast("Availability synced from server.", "success", 2400);
      }
    } catch (error) {
      console.error("Failed to fetch members:", error);
      setSyncState("error", "Offline / Sync error");
      if (state.members.length === 0) {
        dom.membersGrid.innerHTML = "";
        dom.loadErrorText.textContent =
          error.message || "Could not connect to the Flask server.";
        dom.loadError.hidden = false;
      } else {
        showToast("Failed to refresh team members. Please try again.", "error");
      }
    } finally {
      dom.refreshIcon.classList.remove("spin");
    }
  }

  /**
   * Handle toggle click strictly using the server response as source of truth.
   */
  async function handleToggleAvailability(memberId, card, input) {
    // Prevent duplicate concurrent requests for the same member
    if (state.updatingIds.has(memberId)) {
      return;
    }

    const memberIndex = state.members.findIndex((m) => m.id === memberId);
    if (memberIndex === -1) {
      showToast("Failed to update availability. Please try again.", "error");
      return;
    }

    // 1. Store original persisted state from local server-synced cache
    const originalMember = state.members[memberIndex];
    const originalState = Boolean(originalMember.available);
    const desiredState = !originalState;

    // 2. Keep checkbox & card reflecting ORIGINAL state until server confirms
    input.checked = originalState;
    state.updatingIds.add(memberId);
    applyCardVisualState(card, originalMember, true);

    // 3. Show loading indicator & toast
    const dismissLoadingToast = showToast("Updating availability...", "info", 0);

    try {
      // 4. Send PATCH request to Flask backend
      const response = await fetch(`${API_BASE}/${memberId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ available: desiredState }),
      });

      let data = null;
      try {
        data = await response.json();
      } catch (_parseErr) {
        throw new Error("Invalid JSON response from server.");
      }

      if (
        !response.ok ||
        !data ||
        data.success !== true ||
        !data.member ||
        typeof data.member.available !== "boolean"
      ) {
        throw new Error(
          (data && data.error) || "Server rejected availability update."
        );
      }

      // 5. Only AFTER server confirms success, commit the returned record
      const confirmedMember = {
        id: Number(data.member.id),
        name: String(data.member.name),
        role: String(data.member.role),
        available: data.member.available,
      };
      state.members[memberIndex] = confirmedMember;
      state.updatingIds.delete(memberId);

      // Update card visuals and re-apply filters / stats dynamically
      applyCardVisualState(card, confirmedMember, false);
      updateStatistics(true);
      if (state.filter !== "all") {
        renderMembers();
      }
      setSyncState("connected", "Synced with SQLite");

      dismissLoadingToast();
      showToast("Availability updated successfully.", "success", 3200);
    } catch (error) {
      // 6. FAILURE: restore exact previous state, leave counts untouched, show error toast
      console.error(`PATCH /members/${memberId} failed:`, error);
      state.updatingIds.delete(memberId);

      applyCardVisualState(card, originalMember, false);
      input.checked = originalState;
      setSyncState("error", "Last update failed");

      dismissLoadingToast();
      showToast(
        "Failed to update availability. Please try again.",
        "error",
        4200
      );
    }
  }

  /* ------------------------------------------------------------------------
     Event Listeners
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Search input
    dom.searchInput.addEventListener("input", () => {
      state.searchQuery = dom.searchInput.value;
      dom.searchClearBtn.hidden = state.searchQuery.length === 0;
      renderMembers();
    });

    dom.searchClearBtn.addEventListener("click", () => {
      dom.searchInput.value = "";
      state.searchQuery = "";
      dom.searchClearBtn.hidden = true;
      dom.searchInput.focus();
      renderMembers();
    });

    // Filter buttons
    dom.filterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextFilter = btn.dataset.filter || "all";
        state.filter = nextFilter;

        dom.filterBtns.forEach((other) => {
          const isActive = other === btn;
          other.classList.toggle("active", isActive);
          other.setAttribute("aria-pressed", String(isActive));
        });

        renderMembers();
      });
    });

    // Clear all filters button in empty state
    dom.clearFiltersBtn.addEventListener("click", () => {
      state.searchQuery = "";
      state.filter = "all";
      dom.searchInput.value = "";
      dom.searchClearBtn.hidden = true;

      dom.filterBtns.forEach((btn) => {
        const isAll = btn.dataset.filter === "all";
        btn.classList.toggle("active", isAll);
        btn.setAttribute("aria-pressed", String(isAll));
      });

      renderMembers();
    });

    // Refresh & Retry buttons
    dom.refreshBtn.addEventListener("click", () => {
      loadMembers({ showRefreshFeedback: true });
    });

    dom.mobileRefreshBtn.addEventListener("click", () => {
      closeMobileDrawer();
      loadMembers({ showRefreshFeedback: true });
    });

    dom.retryLoadBtn.addEventListener("click", () => {
      loadMembers({ showRefreshFeedback: false });
    });

    // Hero illustration fallback
    if (dom.heroIllustration && dom.heroFallback) {
      dom.heroIllustration.addEventListener("error", () => {
        dom.heroIllustration.hidden = true;
        dom.heroFallback.hidden = false;
      });
    }

    // Mobile drawer menu
    if (dom.mobileMenuBtn && dom.mobileDrawer) {
      dom.mobileMenuBtn.addEventListener("click", () => {
        const isHidden = dom.mobileDrawer.hidden;
        dom.mobileDrawer.hidden = !isHidden;
        dom.mobileMenuBtn.setAttribute("aria-expanded", String(isHidden));
      });

      dom.mobileDrawer.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", closeMobileDrawer);
      });
    }
  }

  function closeMobileDrawer() {
    if (dom.mobileDrawer && dom.mobileMenuBtn) {
      dom.mobileDrawer.hidden = true;
      dom.mobileMenuBtn.setAttribute("aria-expanded", "false");
    }
  }

  /* ------------------------------------------------------------------------
     Bootstrap
     ------------------------------------------------------------------------ */
  function init() {
    bindEvents();
    loadMembers();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
