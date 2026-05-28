const { requireAdmin } = require("./_auth");
const { query } = require("./_db");

module.exports = async function handler(request, response) {
  try {
    if (request.method === "GET") {
      const result = await query("select data, updated_at from schedule_state where id = 'main'");
      return response.status(200).json({
        state: result.rows[0]?.data || null,
        updatedAt: result.rows[0]?.updated_at || null,
      });
    }

    if (request.method === "PUT") {
      const admin = await requireAdmin(request, response);
      if (!admin) return;

      const state = stripAdmin(request.body?.state);
      if (!state || !Array.isArray(state.meetings)) {
        return response.status(400).json({ error: "排班数据格式不正确" });
      }

      await query(
        `insert into schedule_state (id, data, updated_at)
         values ('main', $1, now())
         on conflict (id) do update set data = excluded.data, updated_at = now()`,
        [JSON.stringify(state)],
      );

      return response.status(200).json({ ok: true });
    }

    response.setHeader("Allow", "GET, PUT");
    return response.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    const code = error.statusCode || 500;
    return response.status(code).json({ error: error.message || "服务器错误" });
  }
};

function stripAdmin(state) {
  if (!state) return null;
  return {
    ...state,
    admin: null,
  };
}
