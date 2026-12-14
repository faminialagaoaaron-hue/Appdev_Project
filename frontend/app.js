const items = [
  { id: 1, title: "Blue stainless water bottle", category: "Bottles", location: "Library, 2nd floor", time: "2 hours ago", minutes: 120, emoji: "🧴", color: "#dceef1", posted: "Campus team", initials: "CT", suggested: true, description: "A blue insulated bottle turned in to the library desk. The owner can share a distinguishing detail with staff." },
  { id: 2, title: "Black wireless earbuds", category: "Electronics", location: "CCS Building, Room 204", time: "Today, 9:15 AM", minutes: 180, emoji: "🎧", color: "#eee9e1", posted: "A. Rivera", initials: "AR", suggested: false, description: "A small black earbuds case was found near the second-floor classroom hallway." },
  { id: 3, title: "Student ID card", category: "ID cards", location: "Main canteen", time: "Yesterday", minutes: 1440, emoji: "🪪", color: "#f7e7d9", posted: "Campus team", initials: "CT", suggested: true, description: "An ID card was turned in to the campus desk. The name and ID number are hidden for privacy." },
  { id: 4, title: "Canvas tote bag", category: "Bags", location: "Student plaza", time: "Yesterday", minutes: 1600, emoji: "👜", color: "#e7eadb", posted: "M. Santos", initials: "MS", suggested: false, description: "A cream canvas tote bag was found by the benches at the student plaza." },
  { id: 5, title: "Silver keyring with 3 keys", category: "Keys", location: "Gym entrance", time: "Mon, Nov 16", minutes: 2880, emoji: "🔑", color: "#f4e8ca", posted: "Campus team", initials: "CT", suggested: false, description: "Three keys on a silver ring were handed in at the gym entrance desk." },
  { id: 6, title: "Green lunch container", category: "Personal items", location: "Science Building, 1st floor", time: "Mon, Nov 16", minutes: 3100, emoji: "🍱", color: "#e1eee2", posted: "J. Cruz", initials: "JC", suggested: false, description: "A green lunch container was left near the first-floor student seating area." },
  { id: 7, title: "Folded black umbrella", category: "Personal items", location: "Admin Building lobby", time: "Sun, Nov 15", minutes: 4200, emoji: "☂️", color: "#e7e4f2", posted: "Campus team", initials: "CT", suggested: false, description: "A compact black umbrella was turned in to the administration lobby." },
  { id: 8, title: "Blue pencil pouch", category: "School supplies", location: "Library, 1st floor", time: "Sun, Nov 15", minutes: 4500, emoji: "🖊️", color: "#e0e9f6", posted: "K. Flores", initials: "KF", suggested: true, description: "A blue pencil pouch with several school supplies was found on a library table." }
];
items.forEach((item) => { item.itemCode = `FD-2026-${String(item.id).padStart(6, "0")}`; });
// Listings are loaded from the API; no fictitious inventory is shown in the live application.
items.length = 0;

const state = { view: "home", filter: "all", query: "", category: "All categories", saved: new Set(), reports: [], claims: [], serverItems: [], staffReports: [], staffClaims: [] };
const categories = ["All categories", "Bottles", "Electronics", "ID cards", "Bags", "Keys", "Personal items", "School supplies"];
const el = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const isSeparateLocalApi = ["localhost", "127.0.0.1"].includes(window.location.hostname) && window.location.port === "4173";
const API_BASE = window.FOUNDLY_API_BASE || (isSeparateLocalApi
  ? `${window.location.protocol}//${window.location.hostname}:3000/api`
  : `${window.location.origin}/api`);

