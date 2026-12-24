const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const DATA_FILE = process.env.DATA_FILE || path.join(DATA_DIR, "apox-db.json");

const DEFAULT_PRIMARY_EMAIL = "emanuelpc1top@gmail.com";
const DEFAULT_SECONDARY_EMAIL = "carlosliver237@gmail.com";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutos
const OTP_MAX_ATTEMPTS = 5;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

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

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

const BLOCKED_FILES = new Set(["server.js", "worker.js", "wrangler.jsonc", "package.json", "package-lock.json", "AGENTS.md"]);

function sha256Hex(text) {
  return crypto.createHash("sha256").update(String(text)).digest("hex");
}

function generateToken() {
  return crypto.randomBytes(24).toString("hex");
}

function generateOtpCode() {
  return String(100000 + crypto.randomInt(0, 900000));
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

function createInitialDb() {
  return {
    state: JSON.parse(JSON.stringify(DEFAULT_PUBLIC_STATE)),
    updatedAt: new Date().toISOString(),
    authorizedEmails: {
      email1: DEFAULT_PRIMARY_EMAIL,
      email2: DEFAULT_SECONDARY_EMAIL
    },
    otpCodes: [],
    sessions: []
  };
}

function loadDb() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      const initial = createInitialDb();
      saveDb(initial);
      return initial;
    }
    const raw = fs.readFileSync(DATA_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return {
      state: sanitizePublicState(parsed.state),
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      authorizedEmails: {
        email1: normalizeEmail(parsed.authorizedEmails?.email1) || DEFAULT_PRIMARY_EMAIL,
        email2: normalizeEmail(parsed.authorizedEmails?.email2) || ""
      },
      otpCodes: Array.isArray(parsed.otpCodes) ? parsed.otpCodes : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : []
    };
  } catch {
    return createInitialDb();
  }
}

function saveDb(db) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), "utf-8");
}

let db = loadDb();

function getBearerToken(req) {
  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) return "";
  return auth.slice(7).trim();
}

function getSession(req) {
  const token = getBearerToken(req);
  if (!token) return null;
  const idx = db.sessions.findIndex((s) => s.token === token);
  if (idx === -1) return null;
  const session = db.sessions[idx];
  if (Date.now() > Number(session.expiresAt)) {
    db.sessions.splice(idx, 1);
    saveDb(db);
    return null;
  }
  return session;
}

function sendJson(res, data, status = 200) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        req.destroy();
        resolve(null);
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve(null);
      }
    });
    req.on("error", () => resolve(null));
  });
}

async function sendOtpEmail(toEmail, code, slot = 1) {
  const apiKey = slot === 2
    ? (process.env.RESEND_API_KEY_2 || process.env.RESEND_API_KEY)
    : process.env.RESEND_API_KEY;

  if (!apiKey) {
    throw new Error("Serviço de e-mail não configurado para este usuário.");
  }

  const fromAddress = process.env.EMAIL_FROM || "APOX Admin <onboarding@resend.dev>";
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
    throw new Error(`Falha ao enviar e-mail (${res.status}): ${errText.slice(0, 160)}`);
  }
}

