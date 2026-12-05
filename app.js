// =====================================================================
// 1. CONFIGURAÇÃO DO SUPABASE
// =====================================================================
const SUPABASE_URL = "https://nhzboisxhnnojewplzcj.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JLVd2objziv5LTp56Kphug_Aa2JeKZh";

// =====================================================================
// 2. CONFIGURAÇÃO DO EMAILJS (Envio automático de resumo por e-mail)
// =====================================================================
const EMAILJS_PUBLIC_KEY = "MNBJa5_xxewyTX71o";
const EMAILJS_SERVICE_ID = "service_glxeakk";
const EMAILJS_TEMPLATE_ID = "template_ohndnht";

if (window.emailjs && EMAILJS_PUBLIC_KEY) {
  window.emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
}

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false
  }
});

// =====================================================================
// ESTADO DA APLICAÇÃO
// =====================================================================
let state = {
  items: [],
  categories: [],
  reservations: [],
  settings: {
    pix_key: "",
    pix_message: "Caso queira ajudar com alguma quantia em dinheiro ou me presentear com qualquer valor simbólico via Pix:",
    preferences_json: []
  },
  guest: {
    email: localStorage.getItem("wishlist_guest_email") || "",
    name: localStorage.getItem("wishlist_guest_name") || "",
    anon: localStorage.getItem("wishlist_guest_anon") === "true"
  },
  activeOccasion: "todos",
  activeCategory: "all",
  sortBy: "default",
  selectedItem: null,
  editingPhotos: [],
  session: null
};

const OCCASION_LABELS = {
  natal: "Natal & Ano Novo",
  aniversario: "Meu Aniversário",
  sem_data: "Sem data específica"
};

