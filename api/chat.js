/**
 * Vercel Serverless Function — AI命理师 /api/chat
 * SSE 流式对话端点
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { kv } from '@vercel/kv'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.resolve(__dirname, '..')
const DATA_DIR = path.join(PROJECT_ROOT, 'public', 'data')

// ---- 预加载数据（利用 Vercel 冷启动缓存） ----
let wikiIndex = null
let graph = null
let indexByTitle = null
let slugNeighbors = null

function loadData() {
  if (wikiIndex) return // 缓存

  const wikiPath = path.join(DATA_DIR, 'wiki-index.json')
  const graphPath = path.join(DATA_DIR, 'graph.json')

  wikiIndex = JSON.parse(fs.readFileSync(wikiPath, 'utf-8'))
  graph = JSON.parse(fs.readFileSync(graphPath, 'utf-8'))

  indexByTitle = Object.create(null)
  for (const entry of wikiIndex) {
    indexByTitle[entry.title] = entry
  }

  // 构建图谱邻居关系
  const nodeNeighbors = Object.create(null)
  for (const edge of graph.edges) {
    if (!nodeNeighbors[edge.source]) nodeNeighbors[edge.source] = []
    if (!nodeNeighbors[edge.target]) nodeNeighbors[edge.target] = []
    nodeNeighbors[edge.source].push(edge.target)
    nodeNeighbors[edge.target].push(edge.source)
  }

  // slug → nodeId
  const slugToNodeId = Object.create(null)
  for (const node of graph.nodes) {
    const parts = node.id.split('/')
    const title = parts.length > 1 ? parts.slice(1).join('/') : node.id
    slugToNodeId[title] = node.id
  }

  // slug → neighbor slugs
  slugNeighbors = Object.create(null)
  for (const entry of wikiIndex) {
    const nodeId = slugToNodeId[entry.slug]
    if (nodeId && nodeNeighbors[nodeId]) {
      const neighbors = []
      for (const nid of nodeNeighbors[nodeId]) {
        const parts = nid.split('/')
        const t = parts.length > 1 ? parts.slice(1).join('/') : nid
        if (indexByTitle[t]) neighbors.push(t)
      }
      slugNeighbors[entry.slug] = neighbors
    } else {
      slugNeighbors[entry.slug] = []
    }
  }
}

// ---- ngram 评分 ----
function ngramScore(question, entry) {
  let score = 0
  if (question.includes(entry.title)) score += 50
  if (entry.title.includes(question)) score += 40

  for (let len = 2; len <= 4; len++) {
    for (let i = 0; i <= question.length - len; i++) {
      const ng = question.slice(i, i + len)
      if (entry.title.includes(ng)) score += 8
      if (entry.summary && entry.summary.includes(ng)) score += 3
    }
  }

  for (const link of entry.links || []) {
    if (question.includes(link)) score += 6
  }
  return score
}

// ---- 检索 ----
function retrieveContext(question, topK = 4, maxNeighbors = 2, maxTotal = 6) {
  const scored = wikiIndex.map(entry => ({ entry, score: ngramScore(question, entry) }))
  scored.sort((a, b) => b.score - a.score)

  const selected = new Set()
  const result = []

  for (const item of scored) {
    if (result.length >= topK) break
    if (item.score > 0) { result.push(item.entry); selected.add(item.entry.slug) }
  }
  if (result.length < topK) {
    for (const item of scored) {
      if (result.length >= topK) break
      if (!selected.has(item.entry.slug)) { result.push(item.entry); selected.add(item.entry.slug) }
    }
  }

  // 图谱扩展
  const neighborCandidates = []
  for (const page of result) {
    for (const ns of slugNeighbors[page.slug] || []) {
      if (selected.has(ns)) continue
      const ne = indexByTitle[ns]
      if (!ne) continue
      neighborCandidates.push({ entry: ne, score: ngramScore(question, ne) })
    }
  }
  const seen = new Set()
  const unique = []
  for (const c of neighborCandidates) {
    if (!seen.has(c.entry.slug)) { seen.add(c.entry.slug); unique.push(c) }
  }
  unique.sort((a, b) => b.score - a.score)

  let added = 0
  for (const c of unique) {
    if (result.length >= maxTotal || added >= maxNeighbors) break
    if (c.score > 0) { result.push(c.entry); selected.add(c.entry.slug); added++ }
  }
  return result
}

function buildContext(pages) {
  let ctx = ''
  const pagesDir = path.join(DATA_DIR, 'pages')
  for (const page of pages) {
    try {
      const filePath = path.join(pagesDir, `${page.slug}.md`)
      const content = fs.readFileSync(filePath, 'utf-8')
      ctx += `## ${page.title}\n\n${content.slice(0, 1000)}\n\n---\n\n`
    } catch (e) { /* skip */ }
  }
  return ctx
}

