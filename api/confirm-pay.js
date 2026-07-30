/**
 * GET /api/confirm-pay?id=xxx&token=yyy
 * 你在手机上点 ntfy 推送链接确认付款
 * 从激活码池中取一个码分配给该请求，KV 状态置为 confirmed
 */
import { kv } from '@vercel/kv'

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')

  if (req.method === 'OPTIONS') return res.status(200).end()

  const rid = req.query?.id || ''
  const token = req.query?.token || ''

  // 安全校验
  if (token !== process.env.CONFIRM_SECRET) {
    res.status(403)
    return res.send(htmlPage('❌ 无权限', '无效的确认令牌'))
  }

  try {
    const payData = await kv.get(`pay:${rid}`)
    if (!payData) {
      res.status(404)
      return res.send(htmlPage('❌ 请求不存在', '该请求可能已过期'))
    }
    if (payData.status === 'confirmed') {
      return res.send(htmlPage('✅ 已确认过', `激活码已在用户端显示`, payData.code))
    }
    if (Date.now() - payData.created_at > 600_000) {
      res.status(410)
      return res.send(htmlPage('⏰ 请求已过期', '超过10分钟未确认'))
    }

    // 从 KV 或环境变量中获取激活码池
    const poolRaw = (await kv.get('paid_codes_pool')) || process.env.PAID_CODES || ''
    const pool = poolRaw.split(',').map(c => c.trim()).filter(Boolean)
    if (pool.length === 0) {
      res.status(500)
      return res.send(htmlPage('⚠️ 激活码已用完', '请联系管理员补充激活码'))
    }

    const code = pool[0]
    const remainingPool = pool.slice(1).join(',')

    // 更新 KV
    await kv.set(`pay:${rid}`, { ...payData, status: 'confirmed', code, confirmed_at: Date.now() })
    await kv.set(`code:${code}`, { remaining: 8, request_id: rid, created_at: Date.now() })
    await kv.set('paid_codes_pool', remainingPool)

    return res.send(htmlPage(
      '✅ 已确认',
      `用户端会自动刷新显示激活码`,
      code,
      `剩余激活码数量：${pool.length - 1}`,
    ))
  } catch (e) {
    console.error('confirm-pay error:', e)
    res.status(500)
    return res.send(htmlPage('❌ 服务异常', e.message))
  }
}

// 简洁的 HTML 确认页面（移动端友好）
function htmlPage(title, subtitle, code, extra) {
  const codeBlock = code
    ? `<div style="background:#1e293b;border-radius:8px;padding:16px;margin:16px 0;text-align:center">
       <div style="color:#64748b;font-size:12px;margin-bottom:4px">激活码</div>
       <div style="color:#fbbf24;font-family:monospace;font-size:1.5rem;font-weight:bold;letter-spacing:4px">${code}</div>
     </div>`
    : ''

  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:system-ui,-apple-system,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; background:#0f172a; color:#e2e8f0; text-align:center; padding:20px; }
  .card { max-width:360px; width:100%; }
  h1 { font-size:1.8rem; margin-bottom:12px; }
  p { color:#94a3b8; margin-bottom:8px; }
  .extra { color:#64748b; font-size:12px; margin-top:12px; }
</style></head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p>${subtitle}</p>
    ${codeBlock}
    ${extra ? `<div class="extra">${extra}</div>` : ''}
  </div>
</body></html>`
}