const PLACEHOLDER_IMG =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
      <rect width="400" height="300" fill="#EFECE6"/>
      <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#8C857B" font-family="sans-serif" font-size="16">Sem foto</text>
    </svg>`
  );

// =====================================================================
// INICIALIZAÇÃO & CONTROLE DAS DUAS TELAS (CADASTRO -> WISHLIST)
// =====================================================================
document.addEventListener("DOMContentLoaded", async () => {
  startCountdowns();
  bindUIEvents();
  syncScreenView();
  await checkAuthSession();
  await loadAllData();
  subscribeRealtime();
});

function syncScreenView() {
  const gate = document.getElementById("guest-gate");
  const appShell = document.getElementById("app-shell");

  if (!state.guest.email) {
    gate.classList.remove("hidden");
    appShell.classList.add("hidden");
  } else {
    gate.classList.add("hidden");
    appShell.classList.remove("hidden");
    updateHeaderProfileDisplay();
  }
}

function getGuestDisplayLabel() {
  if (state.guest.anon) return "Anônimo(a)";
  if (state.guest.name) return state.guest.name;
  if (state.guest.email) return state.guest.email.split("@")[0];
  return "Meu Perfil";
}

function updateHeaderProfileDisplay() {
  const nameEl = document.getElementById("header-profile-name");
  if (nameEl) {
    nameEl.textContent = getGuestDisplayLabel();
  }
}

function saveGuestSession(email, name, anon) {
  state.guest.email = email;
  state.guest.name = anon ? "" : name;
  state.guest.anon = Boolean(anon);

  localStorage.setItem("wishlist_guest_email", state.guest.email);
  localStorage.setItem("wishlist_guest_anon", String(state.guest.anon));
  if (state.guest.name) {
    localStorage.setItem("wishlist_guest_name", state.guest.name);
  } else {
    localStorage.removeItem("wishlist_guest_name");
  }

  syncScreenView();
}

function handleGateRegisterSubmit(e) {
  e.preventDefault();
  const email = document.getElementById("gate-reg-email").value.trim().toLowerCase();
  const isAnon = document.getElementById("gate-reg-anon").checked;
  const name = isAnon ? "" : document.getElementById("gate-reg-name").value.trim();

  if (!email) {
    showToast("Por favor, preencha seu e-mail.");
    return;
  }

  saveGuestSession(email, name, isAnon);
  showToast("Cadastro criado! Bem-vindo(a) à Wishlist.");
}

function handleGateLoginSubmit(e) {
  e.preventDefault();
  const email = document.getElementById("gate-login-email").value.trim().toLowerCase();

  if (!email) {
    showToast("Por favor, digite seu e-mail cadastrado.");
    return;
  }

  saveGuestSession(email, "", false);
  showToast("Bem-vindo(a) de volta!");
}

function handleLogoutGuest() {
  localStorage.removeItem("wishlist_guest_email");
  localStorage.removeItem("wishlist_guest_name");
  localStorage.removeItem("wishlist_guest_anon");

  state.guest.email = "";
  state.guest.name = "";
  state.guest.anon = false;

  document.getElementById("gate-reg-email").value = "";
  document.getElementById("gate-reg-name").value = "";
  document.getElementById("gate-reg-name").disabled = false;
  document.getElementById("gate-reg-anon").checked = false;
  document.getElementById("gate-login-email").value = "";

  closeModal("modal-profile");
  syncScreenView();
}

// =====================================================================
// CONTAGENS REGRESSIVAS (NATAL 25/12 E ANIVERSÁRIO 28/02)
// =====================================================================
function getNextTargetDate(monthZeroIndexed, day) {
  const now = new Date();
  const currentYear = now.getFullYear();
  let target = new Date(currentYear, monthZeroIndexed, day, 0, 0, 0);

  const isToday =
    now.getMonth() === monthZeroIndexed && now.getDate() === day;

  if (!isToday && now > target) {
    target = new Date(currentYear + 1, monthZeroIndexed, day, 0, 0, 0);
  }
  return { target, isToday };
}

function updateSingleCountdown(monthZeroIndexed, day, ids, containerId) {
  const { target, isToday } = getNextTargetDate(monthZeroIndexed, day);
  const container = document.getElementById(containerId);
  if (!container) return;

  if (isToday) {
    container.innerHTML = `<div class="time-box" style="grid-column: span 4; padding: 8px;"><strong>É hoje! 🎉</strong></div>`;
    return;
  }

  const diff = Math.max(0, target - new Date());
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / 1000 / 60) % 60);
  const secs = Math.floor((diff / 1000) % 60);

  document.getElementById(ids.days).textContent = String(days).padStart(2, "0");
  document.getElementById(ids.hours).textContent = String(hours).padStart(2, "0");
  document.getElementById(ids.mins).textContent = String(mins).padStart(2, "0");
  document.getElementById(ids.secs).textContent = String(secs).padStart(2, "0");
}

function startCountdowns() {
  const tick = () => {
    updateSingleCountdown(
      11,
      25,
      { days: "natal-days", hours: "natal-hours", mins: "natal-mins", secs: "natal-secs" },
      "countdown-natal"
    );
    updateSingleCountdown(
      1,
      28,
      { days: "bday-days", hours: "bday-hours", mins: "bday-mins", secs: "bday-secs" },
      "countdown-bday"
    );
  };
  tick();
  setInterval(tick, 1000);
}

// =====================================================================
// CARREGAMENTO DE DADOS & TEMPO REAL
// =====================================================================
async function loadAllData() {
  const loadingEl = document.getElementById("loading-state");

  try {
    const [settingsRes, catRes, itemsRes] = await Promise.all([
      sb.from("wishlist_settings").select("*").eq("id", 1).maybeSingle(),
      sb.from("wishlist_categories").select("*").order("sort_order", { ascending: true }).order("name", { ascending: true }),
      sb.from("wishlist_items").select("*").order("created_at", { ascending: false })
    ]);

    if (settingsRes.data) {
      state.settings = settingsRes.data;
    }
    state.categories = catRes.data || [];
    state.items = itemsRes.data || [];

    renderPixBanner();
    renderCategoriesBar();
    renderProductsGrid();

    if (state.selectedItem && !document.getElementById("modal-product").classList.contains("hidden")) {
      const updatedItem = state.items.find((i) => i.id === state.selectedItem.id);
      if (updatedItem && JSON.stringify(updatedItem) !== JSON.stringify(state.selectedItem)) {
        const isTypingNote = !document.getElementById("reserve-step-2").classList.contains("hidden");
        const remaining = Math.max(0, Number(updatedItem.total_qty || 1) - Number(updatedItem.reserved_count || 0));
        if (!isTypingNote || remaining === 0) {
          openProductModal(updatedItem);
        }
      }
    }

    if (state.session) {
      await loadReservationsForAdmin();
      renderAdminCategories();
      renderAdminProductsList();
      populateAdminSettingsForm();
    }
  } catch (err) {
    console.error("Erro ao carregar dados:", err);
  } finally {
    if (loadingEl) loadingEl.classList.add("hidden");
  }
}

function subscribeRealtime() {
  const connectChannel = () => {
    sb.removeAllChannels();
    sb.channel("wishlist-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "wishlist_items" }, () => {
        loadAllData();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "wishlist_categories" }, () => {
        loadAllData();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "wishlist_settings" }, () => {
        loadAllData();
      })
      .subscribe();
  };

  connectChannel();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      connectChannel();
      loadAllData();
    }
  });

  window.addEventListener("focus", () => loadAllData());
  window.addEventListener("online", () => {
    connectChannel();
    loadAllData();
  });

  setInterval(() => {
    if (document.visibilityState === "visible") {
      loadAllData();
    }
  }, 10000);
}

// =====================================================================
// RENDERIZAÇÃO DA INTERFACE PÚBLICA
// =====================================================================
function renderPixBanner() {
  document.getElementById("pix-banner-text").textContent =
    state.settings.pix_message ||
    "Caso queira ajudar com alguma quantia em dinheiro ou me presentear com qualquer valor simbólico via Pix:";
  document.getElementById("pix-key-text").textContent =
    state.settings.pix_key || "Chave Pix ainda não configurada";
}

function renderCategoriesBar() {
  const bar = document.getElementById("categories-bar");
  const allBtn = `<button type="button" class="cat-pill ${state.activeCategory === "all" ? "active" : ""}" data-cat="all">Todas</button>`;

  const catBtns = state.categories
    .map(
      (cat) => `
      <button type="button" class="cat-pill ${state.activeCategory === cat.id ? "active" : ""}" data-cat="${cat.id}">
        ${escapeHtml(cat.name)}
      </button>`
    )
    .join("");

  bar.innerHTML = allBtn + catBtns;

  bar.querySelectorAll(".cat-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeCategory = btn.dataset.cat;
      renderCategoriesBar();
      renderProductsGrid();
    });
  });
}

function formatPrice(val) {
  const num = Number(val || 0);
  return num.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatOccasionsList(occasionsArr) {
  if (!Array.isArray(occasionsArr) || occasionsArr.length === 0) return "Geral";
  return occasionsArr.map((o) => OCCASION_LABELS[o] || o).join(" • ");
}

function getCategoryName(catId) {
  const found = state.categories.find((c) => c.id === catId);
  return found ? found.name : "";
}

function renderProductsGrid() {
  const grid = document.getElementById("products-grid");
  const emptyState = document.getElementById("empty-state");

  let filtered = state.items.filter((item) => {
    const occasions = Array.isArray(item.occasions) ? item.occasions : [];
    if (state.activeOccasion === "todos") return true;
    return occasions.includes(state.activeOccasion);
  });

  if (state.activeCategory !== "all") {
    filtered = filtered.filter((item) => item.category_id === state.activeCategory);
  }

  if (state.sortBy === "price_asc") {
    filtered.sort((a, b) => Number(a.avg_price) - Number(b.avg_price));
  } else if (state.sortBy === "price_desc") {
    filtered.sort((a, b) => Number(b.avg_price) - Number(a.avg_price));
  }

  if (filtered.length === 0) {
    grid.innerHTML = "";
    emptyState.classList.remove("hidden");
    return;
  }

  emptyState.classList.add("hidden");

  grid.innerHTML = filtered
    .map((item) => {
      const totalQty = Number(item.total_qty || 1);
      const reservedCount = Number(item.reserved_count || 0);
      const remaining = Math.max(0, totalQty - reservedCount);
      const isReserved = remaining === 0;
      const coverPhoto =
        Array.isArray(item.photos) && item.photos.length > 0 ? item.photos[0] : PLACEHOLDER_IMG;
      const catName = getCategoryName(item.category_id);

      let leftBadge = "";
      if (isReserved) {
        leftBadge = `<span class="badge badge-reserved">Já garantido</span>`;
      } else if (item.is_priority) {
        leftBadge = `<span class="badge">Quero muito ⭐</span>`;
      }

      let rightBadge = "";
      if (!isReserved && totalQty > 1) {
        rightBadge = `<span class="badge badge-qty">Restam ${remaining} de ${totalQty}</span>`;
      }

      return `
        <article class="product-card ${isReserved ? "is-reserved" : ""}">
          <div class="card-image-wrap">
            <img src="${escapeHtml(coverPhoto)}" alt="${escapeHtml(item.name)}" loading="lazy" />
            <div class="card-badges">
              <div>${leftBadge}</div>
              <div>${rightBadge}</div>
            </div>
          </div>
          <div class="card-body">
            ${catName ? `<span class="card-category-label">${escapeHtml(catName)}</span>` : ""}
            <h3 class="card-title">${escapeHtml(item.name)}</h3>
            <p class="card-price">Preço médio: ~ ${formatPrice(item.avg_price)}</p>
            <div class="card-footer">
              <button type="button" class="btn btn-outline btn-full btn-view-details" data-item-id="${item.id}">
                Ver detalhes
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll(".btn-view-details").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = state.items.find((i) => i.id === btn.dataset.itemId);
      if (item) openProductModal(item);
    });
  });
}

