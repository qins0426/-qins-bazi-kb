/**
 * AI命理师 — Express SSE 后端服务
 * 基于八字命理知识库 (渊海子平、三命通会、滴天髓、穷通宝鉴、子平真诠)
 *
 * 启动: node --env-file=.env server.js
 * 端口: 默认 3001
 */

import express from 'express'
import cors from 'cors'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

// --- 路径常量 ---
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, 'dist', 'data')
const WIKI_INDEX_PATH = path.join(DATA_DIR, 'wiki-index.json')
const GRAPH_PATH = path.join(DATA_DIR, 'graph.json')
const PAGES_DIR = path.join(DATA_DIR, 'pages')

// ============================================================
// 阶段0: 启动时预加载数据 & 构建内存索引
// ============================================================
console.log('[启动] 预加载知识库数据...')

const wikiIndex = JSON.parse(fs.readFileSync(WIKI_INDEX_PATH, 'utf-8'))
const graph = JSON.parse(fs.readFileSync(GRAPH_PATH, 'utf-8'))

// --- 构建索引 ---

// title → wiki-index 条目 (方便 O(1) 查找)
const indexByTitle = Object.create(null)
for (const entry of wikiIndex) {
  indexByTitle[entry.title] = entry
}

// 构建图谱邻居关系: nodeId → [neighborNodeIds]
const nodeNeighbors = Object.create(null)
for (const edge of graph.edges) {
  if (!nodeNeighbors[edge.source]) nodeNeighbors[edge.source] = []
  if (!nodeNeighbors[edge.target]) nodeNeighbors[edge.target] = []
  nodeNeighbors[edge.source].push(edge.target)
  nodeNeighbors[edge.target].push(edge.source)
}

// slug → graph nodeId 的映射 (wiki-index slug → graph id)
// graph node id 格式: "category/title"，如 "classics/三命通会"
const slugToNodeId = Object.create(null)
for (const node of graph.nodes) {
  // 从 node.id 提取 title 部分；graph 节点也可能直接用 title
  const parts = node.id.split('/')
  const title = parts.length > 1 ? parts.slice(1).join('/') : node.id
  slugToNodeId[title] = node.id
}

// slug → [neighbor slugs]  用于图谱关联扩展
const slugNeighbors = Object.create(null)
for (const entry of wikiIndex) {
  const nodeId = slugToNodeId[entry.slug]
  if (nodeId && nodeNeighbors[nodeId]) {
    const neighborSlugs = []
    for (const neighborId of nodeNeighbors[nodeId]) {
      // neighborId 格式 "category/title"
      const nparts = neighborId.split('/')
      const neighborTitle = nparts.length > 1 ? nparts.slice(1).join('/') : neighborId
      // 只保留在 wiki-index 中存在的邻居
      if (indexByTitle[neighborTitle]) {
        neighborSlugs.push(neighborTitle)
      }
    }
    slugNeighbors[entry.slug] = neighborSlugs
  } else {
    slugNeighbors[entry.slug] = []
  }
}

console.log(`[启动] 已加载 ${wikiIndex.length} 个知识页面, ${graph.nodes.length} 个图谱节点, ${graph.edges.length} 条边`)

// ============================================================
// 工具函数: 中文 ngram 匹配评分
// ============================================================
function ngramScore(question, entry) {
  let score = 0

  // 标题完全匹配 +50
  if (question.includes(entry.title)) score += 50

  // 问题包含在标题中 +40
  if (entry.title.includes(question)) score += 40

  // 2-4字滑动窗口 ngrams
  const ngrams = []
  for (let len = 2; len <= 4; len++) {
    for (let i = 0; i <= question.length - len; i++) {
      ngrams.push(question.slice(i, i + len))
    }
  }

  for (const ng of ngrams) {
    if (entry.title.includes(ng)) score += 8
    if (entry.summary && entry.summary.includes(ng)) score += 3
  }

  // links 关联词命中 +6
  for (const link of entry.links || []) {
    if (question.includes(link)) score += 6
  }

  return score
}