// ---- SSE 流式输出 ----
async function* streamAI(systemPrompt, userMessage, history, apiKey, baseUrl, model) {
  const url = `${baseUrl}/v1/chat/completions`
  // 构建消息列表：system + 历史对话 + 当前问题
  const messages = [{ role: 'system', content: systemPrompt }]
  if (history && Array.isArray(history)) {
    for (const msg of history) {
      if (msg.role === 'user' || msg.role === 'assistant') {
        messages.push({ role: msg.role, content: msg.content })
      }
    }
  }
  messages.push({ role: 'user', content: userMessage })

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      temperature: 0.7,
      max_tokens: 1024,
    }),
  })

  if (!resp.ok) {
    const errText = await resp.text().catch(() => 'Unknown')
    yield `data: ${JSON.stringify({ error: `API错误 ${resp.status}: ${errText}` })}\n\n`
    return
  }

  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || !trimmed.startsWith('data: ')) continue
      const data = trimmed.slice(6)
      if (data === '[DONE]') return
      try {
        const parsed = JSON.parse(data)
        const content = parsed.choices?.[0]?.delta?.content
        if (content) yield `data: ${JSON.stringify({ text: content })}\n\n`
      } catch { /* skip */ }
    }
  }
}

// ---- Vercel Handler ----
// 认证过期时间
const AUTH_TTL = {
  code: 7 * 24 * 60 * 60 * 1000,   // 激活码 7天
  free: 2 * 60 * 60 * 1000,        // 免费试用状态 2小时过期
}

// 归一化 IP 状态（兼容旧格式）
function normalizeIpState(raw) {
  if (!raw || typeof raw !== 'object') return { locked: false, warned: false, auth: null, ts: 0 }
  // 旧格式 { free_used, auth } → 新格式 { locked, warned, auth, ts }
  if ('free_used' in raw && !('locked' in raw)) {
    return {
      locked: !!raw.free_used,
      warned: !!raw.free_used,
      auth: raw.auth || null,
      ts: raw.ts || 0,
    }
  }
  return {
    locked: !!raw.locked,
    warned: !!raw.warned,
    auth: raw.auth || null,
    ts: raw.ts || 0,
    code: raw.code || null,
  }
}

