const DEFAULT_PRIMARY_EMAIL = "emanuelpc1top@gmail.com";
const DEFAULT_SECONDARY_EMAIL = "carlosliver237@gmail.com";

const DEFAULT_PUBLIC_STATE = {
  settings: {
    clubFullName: "Associação Apodiense de Xadrez",
    tagline: "Pensar. Planejar. Executar.",
    description: "Promovendo o xadrez em Apodi/RN desde 30/09/2024.",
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

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutos
const OTP_MAX_ATTEMPTS = 5;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hashBuffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateToken() {
  const arr = new Uint8Array(24);
  crypto.getRandomValues(arr);
  return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function generateOtpCode() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const num = 100000 + (arr[0] % 900000);
  return String(num);
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function maskEmail(email) {
  const [local, domain] = String(email || "").split("@");
  if (!domain) return "";
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local.slice(0, 3)}***@${domain}`;
}

function formatBrDate(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Fortaleza",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(date);
  } catch {
    const d = String(date.getDate()).padStart(2, "0");
    const m = String(date.getMonth() + 1).padStart(2, "0");
    return `${d}/${m}/${date.getFullYear()}`;
  }
}

function sanitizePublicState(input) {
  const s = input && typeof input === "object" ? input : {};
  const settings = s.settings && typeof s.settings === "object" ? s.settings : {};
  return {
    settings: {
      clubFullName: String(settings.clubFullName || DEFAULT_PUBLIC_STATE.settings.clubFullName).trim(),
      tagline: String(settings.tagline || DEFAULT_PUBLIC_STATE.settings.tagline).trim(),
      description: String(settings.description || DEFAULT_PUBLIC_STATE.settings.description).trim().replace(/\s*Mais que um jogo, uma ferramenta para a vida\.?\s*$/i, "").trim() || DEFAULT_PUBLIC_STATE.settings.description,
      instagram: String(settings.instagram || DEFAULT_PUBLIC_STATE.settings.instagram).trim(),
      updatedAt: String(settings.updatedAt || DEFAULT_PUBLIC_STATE.settings.updatedAt).trim()
    },
    posts: Array.isArray(s.posts) ? s.posts : [],
    players: Array.isArray(s.players) ? s.players : [],
    tournaments: Array.isArray(s.tournaments) ? s.tournaments : [],
    news: Array.isArray(s.news) ? s.news : []
  };
}

let schemaReady = false;

async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS apox_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS apox_admin_emails (
        slot INTEGER PRIMARY KEY CHECK (slot IN (1, 2)),
        email TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS apox_otp_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS apox_sessions (
        token TEXT PRIMARY KEY,
        email TEXT,
        expires_at INTEGER NOT NULL
      )
    `)
  ]);

  // Migração segura caso apox_sessions exista da versão anterior sem coluna email
  try {
    await db.prepare("ALTER TABLE apox_sessions ADD COLUMN email TEXT").run();
  } catch {
    // coluna já existe
  }

  const existingState = await db.prepare("SELECT value FROM apox_state WHERE key = 'main'").first();
  if (!existingState) {
    await db
      .prepare("INSERT OR IGNORE INTO apox_state (key, value, updated_at) VALUES ('main', ?, ?)")
      .bind(JSON.stringify(DEFAULT_PUBLIC_STATE), new Date().toISOString())
      .run();
  }

  const nowIso = new Date().toISOString();
  const existingSlot1 = await db.prepare("SELECT slot FROM apox_admin_emails WHERE slot = 1").first();
  if (!existingSlot1) {
    await db
      .prepare("INSERT OR IGNORE INTO apox_admin_emails (slot, email, updated_at) VALUES (1, ?, ?)")
      .bind(DEFAULT_PRIMARY_EMAIL, nowIso)
      .run();
  }
  const existingSlot2 = await db.prepare("SELECT slot FROM apox_admin_emails WHERE slot = 2").first();
  if (!existingSlot2) {
    await db
      .prepare("INSERT OR IGNORE INTO apox_admin_emails (slot, email, updated_at) VALUES (2, ?, ?)")
      .bind(DEFAULT_SECONDARY_EMAIL, nowIso)
      .run();
  }

  schemaReady = true;
}

