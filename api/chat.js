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
      ctx += `## ${page.title}\n\n${content.slice(0, 3000)}\n\n---\n\n`
    } catch (e) { /* skip */ }
  }
  return ctx
}

// ---- SSE 流式输出 ----
async function* streamAI(systemPrompt, userMessage, apiKey, baseUrl, model) {
  const url = `${baseUrl}/v1/chat/completions`
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
      stream: true,
      temperature: 0.7,
      max_tokens: 4096,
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

  // 密码或激活码验证
  const password = req.body?.password || ''
  const code = req.body?.code || ''
  let authMode = null // 'password' | 'code'

  if (password === process.env.ACCESS_PASSWORD) {
    authMode = 'password'
  } else if (code) {
    try {
      const codeData = await kv.get(`code:${code}`)
      if (!codeData || codeData.remaining <= 0) {
        return res.status(402).json({ error: '激活码无效或已用完，请重新扫码' })
      }
      authMode = 'code'
    } catch (kvErr) {
      console.error('KV auth error:', kvErr)
      return res.status(500).json({ error: '服务异常，请稍后重试' })
    }
  } else {
    return res.status(401).json({ error: '请提供密码或激活码' })
  }

  const question = (req.body?.question || req.body?.message || '').trim()
  if (!question) {
    return res.json({ ok: true })
  }

  // 加载数据
  try { loadData() } catch (e) {
    return res.status(500).json({ error: `知识库加载失败: ${e.message}` })
  }

  // 检索
  const pages = retrieveContext(question)
  const context = buildContext(pages)
  const systemPrompt = `你是精通八字命理的AI命理师，代号"qins命理师"。

你的知识来源于渊海子平、三命通会、滴天髓、穷通宝鉴、子平真诠五大经典。
回答风格：专业严谨、引经据典、深入浅出。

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
    for await (const chunk of streamAI(systemPrompt, question, apiKey, baseUrl, model)) {
      res.write(chunk)
    }
    res.write(`data: ${JSON.stringify({ done: true, sources })}\n\n`)
    // 扣减激活码次数
    if (authMode === 'code') {
      try {
        const codeData = await kv.get(`code:${code}`)
        if (codeData && codeData.remaining > 0) {
          await kv.set(`code:${code}`, { ...codeData, remaining: codeData.remaining - 1 })
        }
      } catch (e) { console.error('KV decrement error:', e) }
    }
    res.end()
  } catch (err) {
    res.write(`data: ${JSON.stringify({ error: `AI服务异常: ${err.message}` })}\n\n`)
    res.write(`data: ${JSON.stringify({ done: true, sources })}\n\n`)
    // 即使出错也扣减次数（用户已经尝试提问）
    if (authMode === 'code') {
      try {
        const codeData = await kv.get(`code:${code}`)
        if (codeData && codeData.remaining > 0) {
          await kv.set(`code:${code}`, { ...codeData, remaining: codeData.remaining - 1 })
        }
      } catch (e) { /* ignore */ }
    }
    res.end()
  }
}