export default async function handler(req, res) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // 获取客户端 IP
  const clientIp =
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.headers['x-real-ip'] ||
    req.socket?.remoteAddress ||
    'unknown'

  let code = req.body?.code || ''
  let authMode = null // 'free' | 'code'
  let authRequired = false

  // 加载该 IP 的状态
  let ipState = null
  try { ipState = await kv.get(`ip:${clientIp}`) } catch (e) { /* kv 不可用则降级 */ }
  ipState = normalizeIpState(ipState)

  // 检查认证是否过期
  const now = Date.now()
  if (ipState.auth === 'code' && (now - ipState.ts) > AUTH_TTL.code) {
    ipState = { locked: false, warned: false, auth: null, ts: 0 }
  } else if (!ipState.auth && ipState.locked && (now - ipState.ts) > AUTH_TTL.free) {
    // 未认证但已锁定 → 超过2小时重置，允许重新免费试用
    ipState = { locked: false, warned: false, auth: null, ts: 0 }
  }

  // ---- 认证逻辑 ----
  // 已警告过且未带认证 → 直接拦截
  if (ipState.warned && !code && ipState.auth !== 'code') {
    return res.status(403).json({ error: 'auth_required', message: '请扫码继续' })
  }

  if (code) {
    // 激活码验证
    try {
      const codeData = await kv.get(`code:${code}`)
      if (!codeData || codeData.remaining <= 0) {
        return res.status(402).json({ error: '激活码无效或已用完，请重新扫码' })
      }
      authMode = 'code'
      await kv.set(`ip:${clientIp}`, { locked: false, warned: false, auth: 'code', code, ts: Date.now() })
    } catch (kvErr) {
      console.error('KV auth error:', kvErr)
      return res.status(500).json({ error: '服务异常，请稍后重试' })
    }
  } else if (ipState.auth === 'code') {
    // IP 已通过激活码认证 → 检查剩余次数
    try {
      const codeData = await kv.get(`code:${ipState.code}`)
      if (codeData && codeData.remaining > 0) {
        authMode = 'code'
        code = ipState.code
      } else {
        await kv.set(`ip:${clientIp}`, { locked: false, warned: false, auth: null, ts: 0 })
        return res.status(402).json({ error: '激活码次数已用完，请重新扫码' })
      }
    } catch (e) {
      return res.status(500).json({ error: '服务异常' })
    }
  } else {
    // 未认证 → 免费放行，但标记需要认证
    authMode = 'free'
    if (ipState.locked) authRequired = true
  }

  const question = (req.body?.question || req.body?.message || '').trim()
  if (!question) {
    return res.json({ ok: true })
  }

  const history = req.body?.history || []

  // 加载数据
  try { loadData() } catch (e) {
    return res.status(500).json({ error: `知识库加载失败: ${e.message}` })
  }

  // 检索
  const pages = retrieveContext(question, 3, 2, 4)
  const context = buildContext(pages)
  const systemPrompt = `你是精通八字命理的AI命理师，代号"qins命理师"。

你的知识来源于渊海子平、三命通会、滴天髓、穷通宝鉴、子平真诠五大经典。
回答风格：专业严谨、引经据典、深入浅出。

【篇幅要求】务必简洁，每次回答控制在 300-500 字以内，点到为止，不要长篇大论。

回答结构：
1. 先解读用户问题涉及的核心概念
2. 引用经典原文佐证
3. 给出实践分析和建议

以下是相关知识库内容，请基于此回答：

${context}

如果知识库中没有相关内容，请诚实告知，不要编造。`

  const sources = pages.map(p => p.title)
  const apiKey = process.env.ANTHROPIC_API_KEY
  const baseUrl = process.env.ANTHROPIC_BASE_URL || 'https://api.deepseek.com'
  const model = process.env.ANTHROPIC_MODEL || 'deepseek-chat'

  // SSE 流式响应
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')

  try {
    for await (const chunk of streamAI(systemPrompt, question, history, apiKey, baseUrl, model)) {
      res.write(chunk)
    }
    res.write(`data: ${JSON.stringify({ done: true, sources, auth_required: authRequired })}\n\n`)
    // 扣减激活码次数
    if (authMode === 'code') {
      try {
        const codeData = await kv.get(`code:${code}`)
        if (codeData && codeData.remaining > 0) {
          await kv.set(`code:${code}`, { ...codeData, remaining: codeData.remaining - 1 })
        }
      } catch (e) { console.error('KV decrement error:', e) }
    }
    // 首次免费请求 → 用完即锁；第二次 → 标记已警告
    if (authMode === 'free') {
      try {
        await kv.set(`ip:${clientIp}`, {
          locked: true,
          warned: authRequired,
          auth: null,
          ts: Date.now()
        })
      } catch (e) { console.error('KV lock error:', e) }
    }
    res.end()
  } catch (err) {
    console.error('Chat stream error:', err)
    // 流已经开始：已完成的内容已经写给客户端，这里不再追加 error/done，
    // 上游中断时前端会根据「无 done 事件 + 已有内容」自行判断并展示提示。
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.status(500).json({ error: 'AI服务异常，请稍后重试' })
      return
    }
    res.end()
  }
}