async function apiRequest(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const token = sessionStorage.getItem("foundlyToken") || localStorage.getItem("foundlyToken");
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch {
    throw new Error("Could not reach the Foundly API. Start the backend and try again.");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

function saveSession(auth, remember = false) {
  sessionStorage.removeItem("foundlyToken");
  localStorage.removeItem("foundlyToken");
  sessionStorage.removeItem("foundlyUser");
  localStorage.removeItem("foundlyUser");
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem("foundlyToken", auth.token);
  storage.setItem("foundlyUser", JSON.stringify(auth.user));
  updateProfile();
}

function signedInUser() {
  if (!sessionStorage.getItem("foundlyToken") && !localStorage.getItem("foundlyToken")) return null;
  try {
    return JSON.parse(sessionStorage.getItem("foundlyUser") || localStorage.getItem("foundlyUser") || "null");
  } catch { return null; }
}

function updateProfile() {
  const user = signedInUser();
  el("staffNavLink")?.classList.toggle("hidden", !["staff", "admin"].includes(user?.role));
  const name = user?.name || "Sample visitor";
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
  el("profileAvatar").textContent = initials;
  el("profileName").textContent = name;
  el("profileEmail").textContent = user?.email || "Demo workspace";
  el("welcomeName").textContent = user?.name?.trim().split(/\s+/)[0] || "there";
}

function signOut() {
  sessionStorage.removeItem("foundlyToken");
  sessionStorage.removeItem("foundlyUser");
  localStorage.removeItem("foundlyToken");
  localStorage.removeItem("foundlyUser");
  state.reports = [];
  state.claims = [];
  state.saved.clear();
  state.query = "";
  state.filter = "all";
  state.category = "All categories";
  el("appWorkspace").classList.add("workspace-hidden");
  el("authPage").classList.add("workspace-hidden");
  el("landingPage").classList.remove("workspace-hidden");
  updateProfile();
  window.scrollTo({ top: 0, behavior: "smooth" });
  toast("You’re signed out.");
}

function toast(message, type = "success") {
  const node = document.createElement("div");
  node.className = `toast ${type === "error" ? "error" : ""}`;
  node.textContent = message;
  el("toastRegion").append(node);
  window.setTimeout(() => node.remove(), 3200);
}

function visibleItems() {
  const query = state.query.trim().toLowerCase();
  let result = [...items, ...state.serverItems].filter((item) => {
    const matchesQuery = !query || `${item.title} ${item.category} ${item.location} ${item.description}`.toLowerCase().includes(query);
    const matchesFilter = state.filter !== "suggested" || item.suggested;
    const matchesCategory = state.category === "All categories" || item.category === state.category;
    return matchesQuery && matchesFilter && matchesCategory;
  });
  if (state.filter === "recent") result = [...result].sort((a, b) => a.minutes - b.minutes);
  return result;
}

function itemCard(item) {
  const saved = state.saved.has(item.id);
  return `<article class="item-card">
    <div class="item-image" style="background:${item.color}">
      <span class="item-tag">${escapeHtml(item.category.toUpperCase())}</span>
      <span class="item-illustration" aria-hidden="true">${item.emoji}</span>
      ${item.suggested ? '<span class="suggestion-label">✦ Suggested match</span>' : ""}
      <button class="item-saved ${saved ? "saved" : ""}" data-save="${item.id}" aria-label="${saved ? "Remove saved item" : "Save item"}">${saved ? "♥" : "♡"}</button>
    </div>
    <div class="item-info">
      <h3>${escapeHtml(item.title)}</h3>
      <div class="item-code">Item code: <strong>${escapeHtml(item.itemCode)}</strong></div>
      <div class="item-meta"><span>${escapeHtml(item.location)}</span><b>·</b><span>${escapeHtml(item.time)}</span></div>
      <div class="item-card-foot"><span class="posted-by"><span class="posted-avatar">${escapeHtml(item.initials)}</span> ${escapeHtml(item.posted)}</span><button class="view-item" data-detail="${item.id}">View details <span>→</span></button></div>
    </div>
  </article>`;
}

function renderItems() {
  const list = visibleItems();
  const html = list.map(itemCard).join("");
  el("itemGrid").innerHTML = html;
  el("browseGrid").innerHTML = html;
  const empty = list.length === 0;
  el("emptyState").classList.toggle("hidden", !empty || state.view !== "home");
  el("itemGrid").classList.toggle("hidden", empty);
  el("browseGrid").classList.toggle("hidden", false);
  if (empty && state.view === "browse") el("browseGrid").innerHTML = '<div class="empty-state"><div class="empty-icon">⌕</div><h3>No items found</h3><p>Try another search or clear your filters.</p><button class="text-button" data-clear-search>Clear search</button></div>';
  document.querySelectorAll(".filter-tab").forEach((tab) => tab.classList.toggle("selected", tab.dataset.filter === state.filter));
}

function openView(view) {
  if (view === "staff" && !["staff", "admin"].includes(signedInUser()?.role)) {
    toast("Staff access is required to open the review queue.", "error");
    view = "home";
  }
  state.view = view;
  document.querySelectorAll(".page-view").forEach((node) => node.classList.toggle("active", node.id === `${view}View`));
  document.querySelectorAll(".nav-link").forEach((node) => node.classList.toggle("active", node.dataset.view === view));
  const titles = { home: "Overview", browse: "Browse found items", reports: "My reports", claims: "My claims", staff: "Staff review" };
  el("breadcrumbCurrent").textContent = titles[view] || "Overview";
  el("sidebar").classList.remove("open");
  if (view === "reports") { renderReports(); if (signedInUser()) loadReports(); }
  if (view === "claims") { renderClaims(); if (signedInUser()) loadClaims(); }
  if (view === "staff") loadStaffQueue();
  renderItems();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function enterWorkspace(view = "home") {
  if (view === "report" && !signedInUser()) { showAuth("signin"); showAuthFeedback("Sign in or create an account to submit a report."); return; }
  el("landingPage").classList.add("workspace-hidden");
  el("authPage").classList.add("workspace-hidden");
  el("appWorkspace").classList.remove("workspace-hidden");
  openView(view === "report" ? "home" : view);
  if (signedInUser()) loadFoundItems();
  if (view === "report") openReportModal();
}

async function loadFoundItems() {
  const preview = document.querySelector(".landing-preview-grid");
  if (preview) preview.innerHTML = '<p class="empty-state">Loading found items…</p>';
  document.querySelector(".sample-note")?.remove();
  try {
    const { reports = [] } = await apiRequest("/reports?type=found");
    state.serverItems = reports.map((report) => ({
      ...report, id: `api-${report.id}`, apiId: Number(report.id), apiReport: true, time: report.date,
      posted: "Campus community", initials: "FC", suggested: false,
      emoji: categoryEmoji(report.category), color: categoryColor(report.category)
    }));
    if (preview) preview.innerHTML = state.serverItems.slice(0, 3).map((item) => `<article class="preview-item" data-detail="${escapeHtml(item.id)}"><div class="preview-art preview-blue"><span aria-hidden="true">${item.emoji}</span><b>FOUND ITEM</b></div><div class="preview-copy"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.location)}</small><small class="preview-code">${escapeHtml(item.itemCode || "")}</small></div><span class="preview-arrow" aria-hidden="true">→</span></article>`).join("") || '<p class="empty-state">No found items are listed yet.</p>';
    if (preview && !state.serverItems.length) preview.innerHTML = '<p class="empty-state">No found items are listed yet.</p>';
    renderItems();
  } catch (error) { if (preview) preview.innerHTML = '<p class="empty-state">Found items are temporarily unavailable. Please try again.</p>'; toast(error.message, "error"); }
}

async function loadStats() {
  try {
    const stats = await apiRequest("/stats");
    el("statFoundThisWeek").textContent = stats.foundThisWeek;
    el("statReturned").textContent = stats.returned;
    el("statWaiting").textContent = stats.waiting;
  } catch {
    ["statFoundThisWeek", "statReturned", "statWaiting"].forEach((id) => { el(id).textContent = "—"; });
  }
}

async function loadReports() {
  try {
    const { reports = [] } = await apiRequest("/reports/mine");
    state.reports = reports.map((report) => ({ ...report, type: report.type === "found" ? "Found" : "Lost", status: report.status.replaceAll("_", " "), emoji: categoryEmoji(report.category), color: categoryColor(report.category) }));
    renderReports();
  } catch (error) { toast(error.message, "error"); }
}

async function loadClaims() {
  try {
    const { claims = [] } = await apiRequest("/claims/mine");
    state.claims = claims.map((claim) => ({ ...claim, item: claim.title, status: claim.status.replaceAll("_", " ") }));
    renderClaims();
  } catch (error) { toast(error.message, "error"); }
}

async function loadStaffQueue() {
  try {
    const [reports, claims] = await Promise.all([apiRequest("/reports/queue"), apiRequest("/claims/queue")]);
    state.staffReports = reports.reports || [];
    state.staffClaims = claims.claims || [];
    renderStaffQueue();
  } catch (error) { toast(error.message, "error"); }
}

function renderStaffQueue() {
  const statuses = ["under_review", "open", "possible_match", "claimed", "returned", "closed", "rejected"];
  el("staffReportsList").innerHTML = state.staffReports.length ? state.staffReports.map((report) => `<article class="staff-record"><strong>${escapeHtml(report.title)} <small>${escapeHtml(report.itemCode || "")}</small></strong><p>${escapeHtml(report.type)} · ${escapeHtml(report.category)} · ${escapeHtml(report.location)} · ${escapeHtml(report.date)}</p><p>${escapeHtml(report.description || "No description provided.")}</p><small>Reported by ${escapeHtml(report.reporterName)} (${escapeHtml(report.reporterEmail)})</small><div class="staff-actions"><select aria-label="Report status" id="report-status-${report.id}">${statuses.map((status) => `<option value="${status}" ${status === report.status ? "selected" : ""}>${status.replaceAll("_", " ")}</option>`).join("")}</select><button class="button button-dark" data-save-report-status="${report.id}">Update</button></div></article>`).join("") : emptyActivity("No reports waiting", "New reports will appear here for staff review.");
  el("staffClaimsList").innerHTML = state.staffClaims.length ? state.staffClaims.map((claim) => `<article class="staff-record"><strong>${escapeHtml(claim.title)} <small>${escapeHtml(claim.itemCode || "")}</small></strong><p>${escapeHtml(claim.location)} · Claimant: ${escapeHtml(claim.claimantName)} (${escapeHtml(claim.claimantEmail)})</p><p><strong>Ownership details:</strong> ${escapeHtml(claim.ownershipDetails)}</p><small>Submitted ${escapeHtml(claim.createdAt)} · ${escapeHtml(claim.status)}</small><div class="staff-actions"><button class="button button-dark" data-review-claim="${claim.id}">Review claim</button></div></article>`).join("") : emptyActivity("No claims waiting", "Submitted claims will appear here for staff review.");
}

function openStaffClaimReview(id) {
  const claim = state.staffClaims.find((entry) => Number(entry.id) === Number(id));
  if (!claim) return;
  const statuses = ["under_review", "approved", "declined", "pickup_arranged", "completed"];
  showModal(`<p class="eyebrow">AUTHORIZED STAFF REVIEW</p><h2 id="modalTitle">Review claim</h2><p class="modal-intro">${escapeHtml(claim.title)} · ${escapeHtml(claim.claimantName)}<br/>Verify ownership in person before authorizing pickup.</p><form id="staffClaimReviewForm"><div class="form-field"><label for="claimReviewStatus">Decision/status</label><select id="claimReviewStatus" name="status">${statuses.map((status) => `<option value="${status}" ${status === claim.status ? "selected" : ""}>${status.replaceAll("_", " ")}</option>`).join("")}</select></div><div class="form-field"><label for="claimReviewNote">Private staff note</label><textarea id="claimReviewNote" name="note" maxlength="500" placeholder="Add a note for the claimant or staff handoff.">${escapeHtml(claim.reviewNote || "")}</textarea></div><div class="modal-actions"><button type="button" class="button button-outline" data-close-modal>Cancel</button><button class="button button-dark" type="submit">Save review</button></div></form>`);
  el("staffClaimReviewForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const submit = event.currentTarget.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await apiRequest(`/claims/${claim.id}/review`, { method: "PATCH", body: JSON.stringify({ status: form.get("status"), note: form.get("note") }) });
      closeModal(); await loadStaffQueue(); toast("Claim review saved. Confirm pickup directly with the claimant.");
    } catch (error) { toast(error.message, "error"); submit.disabled = false; }
  });
}

function showAuth(mode = "signin") {
  el("landingPage").classList.add("workspace-hidden");
  el("appWorkspace").classList.add("workspace-hidden");
  el("authPage").classList.remove("workspace-hidden");
  renderAuthForm(mode);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showAuthFeedback(message) {
  const feedback = el("authFeedback");
  if (!feedback) return;
  feedback.textContent = message;
  feedback.classList.add("visible");
}

function renderAuthForm(mode = "signin") {
  const isSignup = mode === "signup";
  document.querySelectorAll(".auth-tab").forEach((tab) => {
    const active = tab.dataset.authMode === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  el("authFormRoot").innerHTML = isSignup
    ? `<div class="auth-heading"><p class="landing-eyebrow">JOIN THE CAMPUS COMMUNITY</p><h1>Create your account</h1><p>Make it easier to report, search, and reconnect.</p></div>
       <div class="auth-feedback" id="authFeedback" role="status"></div>
       <form class="auth-form" id="signupForm">
         <div class="form-field"><label for="signupName">Full name</label><input id="signupName" name="name" autocomplete="name" maxlength="100" required placeholder="Your name" /></div>
         <div class="form-field"><label for="signupEmail">Campus email</label><input id="signupEmail" name="email" type="email" autocomplete="email" maxlength="160" required placeholder="you@school.edu" /></div>
         <div class="form-field"><label for="signupPassword">Password</label><div class="auth-input-wrap"><input id="signupPassword" name="password" type="password" autocomplete="new-password" minlength="8" required placeholder="At least 8 characters" /><button class="toggle-password" type="button" data-toggle-password="signupPassword">Show</button></div></div>
         <div class="consent-box">
           <div class="auth-check"><input id="privacyConsent" name="privacyConsent" type="checkbox" required aria-label="Consent to account and report data processing" /><label for="privacyConsent">I have read the Privacy Notice and consent to using my account and report details to operate this lost-and-found service and send status updates.</label></div>
           <p class="consent-link-line">Please review the <a href="#privacy-notice" data-privacy>Privacy Notice</a> before consenting.</p>
           <label class="auth-check"><input name="imageConsent" type="checkbox" /><span>I agree to have item photos analyzed to suggest possible matches. This is optional; I can still use text search and staff review without it.</span></label>
           <p class="consent-help">The optional photo setting can be changed later. Do not upload photos containing passwords, full ID numbers, or unrelated people.</p>
         </div>
         <button class="button button-dark auth-submit" type="submit">Create account <span>→</span></button>
       </form>
       <p class="auth-switch-copy">Already have an account? <button type="button" data-auth-mode="signin">Sign in</button></p>`
    : `<div class="auth-heading"><p class="landing-eyebrow">WELCOME BACK</p><h1>Sign in to Foundly</h1><p>Pick up where you left off and check for new leads.</p></div>
       <div class="auth-feedback" id="authFeedback" role="status"></div>
       <form class="auth-form" id="signinForm">
         <div class="form-field"><label for="signinEmail">Campus email</label><input id="signinEmail" name="email" type="email" autocomplete="username" required placeholder="you@school.edu" /></div>
         <div class="form-field"><label for="signinPassword">Password</label><div class="auth-input-wrap"><input id="signinPassword" name="password" type="password" autocomplete="current-password" required placeholder="Enter your password" /><button class="toggle-password" type="button" data-toggle-password="signinPassword">Show</button></div></div>
         <div class="auth-form-row"><label class="auth-check"><input name="remember" type="checkbox" /><span>Remember me</span></label><button type="button" class="auth-form-link" data-forgot-password>Forgot password?</button></div>
         <button class="button button-dark auth-submit" type="submit">Sign in <span>→</span></button>
       </form>
       <p class="auth-switch-copy">New to Foundly? <button type="button" data-auth-mode="signup">Create an account</button></p>`;

  const signInForm = el("signinForm");
  if (signInForm) signInForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(signInForm);
    const submit = signInForm.querySelector('[type="submit"]');
    submit.disabled = true;
    showAuthFeedback("Signing in…");
    try {
      const auth = await apiRequest("/auth/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
      saveSession(auth, form.get("remember") === "on");
      enterWorkspace("home");
      toast(`Welcome back, ${auth.user.name}.`);
    } catch (error) {
      showAuthFeedback(error.message);
      submit.disabled = false;
    }
  });

  const signupForm = el("signupForm");
  if (signupForm) signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(signupForm);
    const submit = signupForm.querySelector('[type="submit"]');
    submit.disabled = true;
    showAuthFeedback("Creating your account…");
    try {
      await apiRequest("/auth/register", { method: "POST", body: JSON.stringify({ name: form.get("name"), email: form.get("email"), password: form.get("password"), privacyConsent: form.get("privacyConsent") === "on", imageConsent: form.get("imageConsent") === "on" }) });
      const auth = await apiRequest("/auth/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
      saveSession(auth);
      enterWorkspace("home");
      toast("Account created. You’re signed in.");
    } catch (error) {
      showAuthFeedback(error.message);
      submit.disabled = false;
    }
  });
}

function openPrivacyNotice() {
  showModal(`<p class="eyebrow">DATA PRIVACY</p><h2 id="modalTitle">Privacy Notice</h2><div class="privacy-notice">
    <p><strong>Development notice.</strong> Campus administrators and the privacy office must approve the final notice, identify the responsible office, and set a retention schedule before real campus data is used.</p>
    <h3>What the planned service may use</h3><p>Account name and campus email; lost/found item descriptions, dates, and locations; item photos if you choose to provide them; claim details; and status-update preferences. Passwords should be stored only as secure password hashes in a connected version.</p>
    <h3>Why it is used</h3><p>To create and protect accounts, record and search reports, suggest possible lost/found matches, let authorized campus staff review claims, arrange item pickup, and send relevant status updates.</p>
    <h3>Who can see it</h3><p>Public listings should hide private claim evidence and sensitive item details. Only authorized staff should review claim evidence and pickup information. Item photos are analyzed for match suggestions only if you opt in.</p>
    <h3>Choices and requests</h3><p>Core account processing is needed to create an account. Photo analysis is optional. You may ask the designated campus privacy office about access, correction, deletion, or withdrawal requests, subject to applicable rules and record-retention needs. The campus contact and process must be added before launch.</p>
    <h3>Development system</h3><p>Account details, reports, and claims submitted while signed in are sent to the local development API and stored in its configured database. The system is not approved for real campus use; use fictional information until institutional review is complete.</p>
    <p>Read the <a href="https://privacy.gov.ph/DATA-PRIVACY-ACT/" target="_blank" rel="noreferrer">National Privacy Commission’s Data Privacy Act information</a>.</p>
  </div><div class="modal-actions"><button type="button" class="button button-dark" data-close-modal>Close</button></div>`);
}

function showModal(content) {
  el("modalContent").innerHTML = content;
  el("modalBackdrop").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  const firstInput = el("modalContent").querySelector("input,select,textarea,button:not(.modal-close)");
  if (firstInput) firstInput.focus();
}

function closeModal() {
  el("modalBackdrop").classList.add("hidden");
  document.body.style.overflow = "";
}

function openReportModal() {
  if (!signedInUser()) { showAuth("signin"); showAuthFeedback("Sign in or create an account to submit a report."); return; }
  showModal(`<p class="eyebrow">HELP YOUR ITEM FIND ITS WAY</p><h2 id="modalTitle">Report an item</h2><p class="modal-intro">Share a few details with the campus community. Our team will review your report.</p>
    <form id="reportForm"><div class="form-grid">
      <div class="form-field"><label for="reportType">I want to</label><select id="reportType" name="type"><option value="Lost">Report something lost</option><option value="Found">Report something found</option></select></div>
      <div class="form-field"><label for="reportCategory">Category</label><select id="reportCategory" name="category" required>${categories.slice(1).map((c) => `<option>${escapeHtml(c)}</option>`).join("")}</select></div>
      <div class="form-field full"><label for="reportTitle">Item name</label><input id="reportTitle" name="title" maxlength="70" placeholder="e.g. Blue water bottle" required /></div>
      <div class="form-field"><label for="reportLocation">Location</label><input id="reportLocation" name="location" maxlength="70" placeholder="Where was it lost or found?" required /></div>
      <div class="form-field"><label for="reportDate">Date</label><input id="reportDate" name="date" type="date" required /></div>
      <div class="form-field full"><label for="reportDescription">Description</label><textarea id="reportDescription" name="description" maxlength="400" placeholder="Add details that could help identify the item."></textarea><span class="form-help">Avoid sharing passwords, ID numbers, or other sensitive information.</span></div>
      <div class="form-field full"><label for="reportPhoto">Photo (optional)</label><input id="reportPhoto" name="photo" type="file" accept="image/png,image/jpeg,image/webp" disabled /><span class="form-help">Photo uploads are not enabled yet. Describe distinguishing details without sharing sensitive numbers or passwords.</span></div>
    </div><div class="modal-actions"><button type="button" class="button button-outline" data-close-modal>Cancel</button><button class="button button-dark" type="submit">Submit report <span>→</span></button></div></form>`);
  el("reportDate").value = new Date().toISOString().slice(0, 10);
  el("reportForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const submit = event.currentTarget.querySelector('[type="submit"]');
    submit.disabled = true;
    const type = form.get("type");
    const payload = { type: String(type).toLowerCase(), category: form.get("category"), title: String(form.get("title")).trim(), location: String(form.get("location")).trim(), date: form.get("date"), description: String(form.get("description") || "").trim() };
    try {
      const { report } = await apiRequest("/reports", { method: "POST", body: JSON.stringify(payload) });
      state.reports.unshift({ ...report, type: report.type === "found" ? "Found" : "Lost", status: String(report.status).replaceAll("_", " "), emoji: categoryEmoji(report.category), color: categoryColor(report.category) });
      closeModal();
      if (payload.type === "found") await loadFoundItems();
      toast("Your report was saved.");
      openView("reports");
    } catch (error) {
      toast(error.message, "error");
      submit.disabled = false;
    }
  });
}

function categoryEmoji(category) {
  return ({ Bottles: "🧴", Electronics: "🎧", "ID cards": "🪪", Bags: "👜", Keys: "🔑", "Personal items": "🎒", "School supplies": "🖊️" })[category] || "📦";
}
function categoryColor(category) {
  return ({ Bottles: "#dceef1", Electronics: "#eee9e1", "ID cards": "#f7e7d9", Bags: "#e7eadb", Keys: "#f4e8ca", "Personal items": "#e1eee2", "School supplies": "#e0e9f6" })[category] || "#e8eee9";}

function nextDemoItemCode(type, date) {
  const key = "foundlyDemoItemSequence";
  let sequence = Number(localStorage.getItem(key) || 9);
  const existing = new Set([...items.map((item) => item.itemCode), ...state.reports.map((report) => report.itemCode)]);
  let code;
  do {
    code = `${type === "Found" ? "FD" : "LS"}-${String(date).slice(0, 4)}-${String(sequence++).padStart(6, "0")}`;
  } while (existing.has(code));
  localStorage.setItem(key, String(sequence));
  return code;
}

function openDetail(id) {
  const item = [...items, ...state.serverItems].find((entry) => String(entry.id) === String(id));
  if (!item) return;
  showModal(`<div class="detail-art" style="background:${item.color}">${item.emoji}</div><p class="eyebrow">${escapeHtml(item.category.toUpperCase())} <span class="eyebrow-line"></span> FOUND ITEM</p><h2 id="modalTitle">${escapeHtml(item.title)}</h2><p class="detail-code">Item code: <strong>${escapeHtml(item.itemCode)}</strong></p><p class="detail-meta">${escapeHtml(item.location)} · ${escapeHtml(item.time)}</p><p class="detail-description">${escapeHtml(item.description)}</p><div class="detail-warning"><strong>Privacy note</strong><br />Some identifying details are kept private. A campus staff member will verify ownership before anything is returned.</div><div class="modal-actions"><button type="button" class="button button-outline" data-close-modal>Close</button><button type="button" class="button button-dark" data-claim="${item.id}">I think this is mine <span>→</span></button></div>`);
}

function openClaimModal(id) {
  if (!signedInUser()) { showAuth("signin"); showAuthFeedback("Sign in or create an account to submit a claim."); return; }
  const item = [...items, ...state.serverItems].find((entry) => String(entry.id) === String(id));
  if (!item) return;
  showModal(`<p class="eyebrow">CLAIM REVIEW</p><h2 id="modalTitle">Tell us why it’s yours</h2><p class="modal-intro">You’re asking about <strong>${escapeHtml(item.title)}</strong>. Share a detail that only the owner would know. Staff will review it privately.</p><form id="claimForm"><div class="form-field"><label for="claimEvidence">Ownership details</label><textarea id="claimEvidence" name="evidence" minlength="10" maxlength="500" required placeholder="For example, a distinctive mark or what was inside (avoid full ID numbers or passwords)."></textarea><span class="form-help">Your response is only visible to authorized campus staff.</span></div><div class="modal-actions"><button type="button" class="button button-outline" data-close-modal>Cancel</button><button class="button button-dark" type="submit">Send for review <span>→</span></button></div></form>`);
  el("claimForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const evidence = new FormData(event.currentTarget).get("evidence").trim();
    const submit = event.currentTarget.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      if (!item.apiReport) throw new Error("This listing is not in the live campus inventory and cannot receive a claim.");
      await apiRequest("/claims", { method: "POST", body: JSON.stringify({ reportId: item.apiId, ownershipDetails: evidence }) });
      await loadClaims();
      closeModal();
      toast("Claim submitted for staff review.");
      openView("claims");
    } catch (error) {
      toast(error.message, "error");
      submit.disabled = false;
    }
  });
}