// ============================================================
// 核心检索: 两阶段检索算法
// ============================================================
function retrieveContext(question, topK = 4, maxNeighbors = 2, maxTotal = 6) {
  // 阶段1: 对所有页面进行 ngram 评分
  const scored = wikiIndex.map(entry => ({
    entry,
    score: ngramScore(question, entry),
  }))

  // 按分数降序排序
  scored.sort((a, b) => b.score - a.score)

  // 取 TOP 直接命中
  const selected = new Set()
  const result = []

  for (const item of scored) {
    if (result.length >= topK) break
    if (item.score > 0) {
      result.push(item.entry)
      selected.add(item.entry.slug)
    }
  }

  // 如果高相关度的不足 topK，也纳入分数为0但标题部分匹配的
  if (result.length < topK) {
    for (const item of scored) {
      if (result.length >= topK) break
      if (!selected.has(item.entry.slug)) {
        result.push(item.entry)
        selected.add(item.entry.slug)
      }
    }
  }

  // 阶段2: 图谱关联扩展 — 遍历直接命中页面的邻居
  const neighborCandidates = []
  for (const page of result) {
    const neighbors = slugNeighbors[page.slug] || []
    for (const neighborSlug of neighbors) {
      if (selected.has(neighborSlug)) continue
      const neighborEntry = indexByTitle[neighborSlug]
      if (!neighborEntry) continue
      // 计算邻居与问题的相关性
      const neighborScore = ngramScore(question, neighborEntry)
      neighborCandidates.push({ entry: neighborEntry, score: neighborScore })
    }
  }

  // 去重并排序邻居候选
  const seenNeighbors = new Set()
  const uniqueNeighbors = []
  for (const cand of neighborCandidates) {
    if (!seenNeighbors.has(cand.entry.slug)) {
      seenNeighbors.add(cand.entry.slug)
      uniqueNeighbors.push(cand)
    }
  }
  uniqueNeighbors.sort((a, b) => b.score - a.score)

  // 补充相关性 > 0 的邻居，最多 maxNeighbors 个
  let added = 0
  for (const cand of uniqueNeighbors) {
    if (result.length >= maxTotal) break
    if (added >= maxNeighbors) break
    if (cand.score > 0) {
      result.push(cand.entry)
      selected.add(cand.entry.slug)
      added++
    }
  }

  return result
}

// ============================================================
// 构建上下文文本
// ============================================================
function buildContext(selectedPages) {
  let context = ''
  for (const page of selectedPages) {
    try {
      const filePath = path.join(PAGES_DIR, `${page.slug}.md`)
      const content = fs.readFileSync(filePath, 'utf-8')
      // 截取前 3000 字符，避免 token 超限
      context += `## ${page.title}\n\n${content.slice(0, 3000)}\n\n---\n\n`
    } catch (err) {
      console.warn(`[警告] 无法读取页面: ${page.slug}.md — ${err.message}`)
    }
  }
  return context
}

// ============================================================
// System Prompt 模板
// ============================================================
function buildSystemPrompt(context) {
  return `你是精通八字命理的AI命理师，代号"qins命理师"。

你的知识来源于渊海子平、三命通会、滴天髓、穷通宝鉴、子平真诠五大经典。
回答风格：专业严谨、引经据典、深入浅出。

回答结构：
1. 先解读用户问题涉及的核心概念
2. 引用经典原文佐证
3. 给出实践分析和建议

以下是相关知识库内容，请基于此回答：

${context}

如果知识库中没有相关内容，请诚实告知，不要编造。`
}

