// 统一封装带 CORS 的返回
function corsJson(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}

// ========== IP 限流防护（D1 原子计数，每日 100 次） ==========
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
  const today = new Date().toISOString().split('T')[0];
  const DAILY_QUERY_LIMIT = 100;

  // ========== 业务逻辑 ==========
  try {
    const body = await context.request.json();
    const { apiSecret, name, idCard, examId } = body;

    if (apiSecret !== context.env.API_SECRET) {
      return corsJson({ code: -1, msg: "非法访问" });
    }
    // 查询只校验姓名 + 准考证号；证件号码仅要求非空，不参与匹配
    if (!name || !idCard || !examId) {
      return corsJson({ code: -1, msg: "信息不能为空" });
    }

    // 查询次数按「IP + 准考证号」每日计数：同一校园网/宿舍出口 IP 下，
    // 不同考生各自享有 100 次，互不占用（同一考生换 IP 会单独计数）。
    const limitKey = `query_user_limit_${clientIP}_${examId}_${today}`;
    const db = context.env.DB;
    const { results } = await db.prepare(`
      SELECT * FROM users WHERE name = ? AND examId = ? LIMIT 1
    `).bind(name, examId).all();

    if (results.length === 0) {
      return corsJson({ code: 0, msg: "用户不存在" });
    }

    // 只对成功查询计数（保持与原 KV 版本一致：用户不存在不扣次数）
    // 应急开关 RATE_LIMIT_OFF=1：暂停 D1 计数，查询只读，用于写入额度告急时
    // 保住查询能力（此时应配合 Cloudflare WAF / Bot Fight 挡刷）。
    const rateLimitOff =
      env.RATE_LIMIT_OFF === "1" || env.RATE_LIMIT_OFF === "true";

    if (!rateLimitOff) {
      let allowed;
      try {
        allowed = await consumeDailyLimit(db, limitKey, DAILY_QUERY_LIMIT);
      } catch (e) {
        console.error('D1 限流计数失败：', e);
        return corsJson({ code: -1, msg: "服务临时异常，请稍后再试" });
      }
      if (!allowed) {
        return corsJson({
          code: -1,
          msg: `今日查询次数已达上限（${DAILY_QUERY_LIMIT} 次），请明日再试`
        });
      }
    }

    const u = results[0];
    return corsJson({
      code: 1,
      data: {
        name: u.name,
        idCard: u.idCard,
        idNumber: u.idNumber,
        examId: u.examId,
        total: u.total,
        sub1: u.sub1,
        sub2: u.sub2,
        sub3: u.sub3,
        sub4: u.sub4,
        editable: u.editable === 1 || u.editable === "1" || u.editable === true,
        // 1 = 科目分数修改保存回数据库；0 = 只保存在浏览器 localStorage。
        // 旧库/旧数据没有该列或值为 NULL 时按默认 1 处理。
        saveToDb: u.saveToDb === 0 || u.saveToDb === "0" || u.saveToDb === false ? 0 : 1,
        unit: u.unit,
        unitDesc: u.unitDesc,
        remark: u.remark,
        serialNumber: u.serialNumber || "133910161549592044319"
      }
    });
  } catch (e) {
    return corsJson({ code: -1, msg: "错误：" + e.message });
  }
}

export const onRequestOptions = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400"
    }
  });
};