function renderReports() {
  el("reportsList").innerHTML = state.reports.length ? state.reports.map((r) => `<div class="activity-row"><span class="activity-thumb" style="background:${r.color}">${r.emoji}</span><div class="activity-copy"><strong>${escapeHtml(r.title)}</strong><p>${escapeHtml(r.type)} item · ${escapeHtml(r.location)} · ${escapeHtml(r.date)}</p><small class="activity-code">Item code: ${escapeHtml(r.itemCode)}</small></div><span class="status-pill pending">${escapeHtml(r.status)}</span>${["open", "under review"].includes(r.status) ? `<button class="text-button" data-delete-report="${r.id}">Delete</button>` : ""}</div>`).join("") : emptyActivity("No reports yet", "Reports you submit will appear here.");
}

function renderClaims() {
  el("claimsList").innerHTML = state.claims.length ? state.claims.map((c) => `<div class="activity-row"><span class="activity-thumb" style="background:#e8f1e9">♡</span><div class="activity-copy"><strong>${escapeHtml(c.item)}</strong><p>Claim submitted · ${escapeHtml(c.location)}</p><small class="activity-code">Item code: ${escapeHtml(c.itemCode)}</small>${c.reviewNote ? `<p>Staff update: ${escapeHtml(c.reviewNote)}</p>` : ""}</div><span class="status-pill pending">${escapeHtml(c.status)}</span></div>`).join("") : emptyActivity("No claims to follow", "Claims you submit will appear here.");
}

