// GERMAX - Servidor + Banco de dados (Node.js + Express + SQLite)
// Rodar:  npm install  &&  npm start   (abre em http://localhost:3000)
//
// Variáveis opcionais:
//   PORT          porta do servidor (padrão 3000)
//   DB_FILE       caminho do arquivo do banco (padrão ./germax.db)
//   ADMIN_EMAIL   e-mail do administrador (padrão germaxcentral@gmail.com)
//   ADMIN_SENHA   senha do administrador (criada na 1ª execução)

const express = require('express');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'germax.db');
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'germaxcentral@gmail.com').toLowerCase();
const FRONT_ORIGIN = (process.env.FRONT_ORIGIN || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
const STATUS = ['Recebida', 'Em atendimento', 'Cotação enviada', 'Fechada', 'Cancelada'];

// ===== BANCO =====
const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  whatsapp TEXT,
  senha_hash TEXT NOT NULL,
  admin INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cotacoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_email TEXT,
  nome TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  tipo TEXT NOT NULL,
  cidade TEXT DEFAULT 'Confresa-MT',
  mensagem TEXT,
  status TEXT NOT NULL DEFAULT 'Recebida',
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cotacoes_email ON cotacoes(usuario_email);
`);

// ===== SENHAS (scrypt com salt) =====
function hashSenha(senha) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(senha, salt, 64);
  return salt.toString('hex') + ':' + h.toString('hex');
}
function confereSenha(senha, guardado) {
  const [salt, h] = String(guardado).split(':');
  if (!salt || !h) return false;
  const novo = crypto.scryptSync(senha, Buffer.from(salt, 'hex'), 64);
  const velho = Buffer.from(h, 'hex');
  return velho.length === novo.length && crypto.timingSafeEqual(velho, novo);
}

// ===== ADMIN: criado na 1ª execução =====
(function garantirAdmin() {
  const ja = db.prepare('SELECT id FROM usuarios WHERE email = ?').get(ADMIN_EMAIL);
  if (ja) { db.prepare('UPDATE usuarios SET admin = 1 WHERE id = ?').run(ja.id); return; }
  const senha = process.env.ADMIN_SENHA || crypto.randomBytes(9).toString('base64url');
  db.prepare('INSERT INTO usuarios (nome, email, senha_hash, admin) VALUES (?,?,?,1)')
    .run('Admin GERMAX', ADMIN_EMAIL, hashSenha(senha));
  console.log('\n=== ADMIN CRIADO ===');
  console.log('E-mail:', ADMIN_EMAIL);
  if (!process.env.ADMIN_SENHA) console.log('Senha:', senha, ' (anote agora, ela não será mostrada de novo)');
  console.log('====================\n');
})();

// ===== SESSÕES =====
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function criarSessao(res, usuarioId, lembrar) {
  const token = crypto.randomBytes(32).toString('hex');
  const dur = lembrar ? 30 * 24 * 3600 : 24 * 3600;
  db.prepare('INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?,?,?)')
    .run(sha(token), usuarioId, Date.now() + dur * 1000);
  // Se o site (front) ficar em outro endereço, o cookie precisa de SameSite=None + Secure (exige HTTPS)
  const partes = ['germax_sid=' + token, 'Path=/', 'HttpOnly', FRONT_ORIGIN.length ? 'SameSite=None' : 'SameSite=Lax'];
  if (lembrar) partes.push('Max-Age=' + dur);
  if (process.env.NODE_ENV === 'production' || FRONT_ORIGIN.length) partes.push('Secure');
  res.setHeader('Set-Cookie', partes.join('; '));
}
function lerCookie(req, nome) {
  const m = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(nome + '='));
  return m ? m.slice(nome.length + 1) : null;
}
function sessaoAtual(req) {
  const t = lerCookie(req, 'germax_sid');
  if (!t) return null;
  const s = db.prepare(`SELECT u.id, u.nome, u.email, u.admin, s.expira_em
    FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ?`).get(sha(t));
  if (!s) return null;
  if (s.expira_em < Date.now()) { db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(sha(t)); return null; }
  return s;
}
setInterval(() => db.prepare('DELETE FROM sessoes WHERE expira_em < ?').run(Date.now()), 3600 * 1000).unref();

// ===== LIMITE DE TENTATIVAS =====
const tentativas = new Map();
function limite(max, janelaMs) {
  return (req, res, next) => {
    const k = req.ip + req.path, agora = Date.now();
    const lista = (tentativas.get(k) || []).filter(t => agora - t < janelaMs);
    if (lista.length >= max) return res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos.' });
    lista.push(agora); tentativas.set(k, lista); next();
  };
}
setInterval(() => tentativas.clear(), 3600 * 1000).unref();

// ===== APP =====
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
// Site em outro endereço (ex.: Netlify/GitHub Pages)? Liste a origem em FRONT_ORIGIN (separe por vírgula)
app.use('/api', (req, res, next) => {
  const o = req.headers.origin;
  if (o && FRONT_ORIGIN.includes(o)) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  next();
});
app.use(express.json({ limit: '20kb' }));
// corpo ausente ou que não seja JSON vira objeto vazio (evita erro 500)
app.use((req, res, next) => { if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) req.body = {}; next(); });
app.get('/api/saude', (req, res) => res.json({ ok: true, servidor: 'GERMAX' }));

const texto = (v, max) => String(v ?? '').trim().slice(0, max);
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const exigeLogin = (req, res, next) => { const s = sessaoAtual(req); if (!s) return res.status(401).json({ erro: 'Faça login.' }); req.sessao = s; next(); };
const exigeAdmin = (req, res, next) => { const s = sessaoAtual(req); if (!s || !s.admin) return res.status(403).json({ erro: 'Acesso negado.' }); req.sessao = s; next(); };
const publico = u => ({ nome: u.nome, email: u.email, admin: !!u.admin });

app.post('/api/cadastro', limite(10, 15 * 60e3), (req, res) => {
  const nome = texto(req.body.nome, 100), email = texto(req.body.email, 150).toLowerCase();
  const whatsapp = texto(req.body.whatsapp, 20), senha = String(req.body.senha || '');
  if (!nome || !emailOk(email) || senha.length < 6 || senha.length > 200) return res.status(400).json({ erro: 'Confira nome, e-mail e senha (mínimo 6 caracteres).' });
  if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(email)) return res.status(409).json({ erro: 'Esse e-mail já tem conta. Faça login.' });
  const r = db.prepare('INSERT INTO usuarios (nome, email, whatsapp, senha_hash) VALUES (?,?,?,?)').run(nome, email, whatsapp, hashSenha(senha));
  criarSessao(res, r.lastInsertRowid, !!req.body.lembrar);
  res.json({ nome, email, admin: false });
});

app.post('/api/login', limite(10, 15 * 60e3), (req, res) => {
  const email = texto(req.body.email, 150).toLowerCase(), senha = String(req.body.senha || '');
  const u = db.prepare('SELECT * FROM usuarios WHERE email = ?').get(email);
  if (!u || !confereSenha(senha, u.senha_hash)) return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
  criarSessao(res, u.id, !!req.body.lembrar);
  res.json(publico(u));
});

app.post('/api/logout', (req, res) => {
  const t = lerCookie(req, 'germax_sid');
  if (t) db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(sha(t));
  res.setHeader('Set-Cookie', 'germax_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/eu', (req, res) => {
  const s = sessaoAtual(req);
  res.json(s ? publico(s) : null);
});

app.post('/api/cotacoes', limite(20, 15 * 60e3), (req, res) => {
  const s = sessaoAtual(req);
  const nome = texto(req.body.nome, 100), whatsapp = texto(req.body.whatsapp, 20), tipo = texto(req.body.tipo, 60);
  const cidade = texto(req.body.cidade, 80) || 'Confresa-MT', mensagem = texto(req.body.mensagem, 1000);
  if (!nome || !whatsapp || !tipo) return res.status(400).json({ erro: 'Preencha nome, WhatsApp e tipo de seguro.' });
  const r = db.prepare('INSERT INTO cotacoes (usuario_email, nome, whatsapp, tipo, cidade, mensagem) VALUES (?,?,?,?,?,?)')
    .run(s ? s.email : null, nome, whatsapp, tipo, cidade, mensagem);
  res.json({ id: r.lastInsertRowid });
});

app.get('/api/cotacoes/minhas', exigeLogin, (req, res) => {
  res.json(db.prepare('SELECT * FROM cotacoes WHERE usuario_email = ? ORDER BY id DESC').all(req.sessao.email));
});

app.get('/api/admin/cotacoes', exigeAdmin, (req, res) => {
  res.json(db.prepare('SELECT * FROM cotacoes ORDER BY id DESC').all());
});

app.patch('/api/admin/cotacoes/:id', exigeAdmin, (req, res) => {
  const status = String(req.body.status || '');
  if (!STATUS.includes(status)) return res.status(400).json({ erro: 'Status inválido.' });
  const r = db.prepare('UPDATE cotacoes SET status = ? WHERE id = ?').run(status, Number(req.params.id));
  res.json({ ok: r.changes > 0 });
});

// Redefinir senha de um cliente (só admin; não existe reset aberto)
app.post('/api/admin/redefinir-senha', exigeAdmin, (req, res) => {
  const email = texto(req.body.email, 150).toLowerCase(), nova = String(req.body.nova || '');
  if (nova.length < 6) return res.status(400).json({ erro: 'Senha com no mínimo 6 caracteres.' });
  const r = db.prepare('UPDATE usuarios SET senha_hash = ? WHERE email = ?').run(hashSenha(nova), email);
  if (!r.changes) return res.status(404).json({ erro: 'E-mail não encontrado.' });
  db.prepare('DELETE FROM sessoes WHERE usuario_id = (SELECT id FROM usuarios WHERE email = ?)').run(email);
  res.json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));
// erros (JSON malformado, corpo grande, falha inesperada) sempre voltam em JSON
app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || err.status === 400)) return res.status(400).json({ erro: 'Dados inválidos.' });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ erro: 'Dados grandes demais.' });
  console.error(err);
  res.status(500).json({ erro: 'Erro interno no servidor.' });
});

// ===== ARQUIVOS DO SITE (só o que é público) =====
const arq = f => (req, res) => res.sendFile(path.join(__dirname, f));
app.get('/', arq('index.html'));
app.get('/index.html', arq('index.html'));
app.get('/style.css', arq('style.css'));
app.get('/script.js', arq('script.js'));
app.get('/config.js', arq('config.js'));
app.get('/logo.png', arq('logo.png'));
app.use('/fotos', express.static(path.join(__dirname, 'fotos'), { dotfiles: 'deny' }));

const servidor = app.listen(PORT, () => console.log('GERMAX no ar: http://localhost:' + PORT + '  (abra ESSE endereço no navegador)'));
servidor.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error('A porta ' + PORT + ' já está em uso. Feche o outro programa ou use outra porta (ex.: PORT=3001 npm start).');
  else console.error(e);
  process.exit(1);
});