// =====================================================================
// MODAL DE DETALHES DO PRODUTO & RESERVA + E-MAIL AUTOMÁTICO
// =====================================================================
function openProductModal(item) {
  state.selectedItem = item;
  const totalQty = Number(item.total_qty || 1);
  const reservedCount = Number(item.reserved_count || 0);
  const remaining = Math.max(0, totalQty - reservedCount);
  const isReserved = remaining === 0;

  const photos = Array.isArray(item.photos) && item.photos.length > 0 ? item.photos : [PLACEHOLDER_IMG];
  const mainImg = document.getElementById("detail-main-img");
  const thumbsEl = document.getElementById("detail-thumbs");

  mainImg.src = photos[0];
  mainImg.alt = item.name;
  mainImg.style.filter = isReserved ? "grayscale(100%)" : "none";

  if (photos.length > 1) {
    thumbsEl.innerHTML = photos
      .map(
        (url, idx) => `
        <button type="button" class="thumb-btn ${idx === 0 ? "active" : ""}" data-photo-url="${escapeHtml(url)}">
          <img src="${escapeHtml(url)}" alt="Miniatura ${idx + 1}" />
        </button>`
      )
      .join("");

    thumbsEl.querySelectorAll(".thumb-btn").forEach((tBtn) => {
      tBtn.addEventListener("click", () => {
        mainImg.src = tBtn.dataset.photoUrl;
        thumbsEl.querySelectorAll(".thumb-btn").forEach((b) => b.classList.remove("active"));
        tBtn.classList.add("active");
      });
    });
  } else {
    thumbsEl.innerHTML = "";
  }

  const badgesEl = document.getElementById("detail-badges");
  let badgesHtml = `<span class="badge badge-occasion">${escapeHtml(formatOccasionsList(item.occasions))}</span>`;
  if (isReserved) {
    badgesHtml += `<span class="badge badge-reserved">Já garantido</span>`;
  } else {
    if (item.is_priority) badgesHtml += `<span class="badge">Quero muito ⭐</span>`;
    if (totalQty > 1) badgesHtml += `<span class="badge badge-qty">Restam ${remaining} de ${totalQty}</span>`;
  }
  badgesEl.innerHTML = badgesHtml;

  document.getElementById("detail-title").textContent = item.name;
  document.getElementById("detail-price").textContent = `Preço médio: ~ ${formatPrice(item.avg_price)}`;

  const splitBox = document.getElementById("detail-split-tip");
  if (item.can_split && !isReserved) {
    splitBox.classList.remove("hidden");
  } else {
    splitBox.classList.add("hidden");
  }

  const notesBox = document.getElementById("detail-notes-box");
  if (item.notes && item.notes.trim() !== "") {
    document.getElementById("detail-notes").textContent = item.notes;
    notesBox.classList.remove("hidden");
  } else {
    notesBox.classList.add("hidden");
  }

  const linksBox = document.getElementById("detail-links-box");
  const linksList = document.getElementById("detail-links-list");
  const links = Array.isArray(item.links) ? item.links.filter((l) => l && l.url) : [];

  if (links.length > 0 && !isReserved) {
    linksList.innerHTML = links
      .map(
        (link, i) => `
        <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" class="store-link-btn">
          <span>${escapeHtml(link.label || `Opção de loja ${i + 1}`)}</span>
          <span>Abrir link ↗</span>
        </a>`
      )
      .join("");
    linksBox.classList.remove("hidden");
  } else {
    linksBox.classList.add("hidden");
  }

  const step1 = document.getElementById("reserve-step-1");
  const step2 = document.getElementById("reserve-step-2");
  const soldOut = document.getElementById("reserve-sold-out");

  const summaryUser = document.getElementById("reserve-summary-user");
  if (state.guest.anon) {
    summaryUser.textContent = `Anônimo(a) • ${state.guest.email}`;
  } else if (state.guest.name) {
    summaryUser.textContent = `${state.guest.name} (${state.guest.email})`;
  } else {
    summaryUser.textContent = state.guest.email;
  }
  document.getElementById("reserve-note-input").value = "";

  step2.classList.add("hidden");
  if (isReserved) {
    step1.classList.add("hidden");
    soldOut.classList.remove("hidden");
  } else {
    step1.classList.remove("hidden");
    soldOut.classList.add("hidden");
  }

  openModal("modal-product");
}