function emptyActivity(title, message) {
  return `<div class="activity-empty"><div class="empty-icon">◇</div><h3>${title}</h3><p>${message}</p></div>`;
}

function showInfo(title, message) {
  showModal(`<p class="eyebrow">FOUNDLY CAMPUS</p><h2 id="modalTitle">${escapeHtml(title)}</h2><p class="modal-intro">${escapeHtml(message)}</p><div class="modal-actions"><button type="button" class="button button-dark" data-close-modal>Got it</button></div>`);
}

function setSearch(value) {
  state.query = value;
  el("heroSearch").value = value;
  el("browseSearch").value = value;
  renderItems();
  if (state.view === "home") el("itemGrid").scrollIntoView({ behavior: "smooth", block: "center" });
}

document.addEventListener("click", (event) => {
  const enter = event.target.closest("[data-enter]");
  if (enter) {
    if (enter.dataset.enter === "signin" || enter.dataset.enter === "signup") return showAuth(enter.dataset.enter);
    return enterWorkspace(enter.dataset.enter);
  }
  const authMode = event.target.closest("[data-auth-mode]");
  if (authMode) return renderAuthForm(authMode.dataset.authMode);
  const privacyLink = event.target.closest("[data-privacy]");
  if (privacyLink) { event.preventDefault(); return openPrivacyNotice(); }
  if (event.target.closest("[data-back-landing]")) {
    event.preventDefault();
    el("authPage").classList.add("workspace-hidden");
    el("appWorkspace").classList.add("workspace-hidden");
    el("landingPage").classList.remove("workspace-hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  const passwordToggle = event.target.closest("[data-toggle-password]");
  if (passwordToggle) {
    const password = el(passwordToggle.dataset.togglePassword);
    const show = password.type === "password";
    password.type = show ? "text" : "password";
    passwordToggle.textContent = show ? "Hide" : "Show";
    return;
  }
  if (event.target.closest("[data-forgot-password]")) return showAuthFeedback("Password recovery will be available when the account service is connected. No email was sent.");
  const nav = event.target.closest("[data-view]");
  if (nav) return openView(nav.dataset.view);
  const open = event.target.closest("[data-open-view]");
  if (open) return openView(open.dataset.openView);
  const filter = event.target.closest("[data-filter]");
  if (filter) { state.filter = filter.dataset.filter; renderItems(); return; }
  const detail = event.target.closest("[data-detail]");
  if (detail) return openDetail(detail.dataset.detail);
  const save = event.target.closest("[data-save]");
  if (save) {
    const id = Number(save.dataset.save);
    state.saved.has(id) ? state.saved.delete(id) : state.saved.add(id);
    renderItems();
    toast(state.saved.has(id) ? "Saved to your list." : "Removed from your saved list.");
    return;
  }
  const claim = event.target.closest("[data-claim]");
  if (claim) return openClaimModal(claim.dataset.claim);
  const reviewClaim = event.target.closest("[data-review-claim]");
  if (reviewClaim) return openStaffClaimReview(reviewClaim.dataset.reviewClaim);
  const deleteReport = event.target.closest("[data-delete-report]");
  if (deleteReport) {
    if (!window.confirm("Delete this report? This cannot be undone.")) return;
    deleteReport.disabled = true;
    apiRequest(`/reports/${deleteReport.dataset.deleteReport}`, { method: "DELETE" })
      .then(async () => { await loadReports(); await loadFoundItems(); toast("Report deleted."); })
      .catch((error) => { toast(error.message, "error"); deleteReport.disabled = false; });
    return;
  }
  const updateReport = event.target.closest("[data-save-report-status]");
  if (updateReport) {
    const id = updateReport.dataset.saveReportStatus;
    const status = el(`report-status-${id}`).value;
    updateReport.disabled = true;
    apiRequest(`/reports/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) })
      .then(async () => { await loadStaffQueue(); toast("Report status updated."); })
      .catch((error) => toast(error.message, "error"))
      .finally(() => { updateReport.disabled = false; });
    return;
  }
  if (event.target.closest("[data-close-modal]") || event.target.id === "modalClose") return closeModal();
  if (event.target === el("modalBackdrop")) return closeModal();
  if (event.target.closest("[data-clear-search]") || event.target.id === "clearSearch") { state.category = "All categories"; state.filter = "all"; setSearch(""); return; }
  const popular = event.target.closest("[data-search]");
  if (popular) return setSearch(popular.dataset.search);
});

el("topReportButton").addEventListener("click", openReportModal);
el("welcomeReportButton").addEventListener("click", openReportModal);
el("heroSearch").addEventListener("keydown", (event) => { if (event.key === "Enter") setSearch(event.currentTarget.value); });
el("searchButton").addEventListener("click", () => setSearch(el("heroSearch").value));
el("browseSearch").addEventListener("input", (event) => setSearch(event.currentTarget.value));
el("browseSearchButton").addEventListener("click", () => setSearch(el("browseSearch").value));
el("menuButton").addEventListener("click", () => el("sidebar").classList.toggle("open"));
el("modalClose").addEventListener("click", closeModal);
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !el("modalBackdrop").classList.contains("hidden")) closeModal(); });
el("notificationButton").addEventListener("click", () => showInfo("You’re all caught up", "New claim updates and item matches will appear here in a connected version of the app."));
el("profileButton").addEventListener("click", () => {
  const user = signedInUser();
  showInfo(user ? user.name : "Sample workspace", user ? `${user.email} · ${user.role}` : "You’re viewing the sample workspace. Sign in to use your own account.");
});
el("signOutButton").addEventListener("click", signOut);
el("helpButton").addEventListener("click", () => showInfo("Contact campus support", "The responsible campus office and contact method will be added after institutional workflow approval."));
el("privacyButton").addEventListener("click", () => showInfo("Your privacy matters", "Use fictional data during development. The campus must approve its privacy notice, retention rules, and access controls before real data is collected."));
el("guidelinesButton").addEventListener("click", () => showInfo("Community guidelines", "Share only information needed to identify an item. Never post passwords, full ID numbers, or private contact details. Campus staff verify claims before returning property."));

el("categoryFilter").addEventListener("click", () => {
  const existing = document.querySelector(".category-menu");
  if (existing) return existing.remove();
  const menu = document.createElement("div");
  menu.className = "category-menu";
  menu.innerHTML = categories.map((name) => `<button type="button" data-category="${escapeHtml(name)}" class="${name === state.category ? "chosen" : ""}">${escapeHtml(name)}</button>`).join("");
  el("categoryFilter").parentElement.append(menu);
});
document.addEventListener("click", (event) => {
  const option = event.target.closest("[data-category]");
  if (option) {
    state.category = option.dataset.category;
    el("categoryFilter").querySelector("span").textContent = state.category;
    document.querySelector(".category-menu")?.remove();
    renderItems();
  } else if (!event.target.closest(".filter-dropdown") && !event.target.closest(".category-menu")) {
    document.querySelector(".category-menu")?.remove();
  }
});

updateProfile();
renderItems();
loadFoundItems();
loadStats();
el("currentDate").textContent = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date()).toUpperCase();
