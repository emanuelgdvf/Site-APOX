(() => {
  const TOKEN_KEY = "apox_admin_token_v1";

  const DEFAULT_DATA = {
    settings: {
      clubFullName: "Associação Apodiense de Xadrez",
      tagline: "Pensar. Planejar. Executar.",
      description: "Promovendo o xadrez em Apodi/RN desde 30/09/2024. Mais que um jogo, uma ferramenta para a vida.",
      instagram: "https://www.instagram.com/apox.clube/",
      updatedAt: "Atualizado em 23/12/2026"
    },
    posts: [
      {
        id: "post-2-copa-apox",
        title: "2ª Etapa Copa APOX de Xadrez",
        status: "Inscrições abertas",
        date: "30/08 (Domingo)",
        location: "A definir (em breve)",
        format: "Sistema Suíço · 6 rodadas · 10+5",
        schedule: "13:00 credenciamento · 13:30 congresso técnico · 14:00 1ª rodada",
        fees: "R$ 10,00 geral · R$ 5,00 sub-16 · Gratuito feminino",
        deadline: "Até 28/08 · ID LBX obrigatório",
        summary: "Estratégia, concentração e superação. Etapa válida pelo circuito oficial da Associação Apodiense de Xadrez.",
        link: ""
      }
    ],
    players: [],
    tournaments: [
      {
        id: "tourn-1-copa-apox",
        title: "1ª Etapa Copa APOX de Xadrez — 1º Torneio de Xadrez Rápido",
        date: "26/07",
        location: "Escola Estadual Prof. Antônio Dantas (AD)",
        format: "Sistema Suíço · 6 rodadas · 10+5",
        summary: "Etapa inaugural da Copa APOX de Xadrez em Apodi/RN. A classificação completa pode ser preenchida pela área de administrador.",
        participants: []
      }
    ],
    news: []
  };

  let state = clone(DEFAULT_DATA);
  let authToken = sessionStorage.getItem(TOKEN_KEY) || "";
  let isAdmin = false;
  let adminEmail = "";
  let emailDeliveryConfigured = false;
  let authorizedEmails = { email1: "", email2: "" };
  let pendingLoginEmail = "";
  let isSaving = false;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function makeId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    const trimmed = String(url || "").trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return "";
  }

  function authHeaders(extra = {}) {
    const headers = { ...extra };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    return headers;
  }

  let toastTimer;
  function showToast(message) {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  function getBadgeClass(status) {
    if (status === "Inscrições abertas") return "badge badge-open";
    if (status === "Confirmado") return "badge badge-confirmed";
    return "badge";
  }

  // Sincronização com o banco de dados D1 na nuvem
  async function loadFromServer() {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error("Falha ao carregar dados.");
      const json = await res.json();
      if (json && json.data) {
        state = {
          settings: { ...DEFAULT_DATA.settings, ...(json.data.settings || {}) },
          posts: Array.isArray(json.data.posts) ? json.data.posts : [],
          players: Array.isArray(json.data.players) ? json.data.players : [],
          tournaments: Array.isArray(json.data.tournaments) ? json.data.tournaments : [],
          news: Array.isArray(json.data.news) ? json.data.news : []
        };
      }
    } catch {
      showToast("Não foi possível conectar ao banco de dados agora.");
    }

    if (authToken) {
      try {
        const authRes = await fetch("/api/auth/check", { headers: authHeaders() });
        const authJson = await authRes.json();
        isAdmin = Boolean(authJson && authJson.authenticated);
        if (isAdmin) {
          adminEmail = authJson.email || "";
          emailDeliveryConfigured = Boolean(authJson.emailDeliveryConfigured);
          if (authJson.authorizedEmails) {
            authorizedEmails = {
              email1: authJson.authorizedEmails.email1 || "",
              email2: authJson.authorizedEmails.email2 || ""
            };
          }
        } else {
          authToken = "";
          adminEmail = "";
          sessionStorage.removeItem(TOKEN_KEY);
        }
      } catch {
        isAdmin = false;
      }
    }

    renderAll();
  }

  async function saveToServer(successMessage) {
    if (isSaving) return false;
    isSaving = true;
    const statusEl = document.getElementById("adminBannerStatusText");
    if (statusEl) statusEl.textContent = "Salvando no banco de dados...";

    try {
      const res = await fetch("/api/data", {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(state)
      });

      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        isAdmin = false;
        authToken = "";
        sessionStorage.removeItem(TOKEN_KEY);
        closeAdminModal();
        renderAdminState();
        showToast("Sessão expirada. Entre novamente como administrador.");
        return false;
      }
      if (!res.ok) {
        throw new Error(json.error || "Erro ao salvar no banco de dados.");
      }

      if (json.data) {
        state = json.data;
      }
      if (statusEl) statusEl.textContent = "Modo administrador ativo (salvo na nuvem — visível em todos os dispositivos)";
      renderAll();
      if (successMessage) showToast(successMessage);
      return true;
    } catch (err) {
      if (statusEl) statusEl.textContent = "Erro ao sincronizar — tente novamente";
      showToast(err.message || "Falha ao salvar no banco de dados.");
      return false;
    } finally {
      isSaving = false;
    }
  }

  // Renderização principal
  function renderAll() {
    renderSettings();
    renderPosts();
    renderRanking();
    renderTournaments();
    renderNews();
    renderAdminState();
    renderAdminLists();
  }

  function renderSettings() {
    const s = state.settings;
    document.getElementById("siteClubFullName").textContent = s.clubFullName;
    document.getElementById("siteTagline").textContent = s.tagline;
    document.getElementById("siteDescription").textContent = s.description;
    document.getElementById("siteUpdatedAt").textContent = s.updatedAt;

    const igLink = document.getElementById("siteInstagramLink");
    const safeIg = safeUrl(s.instagram);
    igLink.href = safeIg || "https://www.instagram.com/apox.clube/";
  }

  function renderPosts() {
    const container = document.getElementById("postsContainer");
    if (!state.posts.length) {
      container.innerHTML = `<div class="post-card"><p class="post-summary">Nenhum aviso ou próximo torneio publicado ainda. Use <strong>Entrar como administrador</strong> no rodapé para adicionar postagens.</p></div>`;
      return;
    }

    container.innerHTML = state.posts.map((post) => {
      const link = safeUrl(post.link);
      return `
        <article class="post-card">
          <div class="post-top">
            <h3 class="post-title">${escapeHtml(post.title)}</h3>
            <span class="${getBadgeClass(post.status)}">${escapeHtml(post.status || "Aviso")}</span>
          </div>
          <dl class="post-meta">
            ${post.date ? `<div><dt>Data</dt><dd>${escapeHtml(post.date)}</dd></div>` : ""}
            ${post.location ? `<div><dt>Local</dt><dd>${escapeHtml(post.location)}</dd></div>` : ""}
            ${post.format ? `<div><dt>Sistema / Ritmo</dt><dd>${escapeHtml(post.format)}</dd></div>` : ""}
            ${post.schedule ? `<div><dt>Horários</dt><dd>${escapeHtml(post.schedule)}</dd></div>` : ""}
            ${post.fees ? `<div><dt>Inscrições</dt><dd>${escapeHtml(post.fees)}</dd></div>` : ""}
            ${post.deadline ? `<div><dt>Prazo</dt><dd>${escapeHtml(post.deadline)}</dd></div>` : ""}
          </dl>
          ${post.summary ? `<p class="post-summary">${escapeHtml(post.summary)}</p>` : ""}
          ${link ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Fazer inscrição</a>` : ""}
        </article>
      `;
    }).join("");
  }

  function getSortedPlayers() {
    return [...state.players].sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
  }

  function renderRanking() {
    const tbody = document.getElementById("rankingBody");
    const countEl = document.getElementById("rankingCount");
    const query = document.getElementById("rankingSearch").value.trim().toLowerCase();
    const cat = document.getElementById("rankingCategoryFilter").value;

    const sorted = getSortedPlayers();
    const filtered = sorted.filter((p) => {
      const matchCat = cat === "all" || p.category === cat;
      const matchQuery = !query ||
        String(p.name || "").toLowerCase().includes(query) ||
        String(p.lbx || "").toLowerCase().includes(query);
      return matchCat && matchQuery;
    });

    countEl.textContent = `${filtered.length} ${filtered.length === 1 ? "jogador" : "jogadores"}`;

    if (!state.players.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-cell">
            Nenhum jogador cadastrado ainda. Use <strong>Entrar como administrador</strong> no rodapé para adicionar os participantes oficiais e seus ratings.
          </td>
        </tr>
      `;
      return;
    }

    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-cell">Nenhum jogador encontrado com esse filtro.</td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered.map((player) => {
      const rank = sorted.indexOf(player) + 1;
      return `
        <tr>
          <td class="col-num"><strong>${rank}º</strong></td>
          <td><strong>${escapeHtml(player.name)}</strong></td>
          <td>${escapeHtml(player.lbx || "—")}</td>
          <td>${escapeHtml(player.category || "Absoluto")}</td>
          <td class="col-num">${Number(player.games) || 0}</td>
          <td class="col-num"><span class="rating-pill">${Number(player.rating) || 0}</span></td>
        </tr>
      `;
    }).join("");
  }

  function renderTournaments() {
    const container = document.getElementById("tournamentsContainer");
    if (!state.tournaments.length) {
      container.innerHTML = `<div class="tournament-card"><div class="tournament-body"><p class="tournament-summary">Nenhum torneio registrado ainda.</p></div></div>`;
      return;
    }

    container.innerHTML = state.tournaments.map((t, idx) => {
      const parts = Array.isArray(t.participants)
        ? [...t.participants].sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999))
        : [];

      const rowsHtml = parts.length
        ? parts.map((pt) => {
            const delta = String(pt.delta || "").trim();
            const deltaClass = delta.startsWith("+") ? "delta-pos" : delta.startsWith("-") ? "delta-neg" : "";
            return `
              <tr>
                <td class="col-num"><strong>${escapeHtml(pt.pos)}º</strong></td>
                <td>${escapeHtml(pt.name)}</td>
                <td class="col-num">${escapeHtml(pt.points || "—")}</td>
                <td class="col-num ${deltaClass}">${escapeHtml(delta || "—")}</td>
              </tr>
            `;
          }).join("")
        : `<tr><td colspan="4" class="empty-cell">Classificação ainda não preenchida. Adicione os participantes pelo painel administrativo.</td></tr>`;

      return `
        <details class="tournament-card" ${idx === 0 ? "open" : ""}>
          <summary>
            <div class="tournament-head">
              <h3>${escapeHtml(t.title)}</h3>
              <div class="tournament-meta">
                ${escapeHtml([t.date, t.location, t.format].filter(Boolean).join(" · "))}
              </div>
            </div>
            <span class="tournament-toggle">Classificação (${parts.length})</span>
          </summary>
          <div class="tournament-body">
            ${t.summary ? `<p class="tournament-summary">${escapeHtml(t.summary)}</p>` : ""}
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="col-num">Pos.</th>
                    <th>Jogador</th>
                    <th class="col-num">Pontos</th>
                    <th class="col-num">Rating</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          </div>
        </details>
      `;
    }).join("");
  }

  function renderNews() {
    const container = document.getElementById("newsContainer");
    if (!container) return;
    if (!state.news.length) {
      container.innerHTML = `<article class="news-card"><div class="news-body"><p class="news-content">Nenhuma publicação geral ainda. Use <strong>Entrar como administrador</strong> no rodapé e acesse <strong>Mural / Gerais</strong> para postar novidades, avisos ou curiosidades.</p></div></article>`;
      return;
    }

    container.innerHTML = state.news.map((item) => {
      const imgUrl = safeUrl(item.image);
      const linkUrl = safeUrl(item.link);
      return `
        <article class="news-card">
          ${imgUrl ? `<img class="news-image" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.title)}" loading="lazy">` : ""}
          <div class="news-body">
            <div class="news-meta">
              <span class="badge">${escapeHtml(item.category || "Novidade")}</span>
              ${item.date ? `<span class="news-date">${escapeHtml(item.date)}</span>` : ""}
            </div>
            <h3 class="news-title">${escapeHtml(item.title)}</h3>
            <p class="news-content">${escapeHtml(item.content)}</p>
            ${linkUrl ? `<a class="btn btn-outline-wine btn-sm" href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer">Ver publicação</a>` : ""}
          </div>
        </article>
      `;
    }).join("");
  }

  function renderAdminState() {
    document.getElementById("adminBanner").hidden = !isAdmin;
    const statusEl = document.getElementById("adminBannerStatusText");
    if (statusEl && isAdmin && !isSaving) {
      statusEl.textContent = adminEmail
        ? `Modo administrador ativo (${adminEmail})`
        : "Modo administrador ativo (salvo na nuvem — visível em todos os dispositivos)";
    }
    const footerAdminBtn = document.getElementById("btnFooterAdmin");
    if (footerAdminBtn) {
      footerAdminBtn.textContent = isAdmin ? "Abrir painel administrativo" : "Entrar como administrador";
    }
    document.querySelectorAll(".admin-only").forEach((el) => {
      el.hidden = !isAdmin;
    });
  }

  function renderAdminLists() {
    // Postagens
    const postsList = document.getElementById("adminPostsList");
    postsList.innerHTML = state.posts.length
      ? state.posts.map((p) => `
          <div class="admin-item">
            <div class="admin-item-info">
              <div class="admin-item-title">${escapeHtml(p.title)}</div>
              <div class="admin-item-sub">${escapeHtml([p.status, p.date, p.location].filter(Boolean).join(" · "))}</div>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="mini-btn" data-edit-post="${escapeHtml(p.id)}">Editar</button>
              <button type="button" class="mini-btn mini-btn-danger" data-del-post="${escapeHtml(p.id)}">Excluir</button>
            </div>
          </div>
        `).join("")
      : `<p class="form-help">Nenhuma postagem cadastrada.</p>`;

    // Jogadores
    const playersList = document.getElementById("adminPlayersList");
    const sorted = getSortedPlayers();
    playersList.innerHTML = sorted.length
      ? sorted.map((p, idx) => `
          <div class="admin-item">
            <div class="admin-item-info">
              <div class="admin-item-title">${idx + 1}º ${escapeHtml(p.name)}</div>
              <div class="admin-item-sub">Rating: <strong>${Number(p.rating) || 0}</strong> · ${escapeHtml(p.category || "Absoluto")} · ID: ${escapeHtml(p.lbx || "—")}</div>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="mini-btn" data-rating-delta="${escapeHtml(p.id)}|5">+5</button>
              <button type="button" class="mini-btn" data-rating-delta="${escapeHtml(p.id)}|-5">-5</button>
              <button type="button" class="mini-btn" data-edit-player="${escapeHtml(p.id)}">Editar</button>
              <button type="button" class="mini-btn mini-btn-danger" data-del-player="${escapeHtml(p.id)}">Excluir</button>
            </div>
          </div>
        `).join("")
      : `<p class="form-help">Nenhum jogador cadastrado ainda. Adicione ao lado ou importe uma lista.</p>`;

    // Torneios
    const tList = document.getElementById("adminTournamentsList");
    const selectEl = document.getElementById("participantTournamentSelect");
    const prevSelected = selectEl.value;

    tList.innerHTML = state.tournaments.length
      ? state.tournaments.map((t) => `
          <div class="admin-item">
            <div class="admin-item-info">
              <div class="admin-item-title">${escapeHtml(t.title)}</div>
              <div class="admin-item-sub">${escapeHtml([t.date, `${(t.participants || []).length} participantes`].filter(Boolean).join(" · "))}</div>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="mini-btn" data-edit-tournament="${escapeHtml(t.id)}">Editar</button>
              <button type="button" class="mini-btn mini-btn-danger" data-del-tournament="${escapeHtml(t.id)}">Excluir</button>
            </div>
          </div>
        `).join("")
      : `<p class="form-help">Nenhum torneio cadastrado.</p>`;

    selectEl.innerHTML = state.tournaments.map((t) =>
      `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)}</option>`
    ).join("");
    if (prevSelected && state.tournaments.some((t) => t.id === prevSelected)) {
      selectEl.value = prevSelected;
    }

    renderAdminParticipants();
    renderAdminNews();
    fillSettingsForm();
  }

  function renderAdminNews() {
    const newsList = document.getElementById("adminNewsList");
    if (!newsList) return;
    newsList.innerHTML = state.news.length
      ? state.news.map((item) => `
          <div class="admin-item">
            <div class="admin-item-info">
              <div class="admin-item-title">${escapeHtml(item.title)}</div>
              <div class="admin-item-sub">${escapeHtml([item.category, item.date].filter(Boolean).join(" · "))}</div>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="mini-btn" data-edit-news="${escapeHtml(item.id)}">Editar</button>
              <button type="button" class="mini-btn mini-btn-danger" data-del-news="${escapeHtml(item.id)}">Excluir</button>
            </div>
          </div>
        `).join("")
      : `<p class="form-help">Nenhuma publicação geral cadastrada.</p>`;
  }

  function renderAdminParticipants() {
    const selectEl = document.getElementById("participantTournamentSelect");
    const listEl = document.getElementById("adminParticipantsList");
    const tourn = state.tournaments.find((t) => t.id === selectEl.value);
    if (!tourn || !tourn.participants || !tourn.participants.length) {
      listEl.innerHTML = `<p class="form-help">Nenhum participante neste torneio ainda.</p>`;
      return;
    }

    const sorted = [...tourn.participants].sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999));
    listEl.innerHTML = sorted.map((pt) => `
      <div class="admin-item">
        <div class="admin-item-info">
          <div class="admin-item-title">${escapeHtml(pt.pos)}º ${escapeHtml(pt.name)}</div>
          <div class="admin-item-sub">Pontos: ${escapeHtml(pt.points || "—")} · Rating: ${escapeHtml(pt.delta || "—")}</div>
        </div>
        <button type="button" class="mini-btn mini-btn-danger" data-del-part="${escapeHtml(tourn.id)}|${escapeHtml(pt.id)}">Remover</button>
      </div>
    `).join("");
  }

  function fillSettingsForm() {
    const s = state.settings;
    document.getElementById("setClubFullName").value = s.clubFullName || "";
    document.getElementById("setTagline").value = s.tagline || "";
    document.getElementById("setDescription").value = s.description || "";
    document.getElementById("setInstagram").value = s.instagram || "";
    document.getElementById("setUpdatedAt").value = s.updatedAt || "";

    const email1El = document.getElementById("setAuthEmail1");
    const email2El = document.getElementById("setAuthEmail2");
    if (email1El) email1El.value = authorizedEmails.email1 || "";
    if (email2El) email2El.value = authorizedEmails.email2 || "";

    const deliveryHelp = document.getElementById("emailDeliveryStatusHelp");
    if (deliveryHelp) {
      deliveryHelp.textContent = emailDeliveryConfigured
        ? "Envio real de e-mail ativo. Apenas os dois e-mails cadastrados abaixo podem receber códigos 2FA."
        : "Envio por e-mail aguardando configuração da chave RESEND_API_KEY no ambiente de publicação.";
    }
  }

  // Controle de modais e abas
  function showLoginStep(step) {
    const emailForm = document.getElementById("loginEmailForm");
    const codeForm = document.getElementById("loginCodeForm");
    const badge1 = document.getElementById("authStep1Badge");
    const badge2 = document.getElementById("authStep2Badge");
    const isStep2 = step === 2;

    emailForm.hidden = isStep2;
    codeForm.hidden = !isStep2;
    badge1.classList.toggle("active", !isStep2);
    badge2.classList.toggle("active", isStep2);
  }

  function openLoginModal() {
    pendingLoginEmail = "";
    document.getElementById("loginEmailError").hidden = true;
    document.getElementById("loginCodeError").hidden = true;
    document.getElementById("adminEmailInput").value = "";
    document.getElementById("adminCodeInput").value = "";
    showLoginStep(1);
    document.getElementById("loginModal").hidden = false;
    setTimeout(() => document.getElementById("adminEmailInput").focus(), 40);
  }

  function closeLoginModal() {
    document.getElementById("loginModal").hidden = true;
  }

  function openAdminModal(tabName = "posts") {
    document.getElementById("adminModal").hidden = false;
    switchTab(tabName);
    renderAdminLists();
  }

  function closeAdminModal() {
    document.getElementById("adminModal").hidden = true;
  }

  function switchTab(tabName) {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.hidden = panel.id !== `tab-${tabName}`;
    });
  }

  function handleAdminEntry() {
    if (isAdmin) openAdminModal("posts");
    else openLoginModal();
  }

  function resetPostForm() {
    document.getElementById("postForm").reset();
    document.getElementById("postId").value = "";
    document.getElementById("postFormTitle").textContent = "Nova postagem / torneio";
  }

  function resetPlayerForm() {
    document.getElementById("playerForm").reset();
    document.getElementById("playerId").value = "";
    document.getElementById("playerRating").value = "1500";
    document.getElementById("playerGames").value = "0";
    document.getElementById("playerFormTitle").textContent = "Adicionar jogador";
  }

  function resetTournamentForm() {
    document.getElementById("tournamentForm").reset();
    document.getElementById("tournamentId").value = "";
    document.getElementById("tournamentFormTitle").textContent = "Novo torneio realizado";
  }

  function resetNewsForm() {
    document.getElementById("newsForm").reset();
    document.getElementById("newsId").value = "";
    document.getElementById("newsFormTitle").textContent = "Nova publicação no mural";
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function csvCell(val) {
    const str = String(val ?? "");
    return `"${str.replace(/"/g, '""')}"`;
  }

  // Eventos de UI
  document.getElementById("btnFooterAdmin").addEventListener("click", handleAdminEntry);
  document.getElementById("btnOpenAdminPanel").addEventListener("click", () => openAdminModal("posts"));
  document.getElementById("btnCloseLogin").addEventListener("click", closeLoginModal);
  document.getElementById("btnCancelLogin").addEventListener("click", closeLoginModal);
  document.getElementById("btnCancelLogin2").addEventListener("click", closeLoginModal);
  document.getElementById("btnCloseAdmin").addEventListener("click", closeAdminModal);

  document.getElementById("btnLogout").addEventListener("click", async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", headers: authHeaders() });
    } catch {}
    isAdmin = false;
    authToken = "";
    adminEmail = "";
    sessionStorage.removeItem(TOKEN_KEY);
    closeAdminModal();
    renderAdminState();
    showToast("Você saiu da área de administrador.");
  });

  document.querySelectorAll("[data-open-tab]").forEach((btn) => {
    btn.addEventListener("click", () => openAdminModal(btn.dataset.openTab));
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("loginModal").addEventListener("click", (e) => {
    if (e.target.id === "loginModal") closeLoginModal();
  });

  document.getElementById("adminModal").addEventListener("click", (e) => {
    if (e.target.id === "adminModal") closeAdminModal();
  });

  document.getElementById("rankingSearch").addEventListener("input", renderRanking);
  document.getElementById("rankingCategoryFilter").addEventListener("change", renderRanking);
  document.getElementById("participantTournamentSelect").addEventListener("change", renderAdminParticipants);

  // Login 2FA em duas etapas (E-mail autorizado + Código de 6 dígitos)
  async function requestLoginCode(email) {
    const emailErr = document.getElementById("loginEmailError");
    const codeErr = document.getElementById("loginCodeError");
    const btnReq = document.getElementById("btnRequestCode");
    const btnResend = document.getElementById("btnResendCode");
    emailErr.hidden = true;
    codeErr.hidden = true;
    btnReq.disabled = true;
    btnResend.disabled = true;
    btnReq.textContent = "Enviando...";

    try {
      const res = await fetch("/api/auth/request-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        const targetErr = document.getElementById("loginCodeForm").hidden ? emailErr : codeErr;
        targetErr.textContent = json.error || "Não foi possível enviar o código.";
        targetErr.hidden = false;
        return;
      }

      pendingLoginEmail = email;
      document.getElementById("maskedEmailDisplay").textContent = json.emailMasked || email;

      document.getElementById("adminCodeInput").value = "";
      showLoginStep(2);
      setTimeout(() => document.getElementById("adminCodeInput").focus(), 40);
      showToast("Código de verificação enviado para seu e-mail.");
    } catch {
      emailErr.textContent = "Não foi possível conectar ao servidor agora.";
      emailErr.hidden = false;
    } finally {
      btnReq.disabled = false;
      btnResend.disabled = false;
      btnReq.textContent = "Enviar código";
    }
  }

  document.getElementById("loginEmailForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("adminEmailInput").value.trim();
    if (!email) return;
    await requestLoginCode(email);
  });

  document.getElementById("btnResendCode").addEventListener("click", async () => {
    if (!pendingLoginEmail) {
      showLoginStep(1);
      return;
    }
    await requestLoginCode(pendingLoginEmail);
  });

  document.getElementById("btnChangeEmail").addEventListener("click", () => {
    document.getElementById("loginCodeError").hidden = true;
    showLoginStep(1);
    setTimeout(() => document.getElementById("adminEmailInput").focus(), 40);
  });

  document.getElementById("loginCodeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const codeErr = document.getElementById("loginCodeError");
    const btnVerify = document.getElementById("btnVerifyCode");
    codeErr.hidden = true;

    const code = document.getElementById("adminCodeInput").value.replace(/\D/g, "").trim();
    if (code.length !== 6) {
      codeErr.textContent = "Digite o código completo de 6 dígitos.";
      codeErr.hidden = false;
      return;
    }

    btnVerify.disabled = true;
    btnVerify.textContent = "Verificando...";
    try {
      const res = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: pendingLoginEmail, code })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.token) {
        codeErr.textContent = json.error || "Código inválido. Tente novamente.";
        codeErr.hidden = false;
        return;
      }

      authToken = json.token;
      isAdmin = true;
      adminEmail = json.email || pendingLoginEmail;
      if (json.authorizedEmails) {
        authorizedEmails = {
          email1: json.authorizedEmails.email1 || "",
          email2: json.authorizedEmails.email2 || ""
        };
      }
      sessionStorage.setItem(TOKEN_KEY, authToken);
      closeLoginModal();
      renderAdminState();
      openAdminModal("posts");
      showToast("Verificação concluída. Bem-vindo ao painel da APOX.");
    } catch {
      codeErr.textContent = "Não foi possível validar o código agora.";
      codeErr.hidden = false;
    } finally {
      btnVerify.disabled = false;
      btnVerify.textContent = "Confirmar e entrar";
    }
  });

  // CRUD Postagens
  document.getElementById("postForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("postId").value;
    const payload = {
      id: id || makeId("post"),
      title: document.getElementById("postTitle").value.trim(),
      status: document.getElementById("postStatus").value,
      date: document.getElementById("postDate").value.trim(),
      location: document.getElementById("postLocation").value.trim(),
      format: document.getElementById("postFormat").value.trim(),
      schedule: document.getElementById("postSchedule").value.trim(),
      fees: document.getElementById("postFees").value.trim(),
      deadline: document.getElementById("postDeadline").value.trim(),
      summary: document.getElementById("postSummary").value.trim(),
      link: document.getElementById("postLink").value.trim()
    };

    if (id) {
      state.posts = state.posts.map((p) => (p.id === id ? payload : p));
    } else {
      state.posts.unshift(payload);
    }
    const ok = await saveToServer(id ? "Postagem atualizada na nuvem." : "Postagem publicada para todos os dispositivos.");
    if (ok) resetPostForm();
  });

  document.getElementById("btnResetPostForm").addEventListener("click", resetPostForm);

  document.getElementById("adminPostsList").addEventListener("click", async (e) => {
    const editId = e.target.dataset.editPost;
    const delId = e.target.dataset.delPost;
    if (editId) {
      const p = state.posts.find((item) => item.id === editId);
      if (!p) return;
      document.getElementById("postId").value = p.id;
      document.getElementById("postTitle").value = p.title || "";
      document.getElementById("postStatus").value = p.status || "Aviso";
      document.getElementById("postDate").value = p.date || "";
      document.getElementById("postLocation").value = p.location || "";
      document.getElementById("postFormat").value = p.format || "";
      document.getElementById("postSchedule").value = p.schedule || "";
      document.getElementById("postFees").value = p.fees || "";
      document.getElementById("postDeadline").value = p.deadline || "";
      document.getElementById("postSummary").value = p.summary || "";
      document.getElementById("postLink").value = p.link || "";
      document.getElementById("postFormTitle").textContent = "Editar postagem";
    } else if (delId) {
      state.posts = state.posts.filter((item) => item.id !== delId);
      await saveToServer("Postagem removida.");
    }
  });

  // CRUD Jogadores / Rating
  document.getElementById("playerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("playerId").value;
    const payload = {
      id: id || makeId("player"),
      name: document.getElementById("playerName").value.trim(),
      lbx: document.getElementById("playerLbx").value.trim(),
      category: document.getElementById("playerCategory").value,
      rating: Number(document.getElementById("playerRating").value) || 1500,
      games: Number(document.getElementById("playerGames").value) || 0
    };

    if (id) {
      state.players = state.players.map((p) => (p.id === id ? payload : p));
    } else {
      state.players.push(payload);
    }
    const ok = await saveToServer(id ? "Jogador atualizado na nuvem." : "Jogador adicionado ao ranking global.");
    if (ok) resetPlayerForm();
  });

  document.getElementById("btnResetPlayerForm").addEventListener("click", resetPlayerForm);

  document.getElementById("btnBulkImportPlayers").addEventListener("click", async () => {
    const raw = document.getElementById("bulkPlayersInput").value.trim();
    if (!raw) return;
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let added = 0;
    lines.forEach((line) => {
      const parts = line.split(/[;,]/).map((s) => s.trim());
      if (!parts[0]) return;
      state.players.push({
        id: makeId("player"),
        name: parts[0],
        lbx: parts[1] || "",
        rating: Number(parts[2]) || 1500,
        category: parts[3] || "Absoluto",
        games: Number(parts[4]) || 0
      });
      added++;
    });
    if (!added) return;
    const ok = await saveToServer(`${added} ${added === 1 ? "jogador importado" : "jogadores importados"} para o banco.`);
    if (ok) document.getElementById("bulkPlayersInput").value = "";
  });

  document.getElementById("adminPlayersList").addEventListener("click", async (e) => {
    const deltaRaw = e.target.dataset.ratingDelta;
    const editId = e.target.dataset.editPlayer;
    const delId = e.target.dataset.delPlayer;

    if (deltaRaw) {
      const [id, deltaStr] = deltaRaw.split("|");
      const delta = Number(deltaStr);
      state.players = state.players.map((p) =>
        p.id === id ? { ...p, rating: (Number(p.rating) || 0) + delta } : p
      );
      await saveToServer(`Rating ajustado (${delta > 0 ? "+" : ""}${delta}) na nuvem.`);
    } else if (editId) {
      const p = state.players.find((item) => item.id === editId);
      if (!p) return;
      document.getElementById("playerId").value = p.id;
      document.getElementById("playerName").value = p.name || "";
      document.getElementById("playerLbx").value = p.lbx || "";
      document.getElementById("playerCategory").value = p.category || "Absoluto";
      document.getElementById("playerRating").value = Number(p.rating) || 1500;
      document.getElementById("playerGames").value = Number(p.games) || 0;
      document.getElementById("playerFormTitle").textContent = "Editar jogador";
    } else if (delId) {
      state.players = state.players.filter((item) => item.id !== delId);
      await saveToServer("Jogador removido do ranking.");
    }
  });

  // CRUD Torneios e Participantes
  document.getElementById("tournamentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("tournamentId").value;
    const existing = state.tournaments.find((t) => t.id === id);
    const payload = {
      id: id || makeId("tourn"),
      title: document.getElementById("tournamentTitle").value.trim(),
      date: document.getElementById("tournamentDate").value.trim(),
      format: document.getElementById("tournamentFormat").value.trim(),
      location: document.getElementById("tournamentLocation").value.trim(),
      summary: document.getElementById("tournamentSummary").value.trim(),
      participants: existing ? existing.participants : []
    };

    if (id) {
      state.tournaments = state.tournaments.map((t) => (t.id === id ? payload : t));
    } else {
      state.tournaments.unshift(payload);
    }
    const ok = await saveToServer(id ? "Torneio atualizado na nuvem." : "Torneio salvo para todos os dispositivos.");
    if (ok) resetTournamentForm();
  });

  document.getElementById("btnResetTournamentForm").addEventListener("click", resetTournamentForm);

  document.getElementById("adminTournamentsList").addEventListener("click", async (e) => {
    const editId = e.target.dataset.editTournament;
    const delId = e.target.dataset.delTournament;
    if (editId) {
      const t = state.tournaments.find((item) => item.id === editId);
      if (!t) return;
      document.getElementById("tournamentId").value = t.id;
      document.getElementById("tournamentTitle").value = t.title || "";
      document.getElementById("tournamentDate").value = t.date || "";
      document.getElementById("tournamentFormat").value = t.format || "";
      document.getElementById("tournamentLocation").value = t.location || "";
      document.getElementById("tournamentSummary").value = t.summary || "";
      document.getElementById("tournamentFormTitle").textContent = "Editar torneio";
      document.getElementById("participantTournamentSelect").value = t.id;
      renderAdminParticipants();
    } else if (delId) {
      state.tournaments = state.tournaments.filter((item) => item.id !== delId);
      await saveToServer("Torneio removido.");
    }
  });

  document.getElementById("btnAddParticipant").addEventListener("click", async () => {
    const tournId = document.getElementById("participantTournamentSelect").value;
    const name = document.getElementById("partName").value.trim();
    if (!tournId || !name) {
      showToast("Selecione o torneio e informe o nome do participante.");
      return;
    }

    const participant = {
      id: makeId("part"),
      pos: Number(document.getElementById("partPos").value) || 1,
      name,
      points: document.getElementById("partPoints").value.trim(),
      delta: document.getElementById("partDelta").value.trim()
    };

    state.tournaments = state.tournaments.map((t) =>
      t.id === tournId
        ? { ...t, participants: [...(t.participants || []), participant] }
        : t
    );

    const ok = await saveToServer("Participante salvo no banco de dados.");
    if (ok) {
      document.getElementById("partName").value = "";
      document.getElementById("partPoints").value = "";
      document.getElementById("partDelta").value = "";
      document.getElementById("partPos").value = String(participant.pos + 1);
    }
  });

  // Colar classificação em lote
  document.getElementById("btnBulkImportParticipants").addEventListener("click", async () => {
    const tournId = document.getElementById("participantTournamentSelect").value;
    const raw = document.getElementById("bulkParticipantsInput").value.trim();
    if (!tournId || !raw) {
      showToast("Selecione um torneio e cole as linhas da classificação.");
      return;
    }

    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const addedList = [];
    lines.forEach((line, idx) => {
      const parts = (line.includes(";") ? line.split(";") : line.split(",")).map((s) => s.trim());
      const name = parts[1] || parts[0];
      if (!name) return;
      const posNum = parts.length > 1 ? (Number(parts[0]) || idx + 1) : idx + 1;
      addedList.push({
        id: makeId("part"),
        pos: posNum,
        name,
        points: parts[2] || "",
        delta: parts[3] || ""
      });
    });

    if (!addedList.length) return;
    state.tournaments = state.tournaments.map((t) =>
      t.id === tournId
        ? { ...t, participants: [...(t.participants || []), ...addedList] }
        : t
    );
    const ok = await saveToServer(`${addedList.length} participantes importados e salvos na nuvem.`);
    if (ok) document.getElementById("bulkParticipantsInput").value = "";
  });

  document.getElementById("adminParticipantsList").addEventListener("click", async (e) => {
    const raw = e.target.dataset.delPart;
    if (!raw) return;
    const [tournId, partId] = raw.split("|");
    state.tournaments = state.tournaments.map((t) =>
      t.id === tournId
        ? { ...t, participants: (t.participants || []).filter((p) => p.id !== partId) }
        : t
    );
    await saveToServer("Participante removido.");
  });

  // Exportar / Importar informações específicas de torneios
  document.getElementById("btnExportTournamentsJson").addEventListener("click", () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      club: state.settings.clubFullName,
      tournaments: state.tournaments
    };
    downloadFile("apox-torneios.json", JSON.stringify(payload, null, 2), "application/json");
    showToast("Arquivo apox-torneios.json exportado.");
  });

  document.getElementById("btnExportTournamentCsv").addEventListener("click", () => {
    const tournId = document.getElementById("participantTournamentSelect").value;
    const tourn = state.tournaments.find((t) => t.id === tournId);
    if (!tourn) {
      showToast("Selecione um torneio primeiro.");
      return;
    }
    const header = ["Posicao", "Jogador", "Pontos", "Variacao Rating"];
    const rows = (tourn.participants || [])
      .slice()
      .sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999))
      .map((p) => [p.pos, p.name, p.points || "", p.delta || ""].map(csvCell).join(";"));
    const csv = "\uFEFF" + [header.join(";"), ...rows].join("\r\n");
    const slug = (tourn.title || "torneio").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    downloadFile(`apox-${slug || "torneio"}.csv`, csv, "text/csv;charset=utf-8");
    showToast("Classificação exportada em CSV.");
  });

  document.getElementById("importTournamentsInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const list = Array.isArray(parsed)
          ? parsed
          : (Array.isArray(parsed?.tournaments) ? parsed.tournaments : []);
        if (!list.length) {
          showToast("Nenhum torneio válido encontrado no arquivo.");
          return;
        }
        const normalized = list.map((t) => ({
          id: t.id || makeId("tourn"),
          title: String(t.title || "Torneio importado").trim(),
          date: String(t.date || "").trim(),
          location: String(t.location || "").trim(),
          format: String(t.format || "").trim(),
          summary: String(t.summary || "").trim(),
          participants: Array.isArray(t.participants)
            ? t.participants.map((p, i) => ({
                id: p.id || makeId("part"),
                pos: Number(p.pos) || i + 1,
                name: String(p.name || "").trim(),
                points: String(p.points || "").trim(),
                delta: String(p.delta || "").trim()
              })).filter((p) => p.name)
            : []
        }));

        // Atualiza torneios com mesmo ID ou adiciona novos no início
        const byId = new Map(state.tournaments.map((t) => [t.id, t]));
        normalized.forEach((t) => byId.set(t.id, t));
        state.tournaments = [...byId.values()];
        await saveToServer(`${normalized.length} ${normalized.length === 1 ? "torneio importado" : "torneios importados"} para o banco.`);
      } catch {
        showToast("Não foi possível ler o arquivo JSON de torneios.");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  // Exportar / Importar FIDE Krause TRF16 (Swiss-Manager) em .trf / .txt
  function trfNormalizeKey(name) {
    return String(name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function trfCleanText(value, maxLen) {
    const clean = String(value || "")
      .replace(/[\r\n\t]+/g, " ")
      .trim();
    return typeof maxLen === "number" ? clean.slice(0, maxLen) : clean;
  }

  function trfPadLeft(value, len) {
    return trfCleanText(value, len).padStart(len, " ");
  }

  function trfPadRight(value, len) {
    return trfCleanText(value, len).padEnd(len, " ");
  }

  function trfFormatPoints(raw) {
    const normalized = String(raw || "").trim().replace(",", ".");
    const num = Number(normalized);
    if (Number.isFinite(num)) return num.toFixed(1);
    return "0.0";
  }

  function exportTournamentToTrf16(tourn) {
    const playerByName = new Map(
      (state.players || []).map((p) => [trfNormalizeKey(p.name), p])
    );

    const participants = (tourn.participants || [])
      .slice()
      .sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999));

    const ratedCount = participants.reduce((acc, p) => {
      const clubPlayer = playerByName.get(trfNormalizeKey(p.name));
      const rating = Number(p.rating || clubPlayer?.rating || 0);
      return acc + (rating > 0 ? 1 : 0);
    }, 0);

    const lines = [
      `012 ${trfCleanText(tourn.title || "Torneio APOX")}`,
      `022 ${trfCleanText(tourn.location || "Apodi/RN")}`,
      "032 BRA",
      `042 ${trfCleanText(tourn.date || "")}`,
      `062 ${participants.length}`,
      `072 ${ratedCount}`,
      `092 ${trfCleanText(tourn.format || "Individual: Swiss-System")}`,
      `122 ${trfCleanText(tourn.format || "10+5")}`
    ];

    participants.forEach((p, idx) => {
      const clubPlayer = playerByName.get(trfNormalizeKey(p.name));
      const rankNum = Number(p.pos) || idx + 1;
      const startRank = String(idx + 1);
      const sex = " ";
      const title = "   ";
      const name = trfPadRight(p.name || "", 33);
      const rawRating = Number(p.rating || clubPlayer?.rating || 0);
      const rating = rawRating > 0 ? trfPadLeft(String(Math.round(rawRating)), 4) : "    ";
      const fed = "BRA";
      const idNo = trfPadLeft(p.idNo || clubPlayer?.lbxId || "", 11);
      const birthDate = trfPadRight(p.birthDate || "", 10);
      const points = trfPadLeft(trfFormatPoints(p.points), 4);
      const rank = trfPadLeft(String(rankNum), 4);

      lines.push(
        `001 ${trfPadLeft(startRank, 4)} ${sex}${title} ${name} ${rating} ${fed} ${idNo} ${birthDate} ${points} ${rank}`
      );
    });

    return lines.join("\r\n") + "\r\n";
  }

  function parseTrf16(text) {
    const rawLines = String(text || "")
      .replace(/^\uFEFF/, "")
      .split(/\r\n|\n|\r/);

    const meta = {
      title: "",
      city: "",
      fed: "",
      startDate: "",
      endDate: "",
      type: "",
      timeControl: ""
    };

    const participants = [];
    let hasTrfCode = false;

    for (const line of rawLines) {
      if (!line || line.length < 3) continue;
      const code = line.slice(0, 3);
      const value = line.length > 4 ? line.slice(4).trim() : "";

      if (code === "012") {
        meta.title = value;
        hasTrfCode = true;
      } else if (code === "022") {
        meta.city = value;
        hasTrfCode = true;
      } else if (code === "032") {
        meta.fed = value;
        hasTrfCode = true;
      } else if (code === "042") {
        meta.startDate = value;
        hasTrfCode = true;
      } else if (code === "052") {
        meta.endDate = value;
        hasTrfCode = true;
      } else if (code === "092") {
        meta.type = value;
        hasTrfCode = true;
      } else if (code === "122") {
        meta.timeControl = value;
        hasTrfCode = true;
      } else if (code === "001") {
        hasTrfCode = true;
        const startRankStr = line.slice(4, 8).trim();
        const name = line.slice(14, 47).trim();
        if (!name) continue;

        const ratingStr = line.slice(48, 52).trim();
        const pointsRaw = line.slice(80, 84).trim().replace(",", ".");
        const rankStr = line.slice(85, 89).trim();

        const startRank = Number(startRankStr);
        const rank = Number(rankStr);
        const pos = Number.isFinite(rank) && rank > 0
          ? rank
          : (Number.isFinite(startRank) && startRank > 0 ? startRank : participants.length + 1);

        const pointsNum = Number(pointsRaw);
        const points = pointsRaw !== "" && Number.isFinite(pointsNum)
          ? pointsNum.toFixed(1)
          : pointsRaw;

        participants.push({
          id: makeId("part"),
          pos,
          name,
          points,
          delta: "",
          rating: Number.isFinite(Number(ratingStr)) && Number(ratingStr) > 0 ? ratingStr : ""
        });
      }
    }

    if (!hasTrfCode) {
      throw new Error("Arquivo não parece estar no formato FIDE Krause TRF16 (códigos 001/012 não encontrados).");
    }

    participants.sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999));

    const formatParts = [meta.type, meta.timeControl].filter(Boolean);
    const dateLabel = meta.startDate && meta.endDate && meta.endDate !== meta.startDate
      ? `${meta.startDate} a ${meta.endDate}`
      : (meta.startDate || meta.endDate || "");

    return {
      title: meta.title || "Torneio importado (TRF16)",
      date: dateLabel,
      location: meta.city || "",
      format: formatParts.join(" · ") || "Sistema Suíço",
      summary: `Importado de arquivo FIDE Krause TRF16 (Swiss-Manager) com ${participants.length} ${participants.length === 1 ? "jogador" : "jogadores"}.`,
      participants: participants.map(({ rating, ...rest }) => rest)
    };
  }

  document.getElementById("btnExportTournamentTrf16").addEventListener("click", () => {
    const tournId = document.getElementById("participantTournamentSelect").value;
    const tourn = state.tournaments.find((t) => t.id === tournId);
    if (!tourn) {
      showToast("Selecione um torneio primeiro.");
      return;
    }
    const trfContent = exportTournamentToTrf16(tourn);
    const slug = (tourn.title || "torneio").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    downloadFile(`apox-${slug || "torneio"}-trf16.txt`, trfContent, "text/plain;charset=utf-8");
    showToast("Arquivo FIDE Krause TRF16 (.txt) exportado.");
  });

  document.getElementById("importTrf16Input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const buffer = reader.result;
        let text = new TextDecoder("utf-8").decode(buffer);
        if (text.includes("\uFFFD")) {
          text = new TextDecoder("windows-1252").decode(buffer);
        }

        const imported = parseTrf16(text);
        if (!imported.participants.length && !imported.title) {
          showToast("Nenhum dado de torneio válido encontrado no arquivo TRF16.");
          return;
        }

        const existingIndex = state.tournaments.findIndex(
          (t) => trfNormalizeKey(t.title) === trfNormalizeKey(imported.title)
        );

        let targetId;
        if (existingIndex !== -1) {
          targetId = state.tournaments[existingIndex].id;
          state.tournaments[existingIndex] = {
            ...state.tournaments[existingIndex],
            title: imported.title,
            date: imported.date || state.tournaments[existingIndex].date,
            location: imported.location || state.tournaments[existingIndex].location,
            format: imported.format || state.tournaments[existingIndex].format,
            summary: imported.summary,
            participants: imported.participants
          };
        } else {
          targetId = makeId("tourn");
          state.tournaments.unshift({
            id: targetId,
            ...imported
          });
        }

        const ok = await saveToServer(
          existingIndex !== -1
            ? `Torneio "${imported.title}" atualizado via TRF16 (${imported.participants.length} jogadores).`
            : `Torneio "${imported.title}" importado via TRF16 (${imported.participants.length} jogadores).`
        );
        if (ok) {
          const selectEl = document.getElementById("participantTournamentSelect");
          if (selectEl) {
            selectEl.value = targetId;
            renderAdminParticipants();
          }
        }
      } catch (err) {
        showToast(err.message || "Não foi possível ler o arquivo TRF16 (.trf / .txt).");
      }
      e.target.value = "";
    };
    reader.readAsArrayBuffer(file);
  });

  // CRUD Mural / Postagens Gerais
  document.getElementById("newsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("newsId").value;
    const payload = {
      id: id || makeId("news"),
      title: document.getElementById("newsTitle").value.trim(),
      category: document.getElementById("newsCategory").value,
      date: document.getElementById("newsDate").value.trim(),
      content: document.getElementById("newsContent").value.trim(),
      image: document.getElementById("newsImage").value.trim(),
      link: document.getElementById("newsLink").value.trim()
    };

    if (id) {
      state.news = state.news.map((item) => (item.id === id ? payload : item));
    } else {
      state.news.unshift(payload);
    }
    const ok = await saveToServer(id ? "Publicação do mural atualizada." : "Publicação adicionada ao mural.");
    if (ok) resetNewsForm();
  });

  document.getElementById("btnResetNewsForm").addEventListener("click", resetNewsForm);

  document.getElementById("adminNewsList").addEventListener("click", async (e) => {
    const editId = e.target.dataset.editNews;
    const delId = e.target.dataset.delNews;
    if (editId) {
      const item = state.news.find((n) => n.id === editId);
      if (!item) return;
      document.getElementById("newsId").value = item.id;
      document.getElementById("newsTitle").value = item.title || "";
      document.getElementById("newsCategory").value = item.category || "Novidade";
      document.getElementById("newsDate").value = item.date || "";
      document.getElementById("newsContent").value = item.content || "";
      document.getElementById("newsImage").value = item.image || "";
      document.getElementById("newsLink").value = item.link || "";
      document.getElementById("newsFormTitle").textContent = "Editar publicação no mural";
    } else if (delId) {
      state.news = state.news.filter((n) => n.id !== delId);
      await saveToServer("Publicação removida do mural.");
    }
  });

  // Configurações e Backup completo
  document.getElementById("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    state.settings = {
      clubFullName: document.getElementById("setClubFullName").value.trim() || DEFAULT_DATA.settings.clubFullName,
      tagline: document.getElementById("setTagline").value.trim() || DEFAULT_DATA.settings.tagline,
      description: document.getElementById("setDescription").value.trim() || DEFAULT_DATA.settings.description,
      instagram: document.getElementById("setInstagram").value.trim() || DEFAULT_DATA.settings.instagram,
      updatedAt: document.getElementById("setUpdatedAt").value.trim() || DEFAULT_DATA.settings.updatedAt
    };

    const email1 = document.getElementById("setAuthEmail1").value.trim();
    const email2 = document.getElementById("setAuthEmail2").value.trim();
    if (email1) {
      try {
        const emRes = await fetch("/api/auth/emails", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ email1, email2 })
        });
        const emJson = await emRes.json().catch(() => ({}));
        if (!emRes.ok) {
          showToast(emJson.error || "Não foi possível atualizar os e-mails autorizados.");
          return;
        }
        if (emJson.authorizedEmails) {
          authorizedEmails = {
            email1: emJson.authorizedEmails.email1 || "",
            email2: emJson.authorizedEmails.email2 || ""
          };
        }
      } catch {
        showToast("Erro ao atualizar os e-mails autorizados no servidor.");
        return;
      }
    }

    await saveToServer("Configurações e e-mails 2FA salvos na nuvem.");
  });

  document.getElementById("btnExportJson").addEventListener("click", () => {
    downloadFile("apox-backup.json", JSON.stringify(state, null, 2), "application/json");
    showToast("Backup completo exportado.");
  });

  document.getElementById("importJsonInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const imported = JSON.parse(String(reader.result));
        if (!imported || typeof imported !== "object") throw new Error("Inválido");
        state = {
          settings: { ...DEFAULT_DATA.settings, ...(imported.settings || {}) },
          posts: Array.isArray(imported.posts) ? imported.posts : [],
          players: Array.isArray(imported.players) ? imported.players : [],
          tournaments: Array.isArray(imported.tournaments) ? imported.tournaments : [],
          news: Array.isArray(imported.news) ? imported.news : []
        };
        await saveToServer("Backup completo restaurado no banco de dados.");
      } catch {
        showToast("Não foi possível ler o arquivo JSON.");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  document.getElementById("btnResetDefaults").addEventListener("click", async () => {
    if (!window.confirm("Tem certeza que deseja restaurar os dados iniciais no banco de dados?")) return;
    try {
      const res = await fetch("/api/data/reset", { method: "POST", headers: authHeaders() });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Erro ao restaurar dados.");
      state = json.data || clone(DEFAULT_DATA);
      renderAll();
      showToast("Dados iniciais restaurados no banco.");
    } catch (err) {
      showToast(err.message || "Falha ao restaurar dados iniciais.");
    }
  });

  loadFromServer();
})();