function serveStatic(req, res, pathname) {
  let relPath = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
  relPath = relPath.replace(/^\/+/, "");

  // Bloqueia acesso a arquivos internos/dados/parent directory
  const baseName = path.basename(relPath);
  if (
    relPath.includes("..") ||
    relPath.startsWith("data/") ||
    relPath.startsWith(".") ||
    BLOCKED_FILES.has(baseName)
  ) {
    sendJson(res, { error: "Acesso negado." }, 403);
    return;
  }

  const filePath = path.resolve(ROOT_DIR, relPath);
  if (!filePath.startsWith(ROOT_DIR)) {
    sendJson(res, { error: "Acesso negado." }, 403);
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      const fallback = path.join(ROOT_DIR, "index.html");
      fs.readFile(fallback, (fbErr, content) => {
        if (fbErr) {
          sendJson(res, { error: "Arquivo não encontrado." }, 404);
          return;
        }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(content);
      });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": contentType });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const { pathname } = url;

  if (!pathname.startsWith("/api/")) {
    serveStatic(req, res, pathname);
    return;
  }

  try {
    if (pathname === "/api/state" && req.method === "GET") {
      return sendJson(res, { data: db.state, updatedAt: db.updatedAt });
    }

    if (pathname === "/api/auth/request-code" && req.method === "POST") {
      const body = (await readJsonBody(req)) || {};
      const email = normalizeEmail(body.email);
      if (!email || !isValidEmail(email)) {
        return sendJson(res, { error: "Informe um endereço de e-mail válido." }, 400);
      }

      let slot = 0;
      if (db.authorizedEmails.email1 && email === db.authorizedEmails.email1) slot = 1;
      else if (db.authorizedEmails.email2 && email === db.authorizedEmails.email2) slot = 2;

      if (!slot) {
        return sendJson(res, { error: "Este e-mail não está autorizado para acesso administrativo." }, 403);
      }

      const now = Date.now();
      db.otpCodes = db.otpCodes.filter((c) => now < c.expiresAt && c.email !== email);

      const code = generateOtpCode();
      const otpEntry = {
        email,
        codeHash: sha256Hex(`${email}:${code}`),
        expiresAt: now + OTP_TTL_MS,
        attempts: 0,
        createdAt: now
      };
      db.otpCodes.push(otpEntry);
      saveDb(db);

      try {
        await sendOtpEmail(email, code, slot);
      } catch (err) {
        db.otpCodes = db.otpCodes.filter((c) => c.email !== email);
        saveDb(db);
        console.error("[APOX 2FA]", err.message);
        return sendJson(res, {
          error: "Não foi possível enviar o e-mail de verificação agora. Verifique se o serviço de e-mail está configurado corretamente."
        }, 502);
      }

      return sendJson(res, {
        ok: true,
        delivery: "email",
        emailMasked: maskEmail(email),
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000)
      });
    }

    if (pathname === "/api/auth/verify-code" && req.method === "POST") {
      const body = (await readJsonBody(req)) || {};
      const email = normalizeEmail(body.email);
      const code = String(body.code || "").replace(/\D/g, "").trim();

      if (!email || !isValidEmail(email)) return sendJson(res, { error: "E-mail inválido." }, 400);
      if (code.length !== 6) return sendJson(res, { error: "Digite o código de 6 dígitos." }, 400);

      const now = Date.now();
      const otp = db.otpCodes.find((c) => c.email === email);
      if (!otp) return sendJson(res, { error: "Nenhum código ativo encontrado. Solicite um novo código." }, 400);
      if (now > otp.expiresAt) {
        db.otpCodes = db.otpCodes.filter((c) => c.email !== email);
        saveDb(db);
        return sendJson(res, { error: "Código expirado. Solicite um novo código." }, 401);
      }
      if (otp.attempts >= OTP_MAX_ATTEMPTS) {
        db.otpCodes = db.otpCodes.filter((c) => c.email !== email);
        saveDb(db);
        return sendJson(res, { error: "Muitas tentativas incorretas. Solicite um novo código." }, 429);
      }

      if (sha256Hex(`${email}:${code}`) !== otp.codeHash) {
        otp.attempts += 1;
        saveDb(db);
        const remaining = Math.max(0, OTP_MAX_ATTEMPTS - otp.attempts);
        return sendJson(res, {
          error: remaining > 0
            ? `Código incorreto. Restam ${remaining} ${remaining === 1 ? "tentativa" : "tentativas"}.`
            : "Código bloqueado por excesso de tentativas. Solicite um novo código."
        }, 401);
      }

      db.otpCodes = db.otpCodes.filter((c) => c.email !== email);
      db.sessions = db.sessions.filter((s) => now < s.expiresAt);

      const token = generateToken();
      const expiresAt = now + SESSION_TTL_MS;
      db.sessions.push({ token, email, expiresAt });
      saveDb(db);

      return sendJson(res, {
        token,
        email,
        expiresAt,
        authorizedEmails: { ...db.authorizedEmails }
      });
    }

    if (pathname === "/api/auth/check" && req.method === "GET") {
      const session = getSession(req);
      if (!session) return sendJson(res, { authenticated: false });
      return sendJson(res, {
        authenticated: true,
        email: session.email,
        emailDeliveryConfigured: Boolean(process.env.RESEND_API_KEY),
        authorizedEmails: { ...db.authorizedEmails }
      });
    }

    if (pathname === "/api/auth/logout" && req.method === "POST") {
      const token = getBearerToken(req);
      if (token) {
        db.sessions = db.sessions.filter((s) => s.token !== token);
        saveDb(db);
      }
      return sendJson(res, { ok: true });
    }

    if (pathname === "/api/auth/emails" && req.method === "POST") {
      if (!getSession(req)) {
        return sendJson(res, { error: "Sessão expirada. Entre novamente como administrador." }, 401);
      }
      const body = (await readJsonBody(req)) || {};
      const email1 = normalizeEmail(body.email1);
      const email2 = normalizeEmail(body.email2);

      if (!email1 || !isValidEmail(email1)) return sendJson(res, { error: "Informe um e-mail principal válido." }, 400);
      if (email2 && !isValidEmail(email2)) return sendJson(res, { error: "O segundo e-mail informado não é válido." }, 400);
      if (email2 && email2 === email1) return sendJson(res, { error: "Os dois e-mails precisam ser diferentes." }, 400);

      db.authorizedEmails = { email1, email2 };
      saveDb(db);
      return sendJson(res, { ok: true, authorizedEmails: { ...db.authorizedEmails } });
    }

    if (pathname === "/api/data" && req.method === "PUT") {
      if (!getSession(req)) {
        return sendJson(res, { error: "Sessão expirada. Entre novamente como administrador." }, 401);
      }
      const body = await readJsonBody(req);
      if (!body || typeof body !== "object") return sendJson(res, { error: "Dados inválidos." }, 400);
      db.state = sanitizePublicState(body);
      db.state.settings.updatedAt = `Atualizado em ${formatBrDate()}`;
      db.updatedAt = new Date().toISOString();
      saveDb(db);
      return sendJson(res, { ok: true, data: db.state, updatedAt: db.updatedAt });
    }

    if (pathname === "/api/data/reset" && req.method === "POST") {
      if (!getSession(req)) {
        return sendJson(res, { error: "Sessão expirada. Entre novamente como administrador." }, 401);
      }
      db.state = JSON.parse(JSON.stringify(DEFAULT_PUBLIC_STATE));
      db.updatedAt = new Date().toISOString();
      saveDb(db);
      return sendJson(res, { ok: true, data: db.state, updatedAt: db.updatedAt });
    }

    return sendJson(res, { error: "Rota não encontrada." }, 404);
  } catch (err) {
    console.error("[APOX Server Error]", err);
    return sendJson(res, { error: "Erro interno no servidor." }, 500);
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`APOX server running on http://0.0.0.0:${PORT}`);
});
