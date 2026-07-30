/**
 * GET /api/code-status?request_id=xxx   → 前端轮询付款状态
 * GET /api/code-status?code=xxx         → 页面加载时校验激活码有效性
 */
import { kv } from '@vercel/kv'

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') return res.status(200).end()

  const rid = req.query?.request_id || ''
  const code = req.query?.code || ''

  // 模式1：校验激活码有效性
  if (code) {
    try {
      const codeData = await kv.get(`code:${code}`)
      if (!codeData || codeData.remaining <= 0) {
        return res.json({ valid: false })
      }
      return res.json({ valid: true, remaining: codeData.remaining })
    } catch (e) {
      console.error('KV get error:', e)
      return res.json({ valid: false, error: '查询失败' })
    }
  }

  // 模式2：轮询付款请求状态
  if (!rid) return res.status(400).json({ error: 'missing request_id' })

  try {
    const data = await kv.get(`pay:${rid}`)
    if (!data) return res.json({ status: 'expired' })

    if (data.status === 'confirmed') {
      const codeData = await kv.get(`code:${data.code}`)
      return res.json({
        status: 'confirmed',
        code: data.code,
        remaining: codeData?.remaining ?? 0,
      })
    }

    // 超过 10 分钟未确认，视为过期
    if (Date.now() - data.created_at > 600_000) {
      return res.json({ status: 'expired' })
    }

    return res.json({ status: 'pending' })
  } catch (e) {
    console.error('KV get error:', e)
    return res.status(500).json({ error: '服务异常' })
  }
}