async function sendAutomaticConfirmationEmail(item, guestEmail, guestName) {
  if (!window.emailjs || !EMAILJS_PUBLIC_KEY) {
    return false;
  }

  const links = Array.isArray(item.links) ? item.links.filter((l) => l && l.url) : [];
  const linksText =
    links.length > 0
      ? links.map((l, i) => `${l.label || `Loja ${i + 1}`}: ${l.url}`).join("\n")
      : "Sem link específico cadastrado (veja as observações acima).";

  const templateParams = {
    to_email: guestEmail,
    guest_greeting: guestName ? `, ${guestName}` : "",
    item_name: item.name,
    occasions_text: formatOccasionsList(item.occasions),
    item_price: `~ ${formatPrice(item.avg_price)}`,
    item_notes: item.notes && item.notes.trim() !== "" ? item.notes : "Nenhuma observação adicional.",
    item_links: linksText,
    site_url: window.location.origin + window.location.pathname
  };

  try {
    await window.emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, templateParams);
    return true;
  } catch (err) {
    console.error("Erro ao enviar e-mail automático:", err);
    return false;
  }
}

async function confirmReservation(e) {
  e.preventDefault();
  if (!state.selectedItem) return;

  if (!state.guest.email) {
    closeModal("modal-product");
    syncScreenView();
    return;
  }

  const btn = document.getElementById("btn-confirm-reserve");
  const note = document.getElementById("reserve-note-input").value.trim();

  btn.disabled = true;
  btn.textContent = "Confirmando...";

  try {
    const itemSnapshot = { ...state.selectedItem };
    const effectiveName = state.guest.anon ? "" : state.guest.name;

    const { error } = await sb.rpc("reserve_wishlist_item", {
      p_item_id: itemSnapshot.id,
      p_note: note,
      p_guest_email: state.guest.email,
      p_guest_name: effectiveName
    });

    if (error) throw error;

    const emailSent = await sendAutomaticConfirmationEmail(
      itemSnapshot,
      state.guest.email,
      effectiveName
    );

    closeModal("modal-product");
    if (emailSent) {
      showToast("Presente reservado! Enviamos os detalhes e links para o seu e-mail.");
    } else {
      showToast("Presente reservado! Você pode ver os links em 'Meu Perfil'.");
    }
    await loadAllData();
  } catch (err) {
    console.error(err);
    showToast("Não foi possível reservar. Talvez alguém tenha acabado de reservar antes.");
    await loadAllData();
  } finally {
    btn.disabled = false;
    btn.textContent = "Confirmar que vou dar esse";
  }
}

// =====================================================================
// MODAL MEU PERFIL & MEUS PRESENTES
// =====================================================================
function openProfileModal() {
  if (!state.guest.email) {
    syncScreenView();
    return;
  }

  const nameEl = document.getElementById("profile-modal-name");
  if (state.guest.anon) {
    nameEl.textContent = "Anônimo(a)";
  } else if (state.guest.name) {
    nameEl.textContent = state.guest.name;
  } else {
    nameEl.textContent = "Convidado(a)";
  }

  document.getElementById("profile-modal-email").textContent = state.guest.email;

  openModal("modal-profile");
  fetchMyGifts(state.guest.email);
}