async function getAuthorizedEmails(db) {
  const rows = await db
    .prepare("SELECT slot, email FROM apox_admin_emails ORDER BY slot ASC")
    .all();
  const list = (rows?.results || [])
    .map((r) => ({ slot: Number(r.slot), email: normalizeEmail(r.email) }))
    .filter((r) => r.email);
  return list;
}

async function getBearerToken(request) {
  const authHeader = request.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return "";
  return authHeader.slice(7).trim();
}

async function getSession(db, request) {
  const token = await getBearerToken(request);
  if (!token) return null;
  const row = await db
    .prepare("SELECT token, email, expires_at FROM apox_sessions WHERE token = ?")
    .bind(token)
    .first();
  if (!row) return null;
  if (Date.now() > Number(row.expires_at)) {
    await db.prepare("DELETE FROM apox_sessions WHERE token = ?").bind(token).run();
    return null;
  }
  return { token: row.token, email: row.email || "", expiresAt: Number(row.expires_at) };
}

async function sendOtpEmail(env, toEmail, code, slot = 1) {
  // Sem domínio próprio verificado, cada conta gratuita do Resend só envia para o próprio e-mail:
  // slot 1 usa RESEND_API_KEY; slot 2 usa RESEND_API_KEY_2 (se definida) ou cai em RESEND_API_KEY (com domínio verificado).
  const apiKey = slot === 2
    ? (env.RESEND_API_KEY_2 || env.RESEND_API_KEY)
    : env.RESEND_API_KEY;

  if (!apiKey) {
    throw new Error("Serviço de e-mail não configurado para este usuário.");
  }

  const fromAddress = env.EMAIL_FROM || "APOX Admin <onboarding@resend.dev>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [toEmail],
      subject: `Código de acesso APOX: ${code}`,
      text: `Seu código de verificação em duas etapas para o Painel Administrativo da APOX é: ${code}\n\nEste código expira em 10 minutos. Se você não solicitou este acesso, ignore este e-mail.`,
      html: `
        <div style="font-family: sans-serif; color: #21130F; max-width: 480px; margin: 0 auto; padding: 20px; border: 2px solid #C48A28; border-radius: 10px; background: #F7F1E3;">
          <h2 style="color: #4B0F10; margin-top: 0;">APOX — Verificação em duas etapas</h2>
          <p>Use o código abaixo para entrar no painel administrativo da Associação Apodiense de Xadrez:</p>
          <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; text-align: center; padding: 14px; background: #4B0F10; color: #DFB766; border-radius: 8px; margin: 18px 0;">
            ${code}
          </div>
          <p style="font-size: 13px; color: #5C4B3E;">Este código é válido por <strong>10 minutos</strong> e pode ser usado apenas uma vez.</p>
          <p style="font-size: 12px; color: #7C6A5B; margin-bottom: 0;">Se você não solicitou este login, ignore este e-mail.</p>
        </div>
      `
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Falha ao enviar e-mail de verificação (${res.status}): ${errText.slice(0, 160)}`);
  }

  return { sent: true, mode: "email" };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    if (!env.DB) {
      return jsonResponse({ error: "Banco de dados D1 não configurado." }, 500);
    }

    try {
      await ensureSchema(env.DB);

      // Leitura pública dos dados do clube
      if (pathname === "/api/state" && request.method === "GET") {
        const row = await env.DB.prepare("SELECT value, updated_at FROM apox_state WHERE key = 'main'").first();
        const data = row ? sanitizePublicState(JSON.parse(row.value)) : DEFAULT_PUBLIC_STATE;
        return jsonResponse({ data, updatedAt: row ? row.updated_at : new Date().toISOString() });
      }

      // Etapa 1 do 2FA: solicita código de 6 dígitos para um dos e-mails autorizados
      if (pathname === "/api/auth/request-code" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const email = normalizeEmail(body.email);
        if (!email || !isValidEmail(email)) {
          return jsonResponse({ error: "Informe um endereço de e-mail válido." }, 400);
        }

        const authorized = await getAuthorizedEmails(env.DB);
        const matched = authorized.find((item) => item.email === email);
        if (!matched) {
          return jsonResponse({ error: "Este e-mail não está autorizado para acesso administrativo." }, 403);
        }

        const now = Date.now();
        // Limpa códigos expirados e substitui qualquer código anterior desse e-mail
        await env.DB.prepare("DELETE FROM apox_otp_codes WHERE expires_at < ? OR email = ?").bind(now, email).run();

        const code = generateOtpCode();
        const codeHash = await sha256Hex(`${email}:${code}`);
        const expiresAt = now + OTP_TTL_MS;

        await env.DB
          .prepare("INSERT INTO apox_otp_codes (email, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, 0, ?)")
          .bind(email, codeHash, expiresAt, now)
          .run();

        try {
          await sendOtpEmail(env, email, code, matched.slot);
        } catch (sendErr) {
          await env.DB.prepare("DELETE FROM apox_otp_codes WHERE email = ?").bind(email).run();
          return jsonResponse({
            error: "Não foi possível enviar o e-mail de verificação agora. Verifique se o serviço de e-mail está configurado corretamente."
          }, 502);
        }

        return jsonResponse({
          ok: true,
          delivery: "email",
          emailMasked: maskEmail(email),
          expiresInSeconds: Math.floor(OTP_TTL_MS / 1000)
        });
      }

      // Etapa 2 do 2FA: valida o código de 6 dígitos e cria a sessão
      if (pathname === "/api/auth/verify-code" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const email = normalizeEmail(body.email);
        const code = String(body.code || "").replace(/\D/g, "").trim();

        if (!email || !isValidEmail(email)) {
          return jsonResponse({ error: "E-mail inválido." }, 400);
        }
        if (code.length !== 6) {
          return jsonResponse({ error: "Digite o código de 6 dígitos." }, 400);
        }

        const now = Date.now();
        const otpRow = await env.DB
          .prepare("SELECT id, code_hash, expires_at, attempts FROM apox_otp_codes WHERE email = ? ORDER BY id DESC LIMIT 1")
          .bind(email)
          .first();

        if (!otpRow) {
          return jsonResponse({ error: "Nenhum código ativo encontrado. Solicite um novo código." }, 400);
        }
        if (now > Number(otpRow.expires_at)) {
          await env.DB.prepare("DELETE FROM apox_otp_codes WHERE id = ?").bind(otpRow.id).run();
          return jsonResponse({ error: "Código expirado. Solicite um novo código." }, 401);
        }
        if (Number(otpRow.attempts) >= OTP_MAX_ATTEMPTS) {
          await env.DB.prepare("DELETE FROM apox_otp_codes WHERE id = ?").bind(otpRow.id).run();
          return jsonResponse({ error: "Muitas tentativas incorretas. Solicite um novo código." }, 429);
        }

        const inputHash = await sha256Hex(`${email}:${code}`);
        if (inputHash !== otpRow.code_hash) {
          const nextAttempts = Number(otpRow.attempts) + 1;
          await env.DB
            .prepare("UPDATE apox_otp_codes SET attempts = ? WHERE id = ?")
            .bind(nextAttempts, otpRow.id)
            .run();
          const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
          return jsonResponse({
            error: remaining > 0
              ? `Código incorreto. Restam ${remaining} ${remaining === 1 ? "tentativa" : "tentativas"}.`
              : "Código bloqueado por excesso de tentativas. Solicite um novo código."
          }, 401);
        }

        // Uso único: remove o código após validar
        await env.DB.prepare("DELETE FROM apox_otp_codes WHERE email = ?").bind(email).run();
        await env.DB.prepare("DELETE FROM apox_sessions WHERE expires_at < ?").bind(now).run();

        const token = generateToken();
        const expiresAt = now + SESSION_TTL_MS;
        await env.DB
          .prepare("INSERT INTO apox_sessions (token, email, expires_at) VALUES (?, ?, ?)")
          .bind(token, email, expiresAt)
          .run();

        const authorized = await getAuthorizedEmails(env.DB);
        return jsonResponse({
          token,
          email,
          expiresAt,
          authorizedEmails: {
            email1: authorized.find((e) => e.slot === 1)?.email || "",
            email2: authorized.find((e) => e.slot === 2)?.email || ""
          }
        });
      }

      // Verifica sessão atual
      if (pathname === "/api/auth/check" && request.method === "GET") {
        const session = await getSession(env.DB, request);
        if (!session) return jsonResponse({ authenticated: false });
        const authorized = await getAuthorizedEmails(env.DB);
        return jsonResponse({
          authenticated: true,
          email: session.email,
          emailDeliveryConfigured: Boolean(env.RESEND_API_KEY),
          authorizedEmails: {
            email1: authorized.find((e) => e.slot === 1)?.email || "",
            email2: authorized.find((e) => e.slot === 2)?.email || ""
          }
        });
      }

      // Logout
      if (pathname === "/api/auth/logout" && request.method === "POST") {
        const token = await getBearerToken(request);
        if (token) {
          await env.DB.prepare("DELETE FROM apox_sessions WHERE token = ?").bind(token).run();
        }
        return jsonResponse({ ok: true });
      }

      // Atualizar os 2 e-mails autorizados (exige sessão ativa)
      if (pathname === "/api/auth/emails" && request.method === "POST") {
        const session = await getSession(env.DB, request);
        if (!session) {
          return jsonResponse({ error: "Sessão expirada. Entre novamente como administrador." }, 401);
        }

        const body = await request.json().catch(() => ({}));
        const email1 = normalizeEmail(body.email1);
        const email2 = normalizeEmail(body.email2);

        if (!email1 || !isValidEmail(email1)) {
          return jsonResponse({ error: "Informe um e-mail principal válido." }, 400);
        }
        if (email2 && !isValidEmail(email2)) {
          return jsonResponse({ error: "O segundo e-mail informado não é válido." }, 400);
        }
        if (email2 && email2 === email1) {
          return jsonResponse({ error: "Os dois e-mails precisam ser diferentes." }, 400);
        }

        const nowIso = new Date().toISOString();
        const ops = [
          env.DB
            .prepare("INSERT INTO apox_admin_emails (slot, email, updated_at) VALUES (1, ?, ?) ON CONFLICT(slot) DO UPDATE SET email = excluded.email, updated_at = excluded.updated_at")
            .bind(email1, nowIso)
        ];

        if (email2) {
          ops.push(
            env.DB
              .prepare("INSERT INTO apox_admin_emails (slot, email, updated_at) VALUES (2, ?, ?) ON CONFLICT(slot) DO UPDATE SET email = excluded.email, updated_at = excluded.updated_at")
              .bind(email2, nowIso)
          );
        } else {
          ops.push(env.DB.prepare("DELETE FROM apox_admin_emails WHERE slot = 2"));
        }

        await env.DB.batch(ops);
        return jsonResponse({ ok: true, authorizedEmails: { email1, email2 } });
      }

      // Salvar todos os dados públicos no D1 (exige sessão ativa)
      if (pathname === "/api/data" && request.method === "PUT") {
        const session = await getSession(env.DB, request);
        if (!session) {
          return jsonResponse({ error: "Sessão expirada. Entre novamente como administrador." }, 401);
        }
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") {
          return jsonResponse({ error: "Dados inválidos." }, 400);
        }
        const cleanData = sanitizePublicState(body);
        cleanData.settings.updatedAt = `Atualizado em ${formatBrDate()}`;
        const now = new Date().toISOString();
        await env.DB
          .prepare("INSERT INTO apox_state (key, value, updated_at) VALUES ('main', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
          .bind(JSON.stringify(cleanData), now)
          .run();
        return jsonResponse({ ok: true, data: cleanData, updatedAt: now });
      }

      // Restaurar dados iniciais (exige sessão ativa)
      if (pathname === "/api/data/reset" && request.method === "POST") {
        const session = await getSession(env.DB, request);
        if (!session) {
          return jsonResponse({ error: "Sessão expirada. Entre novamente como administrador." }, 401);
        }
        const now = new Date().toISOString();
        await env.DB
          .prepare("INSERT INTO apox_state (key, value, updated_at) VALUES ('main', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
          .bind(JSON.stringify(DEFAULT_PUBLIC_STATE), now)
          .run();
        return jsonResponse({ ok: true, data: DEFAULT_PUBLIC_STATE, updatedAt: now });
      }

      return jsonResponse({ error: "Rota não encontrada." }, 404);
    } catch (err) {
      return jsonResponse({ error: "Erro interno no servidor.", detail: err?.message || String(err) }, 500);
    }
  }
};
