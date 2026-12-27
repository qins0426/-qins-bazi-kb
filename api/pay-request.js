/**
 * POST /api/pay-request
 * 用户点击"我已付款"后调用，创建请求、发 ntfy 通知到你手机
 */
import { kv } from '@vercel/kv'

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // 生成唯一请求 ID（12 位）
  const rid = crypto.randomUUID().slice(0, 12)

  // 写入 KV: 状态 = pending
  await kv.set(`pay:${rid}`, {
    status: 'pending',
    created_at: Date.now(),
  })

  // 发送 ntfy 通知
  const ntfyTopic = process.env.NTFY_TOPIC
  const confirmToken = process.env.CONFIRM_SECRET
  const confirmUrl = `https://qinsbazi.work/api/confirm-pay?id=${rid}&token=${confirmToken}`

  if (ntfyTopic) {
    try {
      const body = `Bazi KB - New Payment\n\nClick to confirm:\n${confirmUrl}\n\nRequest: ${rid}`
      await fetch(`https://ntfy.sh/${ntfyTopic}`, {
        method: 'POST',
        headers: {
          'Title': 'Bazi KB - New Payment',
          'Click': confirmUrl,
          'Priority': 'high',
        },
        body,
      })
    } catch (e) {
      console.error('ntfy send error:', e)
    }
  }

  return res.json({ request_id: rid })
}