async function fetchMyGifts(email) {
  const resultsEl = document.getElementById("my-gifts-results");
  resultsEl.innerHTML = `<p class="modal-subtitle">Carregando seus presentes reservados...</p>`;

  try {
    const { data, error } = await sb.rpc("get_my_reservations", {
      p_email: email
    });

    if (error) throw error;

    if (!data || data.length === 0) {
      resultsEl.innerHTML = `<p class="modal-subtitle">Você ainda não reservou nenhum presente. Quando clicar em "Vou dar esse!", ele aparecerá aqui com todos os links.</p>`;
      return;
    }

    resultsEl.innerHTML = data
      .map((row) => {
        const thumb =
          Array.isArray(row.photos) && row.photos.length > 0 ? row.photos[0] : PLACEHOLDER_IMG;
        const links = Array.isArray(row.links) ? row.links.filter((l) => l && l.url) : [];
        const linksHtml =
          links.length > 0
            ? `<div class="links-list" style="margin-top: 8px;">
                ${links
                  .map(
                    (l, idx) => `
                    <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="store-link-btn">
                      <span>${escapeHtml(l.label || `Opção de loja ${idx + 1}`)}</span>
                      <span>Abrir link ↗</span>
                    </a>`
                  )
                  .join("")}
               </div>`
            : "";

        return `
          <div class="my-gift-card">
            <img src="${escapeHtml(thumb)}" alt="${escapeHtml(row.item_name)}" class="my-gift-thumb" />
            <div class="my-gift-body">
              <h4>${escapeHtml(row.item_name)}</h4>
              <div class="my-gift-meta">
                <span class="badge badge-occasion">${escapeHtml(formatOccasionsList(row.occasions))}</span>
                <span style="font-size: 0.84rem; color: var(--text-muted);">Preço médio: ~ ${formatPrice(row.avg_price)}</span>
              </div>
              ${row.notes ? `<div class="my-gift-notes">${escapeHtml(row.notes)}</div>` : ""}
              ${linksHtml}
            </div>
          </div>
        `;
      })
      .join("");
  } catch (err) {
    console.error(err);
    resultsEl.innerHTML = `<p class="error-text">Erro ao carregar seus presentes. Tente novamente.</p>`;
  }
}

// =====================================================================
// MODAL MINHAS MEDIDAS E GOSTOS
// =====================================================================
function openPreferencesModal() {
  const listEl = document.getElementById("preferences-list");
  const prefs = Array.isArray(state.settings.preferences_json)
    ? state.settings.preferences_json
    : [];

  if (prefs.length === 0) {
    listEl.innerHTML = `<p class="modal-subtitle">Nenhuma medida ou preferência cadastrada ainda.</p>`;
  } else {
    listEl.innerHTML = prefs
      .map(
        (p) => `
        <div class="pref-row">
          <strong>${escapeHtml(p.label)}</strong>
          <span>${escapeHtml(p.value)}</span>
        </div>`
      )
      .join("");
  }
  openModal("modal-preferences");
}

// =====================================================================
// ÁREA ADMINISTRATIVA (AUTENTICAÇÃO & CRUD)
// =====================================================================
async function checkAuthSession() {
  const { data } = await sb.auth.getSession();
  state.session = data.session;
  updateAdminViewState();

  sb.auth.onAuthStateChange((_event, session) => {
    state.session = session;
    updateAdminViewState();
  });
}

function updateAdminViewState() {
  const loginView = document.getElementById("admin-login-view");
  const dashView = document.getElementById("admin-dashboard-view");

  if (state.session) {
    loginView.classList.add("hidden");
    dashView.classList.remove("hidden");
    populateCategorySelect();
    renderAdminCategories();
    renderAdminProductsList();
    loadReservationsForAdmin();
    populateAdminSettingsForm();
  } else {
    loginView.classList.remove("hidden");
    dashView.classList.add("hidden");
  }
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const email = document.getElementById("admin-email").value.trim();
  const password = document.getElementById("admin-password").value;
  const errEl = document.getElementById("admin-login-error");
  const btn = document.getElementById("btn-admin-login-submit");

  errEl.classList.add("hidden");
  btn.disabled = true;
  btn.textContent = "Entrando...";

  const { error } = await sb.auth.signInWithPassword({ email, password });

  btn.disabled = false;
  btn.textContent = "Entrar no Painel";

  if (error) {
    errEl.textContent = "E-mail ou senha incorretos.";
    errEl.classList.remove("hidden");
  } else {
    showToast("Login realizado!");
  }
}

async function handleAdminLogout() {
  await sb.auth.signOut();
  closeModal("modal-admin");
  showToast("Você saiu do painel.");
}

function populateCategorySelect() {
  const select = document.getElementById("prod-category");
  select.innerHTML = state.categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join("");
}

function addLinkRow(label = "", url = "") {
  const container = document.getElementById("admin-links-container");
  const row = document.createElement("div");
  row.className = "dynamic-row";
  row.innerHTML = `
    <input type="text" class="link-label-input" placeholder="Ex: Shopee / Amazon" value="${escapeHtml(label)}" />
    <input type="url" class="link-url-input" placeholder="https://..." value="${escapeHtml(url)}" />
    <button type="button" class="btn btn-danger btn-sm" title="Remover">&times;</button>
  `;
  row.querySelector("button").addEventListener("click", () => row.remove());
  container.appendChild(row);
}

function renderExistingPhotosChips() {
  const container = document.getElementById("admin-existing-photos");
  container.innerHTML = state.editingPhotos
    .map(
      (url, idx) => `
      <div class="admin-photo-chip">
        <img src="${escapeHtml(url)}" alt="Foto ${idx + 1}" />
        <button type="button" data-remove-idx="${idx}" title="Remover foto">&times;</button>
      </div>`
    )
    .join("");

  container.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.removeIdx);
      state.editingPhotos.splice(idx, 1);
      renderExistingPhotosChips();
    });
  });
}

