const { createToken, hashPassword, verifyPassword } = require("./_auth");
const { query } = require("./_db");

const ADMIN_RESET_CODE = process.env.ADMIN_RESET_CODE || "ljd8255502";

module.exports = async function handler(request, response) {
  try {
    if (request.method === "GET") {
      const result = await query("select name from admin_user order by created_at asc limit 1");
      return response.status(200).json({
        hasAdmin: result.rowCount > 0,
        name: result.rows[0]?.name || null,
      });
    }

    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST");
      return response.status(405).json({ error: "Method not allowed" });
    }

    const body = request.body || {};
    if (body.action === "setup") return setupAdmin(body, response);
    if (body.action === "login") return loginAdmin(body, response);
    if (body.action === "reset") return resetAdmin(body, response);

    return response.status(400).json({ error: "未知操作" });
  } catch (error) {
    const code = error.statusCode || 500;
    return response.status(code).json({ error: error.message || "服务器错误" });
  }
};

async function setupAdmin(body, response) {
  const name = String(body.name || "").trim();
  const password = String(body.password || "");
  if (!name || password.length < 4) {
    return response.status(400).json({ error: "管理员名称和密码不符合要求" });
  }

  const existing = await query("select id from admin_user limit 1");
  if (existing.rowCount) {
    return response.status(409).json({ error: "管理员已存在" });
  }

  const passwordData = hashPassword(password);
  await query(
    "insert into admin_user (id, name, password_hash, salt, iterations) values ($1, $2, $3, $4, $5)",
    ["main", name, passwordData.hash, passwordData.salt, passwordData.iterations],
  );

  if (body.state) {
    await query(
      `insert into schedule_state (id, data, updated_at)
       values ('main', $1, now())
       on conflict (id) do update set data = excluded.data, updated_at = now()`,
      [JSON.stringify(stripAdmin(body.state))],
    );
  }

  return response.status(200).json({ token: createToken(name), name });
}

async function loginAdmin(body, response) {
  const name = String(body.name || "").trim();
  const password = String(body.password || "");
  const result = await query("select * from admin_user where name = $1 limit 1", [name]);

  if (!result.rowCount || !verifyPassword(password, result.rows[0])) {
    return response.status(401).json({ error: "管理员名称或密码不正确" });
  }

  return response.status(200).json({ token: createToken(name), name });
}

async function resetAdmin(body, response) {
  const resetCode = String(body.resetCode || "").trim();
  if (resetCode !== ADMIN_RESET_CODE) {
    return response.status(403).json({ error: "重置码不正确" });
  }

  await query("delete from admin_user");
  return response.status(200).json({ ok: true });
}

function stripAdmin(state) {
  return {
    ...state,
    admin: null,
  };
}