// ============================================================
// DeepSeek API 调用 (OpenAI 兼容格式，使用 fetch + SSE)
// ============================================================
async function* streamDeepSeek(systemPrompt, userMessage, history, apiKey, baseUrl, model) {
  const url = `${baseUrl}/v1/chat/completions`

  // 构建消息列表
  const messages = [{ role: 'system', content: systemPrompt }]
  if (history && Array.isArray(history)) {
    for (const msg of history) {
      if (msg.role === 'user' || msg.role === 'assistant') {
        messages.push({ role: msg.role, content: msg.content })
      }
    }
  }
  messages.push({ role: 'user', content: userMessage })

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      temperature: 0.7,
      max_tokens: 4096,
    }),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => 'Unknown error')
    throw new Error(`API 返回错误 ${response.status}: ${errText}`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    // 保留最后一个可能不完整的行
    buffer = lines.pop() || ''

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || !trimmed.startsWith('data: ')) continue
      const data = trimmed.slice(6)
      if (data === '[DONE]') return

      try {
        const parsed = JSON.parse(data)
        const content = parsed.choices?.[0]?.delta?.content
        if (content) yield content
      } catch {
        // 忽略解析失败的行
      }
    }
  }
}

// ============================================================
// Express 应用
// ============================================================
const app = express()

// 中间件
app.use(cors())
app.use(express.json())

// 静态文件服务
app.use(express.static(path.join(__dirname, 'dist')))

// SPA fallback: 所有非 /api 请求返回 index.html（Vue Router 前端路由）
app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'))
})

// ============================================================
// POST /api/chat — AI命理师 SSE 流式对话
// ============================================================
app.post('/api/chat', async (req, res) => {
  const question = (req.body?.question || req.body?.message || '').trim()
  const history = req.body?.history || []

  if (!question) {
    return res.json({ ok: true })
  }

  // --- 设置 SSE 响应头 ---
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no') // 禁用 nginx 缓冲

  // --- 两阶段检索 ---
  const selectedPages = retrieveContext(question)
  const context = buildContext(selectedPages)
  const systemPrompt = buildSystemPrompt(context)

  // 收集来源标题
  const sources = selectedPages.map(p => p.title)

  console.log(`[对话] 问题: "${question.slice(0, 60)}..." → 检索到 ${selectedPages.length} 个页面: [${sources.join(', ')}]`)

  // --- 调用 AI API ---
  const apiKey = process.env.ANTHROPIC_API_KEY
  const baseUrl = process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'
  const model = process.env.ANTHROPIC_MODEL || 'deepseek-chat'

  try {
    // 检测是否为 DeepSeek 兼容 API
    if (baseUrl.includes('deepseek')) {
      // DeepSeek 模式: OpenAI 兼容格式
      for await (const chunk of streamDeepSeek(systemPrompt, question, history, apiKey, baseUrl, model)) {
        res.write(`data: ${JSON.stringify({ text: chunk })}\n\n`)
      }
    } else {
      // Anthropic SDK 模式
      const Anthropic = (await import('@anthropic-ai/sdk')).default
      const client = new Anthropic({ apiKey, baseURL: baseUrl })

      const stream = client.messages.stream({
        model,
        system: systemPrompt,
        messages: [{ role: 'user', content: question }],
        max_tokens: 4096,
      })

      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta?.text) {
          res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`)
        }
      }
    }

    // 发送完成信号和来源
    res.write(`data: ${JSON.stringify({ done: true, sources })}\n\n`)
    res.end()
  } catch (err) {
    console.error('[错误] AI API 调用失败:', err.message)
    res.write(`data: ${JSON.stringify({ error: `AI服务暂时不可用: ${err.message}` })}\n\n`)
    res.write(`data: ${JSON.stringify({ done: true, sources })}\n\n`)
    res.end()
  }
})

// ============================================================
// 启动服务
// ============================================================
const PORT = process.env.PORT || 3001
app.listen(PORT, () => {
  console.log(`🔮 AI命理师服务已启动 http://localhost:${PORT}`)
  console.log(`   API端点: POST http://localhost:${PORT}/api/chat`)
  console.log(`   知识库: ${wikiIndex.length} 页 | 图谱: ${graph.nodes.length} 节点`)
})