function resetProductForm() {
  document.getElementById("product-form").reset();
  document.getElementById("prod-id").value = "";
  document.getElementById("product-form-heading").textContent = "Adicionar novo presente";
  document.getElementById("prod-max-qty-group").classList.add("hidden");
  document.getElementById("btn-cancel-edit-product").classList.add("hidden");
  document.getElementById("admin-links-container").innerHTML = "";
  state.editingPhotos = [];
  renderExistingPhotosChips();
  addLinkRow();
}

function startEditProduct(item) {
  document.getElementById("prod-id").value = item.id;
  document.getElementById("product-form-heading").textContent = `Editando: ${item.name}`;
  document.getElementById("prod-name").value = item.name;
  document.getElementById("prod-price").value = item.avg_price;
  document.getElementById("prod-category").value = item.category_id || "";

  const occasions = Array.isArray(item.occasions) ? item.occasions : [];
  document.querySelectorAll('input[name="prod-occasion"]').forEach((cb) => {
    cb.checked = occasions.includes(cb.value);
  });

  const totalQty = Number(item.total_qty || 1);
  if (totalQty > 1) {
    document.getElementById("prod-qty-type").value = "multiple";
    document.getElementById("prod-max-qty").value = totalQty;
    document.getElementById("prod-max-qty-group").classList.remove("hidden");
  } else {
    document.getElementById("prod-qty-type").value = "single";
    document.getElementById("prod-max-qty-group").classList.add("hidden");
  }

  document.getElementById("prod-priority").checked = Boolean(item.is_priority);
  document.getElementById("prod-can-split").checked = Boolean(item.can_split);
  document.getElementById("prod-notes").value = item.notes || "";

  state.editingPhotos = Array.isArray(item.photos) ? [...item.photos] : [];
  renderExistingPhotosChips();

  const linksContainer = document.getElementById("admin-links-container");
  linksContainer.innerHTML = "";
  const links = Array.isArray(item.links) ? item.links : [];
  if (links.length > 0) {
    links.forEach((l) => addLinkRow(l.label, l.url));
  } else {
    addLinkRow();
  }

  document.getElementById("btn-cancel-edit-product").classList.remove("hidden");
  document.getElementById("product-form").scrollIntoView({ behavior: "smooth" });
}

async function uploadSelectedPhotos(fileList) {
  const uploadedUrls = [];
  for (const file of fileList) {
    const ext = file.name.split(".").pop();
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;
    const { error } = await sb.storage.from("wishlist-images").upload(fileName, file);
    if (error) throw error;

    const { data } = sb.storage.from("wishlist-images").getPublicUrl(fileName);
    uploadedUrls.push(data.publicUrl);
  }
  return uploadedUrls;
}

async function handleSaveProduct(e) {
  e.preventDefault();
  const btn = document.getElementById("btn-save-product");

  const occasions = Array.from(
    document.querySelectorAll('input[name="prod-occasion"]:checked')
  ).map((cb) => cb.value);

  if (occasions.length === 0) {
    showToast("Selecione pelo menos uma aba (Natal, Aniversário ou Sem data).");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Salvando...";

  try {
    const filesInput = document.getElementById("prod-photos-input");
    const newPhotoUrls =
      filesInput.files.length > 0 ? await uploadSelectedPhotos(filesInput.files) : [];

    const finalPhotos = [...state.editingPhotos, ...newPhotoUrls];

    const links = [];
    document.querySelectorAll("#admin-links-container .dynamic-row").forEach((row) => {
      const label = row.querySelector(".link-label-input").value.trim();
      const url = row.querySelector(".link-url-input").value.trim();
      if (url) {
        links.push({ label: label || "Link da loja", url });
      }
    });

    const qtyType = document.getElementById("prod-qty-type").value;
    const totalQty =
      qtyType === "multiple" ? Math.max(2, Number(document.getElementById("prod-max-qty").value)) : 1;

    const payload = {
      name: document.getElementById("prod-name").value.trim(),
      avg_price: Number(document.getElementById("prod-price").value),
      category_id: document.getElementById("prod-category").value || null,
      occasions,
      total_qty: totalQty,
      is_priority: document.getElementById("prod-priority").checked,
      can_split: document.getElementById("prod-can-split").checked,
      notes: document.getElementById("prod-notes").value.trim(),
      photos: finalPhotos,
      links
    };

    const editId = document.getElementById("prod-id").value;
    if (editId) {
      const { error } = await sb.from("wishlist_items").update(payload).eq("id", editId);
      if (error) throw error;
      showToast("Presente atualizado!");
    } else {
      const { error } = await sb.from("wishlist_items").insert([payload]);
      if (error) throw error;
      showToast("Presente adicionado à lista!");
    }

    resetProductForm();
    await loadAllData();
  } catch (err) {
    console.error(err);
    showToast(`Erro ao salvar: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = "Salvar Presente";
  }
}

function renderAdminProductsList() {
  const listEl = document.getElementById("admin-products-list");
  if (state.items.length === 0) {
    listEl.innerHTML = `<p class="modal-subtitle">Nenhum presente cadastrado ainda.</p>`;
    return;
  }

  listEl.innerHTML = state.items
    .map((item) => {
      const thumb =
        Array.isArray(item.photos) && item.photos.length > 0 ? item.photos[0] : PLACEHOLDER_IMG;
      return `
        <div class="admin-item-row">
          <div class="admin-item-left">
            <img src="${escapeHtml(thumb)}" alt="" class="admin-item-thumb" />
            <div class="admin-item-meta">
              <h4>${escapeHtml(item.name)}</h4>
              <span>${formatPrice(item.avg_price)} • Reservados: ${item.reserved_count}/${item.total_qty}</span>
            </div>
          </div>
          <div class="admin-item-actions">
            <button type="button" class="btn btn-outline btn-sm btn-edit-prod" data-id="${item.id}">Editar</button>
            <button type="button" class="btn btn-danger btn-sm btn-del-prod" data-id="${item.id}">Excluir</button>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll(".btn-edit-prod").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = state.items.find((i) => i.id === btn.dataset.id);
      if (item) startEditProduct(item);
    });
  });

  listEl.querySelectorAll(".btn-del-prod").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Tem certeza que deseja excluir este presente?")) return;
      const { error } = await sb.from("wishlist_items").delete().eq("id", btn.dataset.id);
      if (error) {
        showToast("Erro ao excluir item.");
      } else {
        showToast("Presente excluído.");
        await loadAllData();
      }
    });
  });
}

