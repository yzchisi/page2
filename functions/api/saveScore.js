// 统一封装带 CORS 的返回
function corsJson(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Access-Control-Allow-Origin": "https://yzchsi.cc.cd",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}

// ========== IP 限流防护（D1 原子计数，写入接口每日 20 次） ==========
// 使用一条 upsert 完成「未到上限则 +1，已到上限则不写」：
// meta.changes > 0 表示本次允许并已计数；为 0 表示已达上限。
async function consumeDailyLimit(db, limitKey, limit) {
  const now = new Date().toISOString();
  const result = await db.prepare(`
    INSERT INTO rate_limits (limit_key, count, updated_at)
    VALUES (?, 1, ?)
    ON CONFLICT(limit_key) DO UPDATE SET
      count = count + 1,
      updated_at = excluded.updated_at
    WHERE count < ?
  `).bind(limitKey, now, limit).run();
  return !!(result && result.meta && result.meta.changes > 0);
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const clientIP = request.headers.get('CF-Connecting-IP');
  if (!clientIP) {
    return corsJson({ code: -1, msg: "无法验证访问来源" });
  }

  // 应急开关 READONLY=1：暂停所有保存，保护 D1 写入额度（查询不受影响）
  if (env.READONLY === "1" || env.READONLY === "true") {
    return corsJson({ code: -1, msg: "系统繁忙，暂时无法修改成绩，请稍后再试" });
  }

  const today = new Date().toISOString().split('T')[0];
  const DAILY_SAVE_LIMIT = 20;

  try {
    const body = await context.request.json();
    const { apiSecret, examId, total, sub1, sub2, sub3, sub4 } = body;

    if (apiSecret !== context.env.API_SECRET) {
      return corsJson({ code: -1, msg: "非法访问" });
    }
    if (!examId) {
      return corsJson({ code: -1, msg: "缺少准考证号" });
    }

    // 修改次数按「IP + 准考证号」每日计数：同一校园网/宿舍出口 IP 下，
    // 不同考生各自享有 20 次，互不占用（同一考生换 IP 会单独计数）。
    const limitKey = `save_score_limit_${clientIP}_${examId}_${today}`;
    const db = context.env.DB;

    // saveToDb=0 的考生只能在本地保存，服务端拒绝写库且不消耗保存次数。
    // 用 SELECT * 兼容尚未执行 ALTER TABLE 迁移的旧库（缺列时按默认 1 处理）。
    const user = await db.prepare(`
      SELECT * FROM users WHERE examId = ?
    `).bind(examId).first();
    if (!user) {
      return corsJson({ code: -1, msg: "用户不存在" });
    }
    if (user.saveToDb === 0 || user.saveToDb === "0" || user.saveToDb === false) {
      return corsJson({ code: -1, msg: "该成绩仅保存在本地，无法写入数据库" });
    }

    // 先占次数再写库：超过上限的请求不会改动成绩
    let allowed;
    try {
      allowed = await consumeDailyLimit(db, limitKey, DAILY_SAVE_LIMIT);
    } catch (e) {
      console.error('D1 限流计数失败：', e);
      return corsJson({ code: -1, msg: "服务临时异常，请稍后再试" });
    }
    if (!allowed) {
      return corsJson({
        code: -1,
        msg: `今日修改次数已达上限（${DAILY_SAVE_LIMIT} 次），请明日再试`
      });
    }

    await db.prepare(`
      UPDATE users
      SET total=?, sub1=?, sub2=?, sub3=?, sub4=?
      WHERE examId = ?
    `).bind(total, sub1, sub2, sub3, sub4, examId).run();

    return corsJson({ code: 1, msg: "保存成功" });
  } catch (e) {
    return corsJson({ code: -1, msg: "保存失败：" + e.message });
  }
}

// 处理跨域预检
export const onRequestOptions = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "https://yzchsi.cc.cd",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400"
    }
  });
};
