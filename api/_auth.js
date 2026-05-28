const crypto = require("crypto");
const { query } = require("./_db");

const ITERATIONS = 120000;
const KEY_LENGTH = 32;
const DIGEST = "sha256";

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex"), iterations = ITERATIONS) {
  const hash = crypto.pbkdf2Sync(password, salt, iterations, KEY_LENGTH, DIGEST).toString("hex");
  return { hash, salt, iterations };
}

function verifyPassword(password, user) {
  const { hash } = hashPassword(password, user.salt, user.iterations);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(user.password_hash, "hex"));
}

function getSecret() {
  return process.env.ADMIN_SESSION_SECRET || process.env.DATABASE_URL || process.env.POSTGRES_URL || "change-this-secret";
}

function signToken(payload) {
  const body = base64Url(JSON.stringify(payload));
  const signature = crypto.createHmac("sha256", getSecret()).update(body).digest("base64url");
  return `${body}.${signature}`;
}

function createToken(name) {
  return signToken({
    name,
    exp: Date.now() + 1000 * 60 * 60 * 8,
  });
}

function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [body, signature] = token.split(".");
  const expected = crypto.createHmac("sha256", getSecret()).update(body).digest("base64url");
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length) return null;
  if (!crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

async function requireAdmin(request, response) {
  const auth = request.headers.authorization || "";
  const payload = verifyToken(auth.replace(/^Bearer\s+/i, ""));
  if (!payload) {
    response.status(401).json({ error: "未认证或登录已过期" });
    return null;
  }

  const result = await query("select id from admin_user where name = $1 limit 1", [payload.name]);
  if (!result.rowCount) {
    response.status(401).json({ error: "管理员不存在" });
    return null;
  }

  return payload;
}

function base64Url(value) {
  return Buffer.from(value).toString("base64url");
}

module.exports = {
  createToken,
  hashPassword,
  requireAdmin,
  verifyPassword,
};