async function loadReservationsForAdmin() {
  const { data, error } = await sb
    .from("wishlist_reservations")
    .select("*, wishlist_items(name)")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    return;
  }

  state.reservations = data || [];
  document.getElementById("won-count-badge").textContent = state.reservations.length;

  const listEl = document.getElementById("admin-won-list");
  if (state.reservations.length === 0) {
    listEl.innerHTML = `<p class="modal-subtitle">Nenhum presente reservado ainda.</p>`;
    return;
  }

  listEl.innerHTML = state.reservations
    .map((res) => {
      const itemName = res.wishlist_items ? res.wishlist_items.name : "Item removido";
      const dateStr = new Date(res.created_at).toLocaleString("pt-BR");
      return `
        <div class="won-card">
          <div>
            <strong>${escapeHtml(itemName)}</strong>
            <div style="font-size: 0.78rem; color: var(--text-muted);">Reservado em ${dateStr}</div>
            ${
              res.note
                ? `<div class="won-note-quote">"${escapeHtml(res.note)}"</div>`
                : `<div style="font-size: 0.82rem; color: var(--text-muted); margin-top: 4px;">Sem bilhetinho deixado.</div>`
            }
          </div>
          <button type="button" class="btn btn-danger btn-sm btn-unreserve" data-res-id="${res.id}">
            Desfazer reserva
          </button>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll(".btn-unreserve").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Deseja desfazer esta reserva e liberar o presente novamente no site?")) return;
      const { error: unresErr } = await sb.rpc("unreserve_wishlist_item", {
        p_reservation_id: btn.dataset.resId
      });
      if (unresErr) {
        showToast("Erro ao desfazer reserva.");
      } else {
        showToast("Reserva desfeita! O item voltou a ficar disponível.");
        await loadAllData();
      }
    });
  });
}

function renderAdminCategories() {
  const listEl = document.getElementById("admin-categories-list");
  listEl.innerHTML = state.categories
    .map(
      (cat) => `
      <div class="admin-item-row">
        <strong>${escapeHtml(cat.name)}</strong>
        <div class="admin-item-actions">
          <button type="button" class="btn btn-outline btn-sm btn-rename-cat" data-id="${cat.id}" data-name="${escapeHtml(cat.name)}">Renomear</button>
          <button type="button" class="btn btn-danger btn-sm btn-del-cat" data-id="${cat.id}">Excluir</button>
        </div>
      </div>`
    )
    .join("");

  listEl.querySelectorAll(".btn-rename-cat").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const newName = prompt("Novo nome para a categoria:", btn.dataset.name);
      if (!newName || !newName.trim()) return;
      const { error } = await sb
        .from("wishlist_categories")
        .update({ name: newName.trim() })
        .eq("id", btn.dataset.id);
      if (!error) {
        showToast("Categoria renomeada!");
        await loadAllData();
      }
    });
  });

  listEl.querySelectorAll(".btn-del-cat").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Excluir esta categoria?")) return;
      const { error } = await sb.from("wishlist_categories").delete().eq("id", btn.dataset.id);
      if (!error) {
        showToast("Categoria excluída.");
        await loadAllData();
      }
    });
  });
}

async function handleAddCategory(e) {
  e.preventDefault();
  const input = document.getElementById("new-category-name");
  const name = input.value.trim();
  if (!name) return;

  const { error } = await sb.from("wishlist_categories").insert([{ name, sort_order: state.categories.length + 1 }]);
  if (!error) {
    input.value = "";
    showToast("Categoria adicionada!");
    await loadAllData();
  }
}

function addPreferenceRow(label = "", value = "") {
  const container = document.getElementById("admin-preferences-container");
  const row = document.createElement("div");
  row.className = "dynamic-row";
  row.innerHTML = `
    <input type="text" class="pref-label-input" placeholder="Ex: Tamanho de roupa" value="${escapeHtml(label)}" />
    <input type="text" class="pref-value-input" placeholder="Ex: M / 40" value="${escapeHtml(value)}" />
    <button type="button" class="btn btn-danger btn-sm" title="Remover">&times;</button>
  `;
  row.querySelector("button").addEventListener("click", () => row.remove());
  container.appendChild(row);
}

function populateAdminSettingsForm() {
  document.getElementById("set-pix-message").value = state.settings.pix_message || "";
  document.getElementById("set-pix-key").value = state.settings.pix_key || "";

  const container = document.getElementById("admin-preferences-container");
  container.innerHTML = "";
  const prefs = Array.isArray(state.settings.preferences_json)
    ? state.settings.preferences_json
    : [];
  prefs.forEach((p) => addPreferenceRow(p.label, p.value));
}

async function handleSaveSettings(e) {
  e.preventDefault();
  const preferences_json = [];
  document.querySelectorAll("#admin-preferences-container .dynamic-row").forEach((row) => {
    const label = row.querySelector(".pref-label-input").value.trim();
    const value = row.querySelector(".pref-value-input").value.trim();
    if (label && value) {
      preferences_json.push({ label, value });
    }
  });

  const payload = {
    id: 1,
    pix_message: document.getElementById("set-pix-message").value.trim(),
    pix_key: document.getElementById("set-pix-key").value.trim(),
    preferences_json
  };

  const { error } = await sb
    .from("wishlist_settings")
    .upsert(payload, { onConflict: "id" });

  if (error) {
    showToast(`Erro: ${error.message}`);
  } else {
    showToast("Configurações e medidas atualizadas!");
    await loadAllData();
  }
}

// =====================================================================
// EVENTOS DA INTERFACE
// =====================================================================
function bindUIEvents() {
  // Alternar abas da tela inicial (Criar cadastro vs Já tenho cadastro)
  document.querySelectorAll(".gate-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".gate-tab-btn").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");

      const mode = btn.dataset.gateMode;
      if (mode === "register") {
        document.getElementById("gate-register-form").classList.remove("hidden");
        document.getElementById("gate-login-form").classList.add("hidden");
      } else {
        document.getElementById("gate-register-form").classList.add("hidden");
        document.getElementById("gate-login-form").classList.remove("hidden");
      }
    });
  });

  // Checkbox Anônimo
  document.getElementById("gate-reg-anon").addEventListener("change", (e) => {
    const nameInput = document.getElementById("gate-reg-name");
    if (e.target.checked) {
      nameInput.value = "";
      nameInput.disabled = true;
    } else {
      nameInput.disabled = false;
    }
  });

  // Submits da tela inicial
  document.getElementById("gate-register-form").addEventListener("submit", handleGateRegisterSubmit);
  document.getElementById("gate-login-form").addEventListener("submit", handleGateLoginSubmit);

  document.getElementById("btn-gate-open-admin").addEventListener("click", () => {
    resetProductForm();
    openModal("modal-admin");
  });

  // Perfil no topo direito
  document.getElementById("btn-open-profile").addEventListener("click", openProfileModal);
  document.getElementById("btn-switch-guest").addEventListener("click", handleLogoutGuest);

  // Pix
  document.getElementById("btn-copy-pix").addEventListener("click", async () => {
    const key = state.settings.pix_key;
    if (!key) return;
    await navigator.clipboard.writeText(key);
    const label = document.getElementById("btn-copy-pix-label");
    label.textContent = "Chave copiada!";
    showToast("Chave Pix copiada para a área de transferência!");
    setTimeout(() => {
      label.textContent = "Copiar chave Pix";
    }, 2500);
  });

  // Abas de ocasiões
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.activeOccasion = btn.dataset.occasion;
      renderProductsGrid();
    });
  });

  // Ordenação
  document.getElementById("sort-select").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    renderProductsGrid();
  });

  // Minhas medidas e gostos
  document.getElementById("btn-open-preferences").addEventListener("click", openPreferencesModal);

  // Reserva
  document.getElementById("btn-start-reserve").addEventListener("click", () => {
    document.getElementById("reserve-step-1").classList.add("hidden");
    document.getElementById("reserve-step-2").classList.remove("hidden");
  });

  document.getElementById("btn-cancel-reserve").addEventListener("click", () => {
    document.getElementById("reserve-step-2").classList.add("hidden");
    document.getElementById("reserve-step-1").classList.remove("hidden");
  });

  document.getElementById("reserve-step-2").addEventListener("submit", confirmReservation);

  // Admin
  document.getElementById("btn-open-admin").addEventListener("click", () => {
    resetProductForm();
    openModal("modal-admin");
  });

  document.getElementById("admin-login-form").addEventListener("submit", handleAdminLogin);
  document.getElementById("btn-admin-logout").addEventListener("click", handleAdminLogout);

  document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".admin-tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      const targetTab = btn.dataset.adminTab;
      document.querySelectorAll(".admin-panel-content").forEach((panel) => {
        panel.classList.add("hidden");
      });
      document.getElementById(`admin-tab-${targetTab}`).classList.remove("hidden");
    });
  });

  document.getElementById("prod-qty-type").addEventListener("change", (e) => {
    const group = document.getElementById("prod-max-qty-group");
    if (e.target.value === "multiple") {
      group.classList.remove("hidden");
    } else {
      group.classList.add("hidden");
    }
  });

  document.getElementById("btn-add-link-row").addEventListener("click", () => addLinkRow());
  document.getElementById("product-form").addEventListener("submit", handleSaveProduct);
  document.getElementById("btn-cancel-edit-product").addEventListener("click", resetProductForm);
  document.getElementById("category-form").addEventListener("submit", handleAddCategory);
  document.getElementById("btn-add-pref-row").addEventListener("click", () => addPreferenceRow());
  document.getElementById("settings-form").addEventListener("submit", handleSaveSettings);

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });
}

function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 3800);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
