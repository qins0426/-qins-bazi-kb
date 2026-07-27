<template>
  <div class="chat-view">
    <!-- 密码验证 -->
    <div v-if="!authenticated" class="password-overlay">
      <div class="password-card">
        <div class="pw-icon">🔐</div>
        <h2>访问密码</h2>
        <input
          v-model="password"
          type="password"
          placeholder="请输入访问密码"
          @keyup.enter="verifyPassword"
        />
        <div v-if="passwordError" class="error-msg">{{ passwordError }}</div>
        <button @click="verifyPassword" :disabled="passwordLoading">
          {{ passwordLoading ? '验证中...' : '确认进入' }}
        </button>
      </div>
    </div>

    <!-- 对话界面 -->
    <template v-else>
      <div class="chat-layout">
        <!-- 历史记录侧边栏 -->
        <aside class="history-panel" :class="{ collapsed: historyCollapsed }">
          <div class="history-header">
            <button class="new-chat-btn" @click="newChat">＋ 新对话</button>
            <button class="toggle-history" @click="historyCollapsed = !historyCollapsed" title="收起/展开">
              {{ historyCollapsed ? '▶' : '◀' }}
            </button>
          </div>
          <div class="history-list" v-if="!historyCollapsed">
            <div
              v-for="conv in conversations"
              :key="conv.id"
              :class="['history-item', { active: conv.id === currentId }]"
              @click="loadConversation(conv)"
            >
              <div class="history-title">{{ conv.title || '新对话' }}</div>
              <div class="history-time">{{ formatTime(conv.createdAt) }}</div>
              <button class="history-delete" @click.stop="deleteConversation(conv.id)" title="删除">✕</button>
            </div>
            <div v-if="conversations.length === 0" class="history-empty">
              暂无历史记录
            </div>
          </div>
        </aside>

        <!-- 对话主区域 -->
        <div class="chat-main">
          <!-- 模式切换 -->
          <div class="mode-tabs">
            <button :class="['mode-tab', { active: mode === 'chat' }]" @click="mode = 'chat'">💬 对话</button>
            <button :class="['mode-tab', { active: mode === 'calc' }]" @click="mode = 'calc'">📅 排盘</button>
          </div>

          <!-- 对话模式 -->
          <template v-if="mode === 'chat'">
            <div class="hero" v-if="messages.length === 0">
              <h1>🔮 AI 命理师</h1>
              <p>精通八字命理的AI助手，为您解读命理奥秘</p>
            </div>

            <div class="content-container chat-container">
              <div v-if="messages.length === 0" class="chat-empty">
                <div class="empty-icon">☯️</div>
                <h3>请大师为您解惑</h3>
                <div class="example-questions">
                  <span v-for="q in exampleQuestions" :key="q" class="example-q" @click="inputMessage = q">{{ q }}</span>
                </div>
              </div>

              <div v-else class="chat-messages" ref="messagesContainer">
                <div v-for="(msg, idx) in messages" :key="idx" :class="['chat-msg', msg.role]">
                  <div class="chat-avatar">{{ msg.role === 'user' ? '👤' : '🔮' }}</div>
                  <div class="chat-bubble" v-html="msg.role === 'assistant' ? renderMarkdown(msg.content) : escapeHtml(msg.content)"></div>
                </div>
              </div>

              <div class="chat-input-area">
                <input v-model="inputMessage" type="text" placeholder="请输入您的问题..." @keyup.enter="sendMessage" :disabled="loading" />
                <button @click="sendMessage" :disabled="loading || !inputMessage.trim()">{{ loading ? '···' : '发送' }}</button>
              </div>
            </div>
          </template>

          <!-- 排盘模式 -->
          <template v-if="mode === 'calc'">
            <div class="hero hero-sm">
              <h1>📅 八字排盘</h1>
              <p>公历日期 → 四柱八字 · 真太阳时校正</p>
            </div>
            <div class="content-container">
              <BaziCalculator @ask-ai="onAskAi" />
            </div>
          </template>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick, watch } from 'vue'
import MarkdownIt from 'markdown-it'
import BaziCalculator from './BaziCalculator.vue'
const md = new MarkdownIt({ breaks: true, linkify: true })

// ---- 模式 ----
const mode = ref('chat')  // 'chat' | 'calc'

// ---- 密码 ----
const authenticated = ref(false)
const password = ref('')
const passwordError = ref('')
const passwordLoading = ref(false)

// ---- 对话 ----
const messages = ref([])
const inputMessage = ref('')
const loading = ref(false)
const messagesContainer = ref(null)
const historyCollapsed = ref(false)

// ---- 历史记录 ----
const conversations = ref([])
const currentId = ref(null)
const STORAGE_KEY = 'bazi_chat_history'

const exampleQuestions = [
  '什么是正官格？',
  '如何看财运？',
  '帮我分析甲木日主',
]

// ---- 历史记录管理 ----
function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    conversations.value = raw ? JSON.parse(raw) : []
    // 按时间倒序
    conversations.value.sort((a, b) => b.createdAt - a.createdAt)
  } catch {
    conversations.value = []
  }
}

function saveHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations.value))
  } catch (e) {
    // localStorage 满了，删除最旧的
    if (conversations.value.length > 5) {
      conversations.value = conversations.value.slice(-5)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations.value))
    }
  }
}

function saveCurrentConversation() {
  if (messages.value.length === 0) return

  const title = messages.value.find(m => m.role === 'user')?.content?.slice(0, 30) || '新对话'
  const existing = conversations.value.find(c => c.id === currentId.value)

  const conv = {
    id: currentId.value,
    title,
    messages: JSON.parse(JSON.stringify(messages.value)),
    createdAt: existing ? existing.createdAt : Date.now(),
    updatedAt: Date.now(),
  }

  if (existing) {
    Object.assign(existing, conv)
  } else {
    conversations.value.unshift(conv)
  }

  saveHistory()
}

function newChat() {
  // 保存当前对话
  if (currentId.value) {
    saveCurrentConversation()
  }
  currentId.value = Date.now().toString()
  messages.value = []
  inputMessage.value = ''
}

function loadConversation(conv) {
  // 先保存当前对话
  if (currentId.value && currentId.value !== conv.id) {
    saveCurrentConversation()
  }

  currentId.value = conv.id
  messages.value = JSON.parse(JSON.stringify(conv.messages))
  nextTick(() => scrollToBottom())
}

function deleteConversation(id) {
  conversations.value = conversations.value.filter(c => c.id !== id)
  if (currentId.value === id) {
    newChat()
  }
  saveHistory()
}

function formatTime(ts) {
  const d = new Date(ts)
  const now = new Date()
  const diff = now - d
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

// ---- 排盘 → AI解读 ----
function onAskAi(prompt) {
  mode.value = 'chat'
  inputMessage.value = prompt
  nextTick(() => sendMessage())
}

// ---- 密码验证 ----
async function verifyPassword() {
  if (!password.value.trim()) {
    passwordError.value = '请输入密码'
    return
  }
  passwordLoading.value = true
  passwordError.value = ''

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '', password: password.value })
    })

    if (res.status === 401 || res.status === 403) {
      passwordError.value = '密码错误，请重试'
      return
    }
    if (!res.ok) {
      passwordError.value = '验证失败，请稍后再试'
      return
    }

    localStorage.setItem('bazi_auth_password', password.value)
    authenticated.value = true
  } catch {
    passwordError.value = '网络错误，请检查连接'
  } finally {
    passwordLoading.value = false
  }
}

// ---- 发送消息 ----
async function sendMessage() {
  const text = inputMessage.value.trim()
  if (!text || loading.value) return

  messages.value.push({ role: 'user', content: text })
  inputMessage.value = ''

  messages.value.push({ role: 'assistant', content: '' })
  loading.value = true

  await nextTick()
  scrollToBottom()

  const savedPassword = localStorage.getItem('bazi_auth_password') || ''

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, password: savedPassword })
    })

    if (!response.ok) {
      messages.value[messages.value.length - 1].content = '请求失败，请稍后重试'
      loading.value = false
      return
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const jsonStr = line.slice(6).trim()
        try {
          const data = JSON.parse(jsonStr)
          const lastIdx = messages.value.length - 1
          if (data.done) {
            // 流结束 → 保存
            saveCurrentConversation()
          } else if (data.text) {
            if (lastIdx >= 0 && messages.value[lastIdx].role === 'assistant') {
              messages.value[lastIdx].content += data.text
            }
          }
        } catch { /* skip */ }
      }
      await nextTick()
      scrollToBottom()
    }
  } catch (err) {
    console.error('ChatView SSE error:', err)
    const lastIdx = messages.value.length - 1
    if (lastIdx >= 0 && messages.value[lastIdx].role === 'assistant') {
      if (!messages.value[lastIdx].content) {
        messages.value[lastIdx].content = '网络错误，请稍后重试'
      }
    }
  } finally {
    loading.value = false
    await nextTick()
    scrollToBottom()
  }
}

// ---- 辅助 ----
function scrollToBottom() {
  nextTick(() => {
    const el = messagesContainer.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function escapeHtml(text) {
  if (!text) return ''
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function renderMarkdown(content) {
  if (!content) return ''
  try { return md.render(content) } catch { return escapeHtml(content) }
}

// ---- 初始化 ----
onMounted(() => {
  loadHistory()
  const saved = localStorage.getItem('bazi_auth_password')
  if (saved) {
    password.value = saved
    verifyPassword()
  }
})
</script>

<style scoped>
.chat-view { min-height: 100vh; }

/* 布局 */
.chat-layout {
  display: flex;
  min-height: calc(100vh - 0px);
}

/* 历史面板 */
.history-panel {
  width: 260px;
  min-width: 260px;
  background: var(--sidebar-bg);
  border-right: 1px solid var(--sidebar-border);
  display: flex;
  flex-direction: column;
  transition: all 0.2s ease;
}

.history-panel.collapsed {
  width: 40px;
  min-width: 40px;
}

.history-header {
  display: flex;
  padding: 12px;
  gap: 8px;
  border-bottom: 1px solid var(--sidebar-border);
}

.new-chat-btn {
  flex: 1;
  padding: 8px 12px;
  background: var(--accent);
  color: #fff;
  border: none;
  border-radius: var(--radius-sm);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  transition: all 0.2s;
}
.new-chat-btn:hover { background: var(--accent-hover); }

.toggle-history {
  padding: 8px 10px;
  background: transparent;
  color: var(--sidebar-text-secondary);
  border: 1px solid var(--sidebar-border);
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-size: 12px;
  flex-shrink: 0;
}
.toggle-history:hover { background: var(--sidebar-hover); color: var(--sidebar-text); }

.history-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}
.history-list::-webkit-scrollbar { width: 3px; }
.history-list::-webkit-scrollbar-thumb { background: var(--sidebar-border); border-radius: 2px; }

.history-item {
  display: flex;
  align-items: center;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s;
  position: relative;
  margin-bottom: 2px;
}

.history-item:hover { background: var(--sidebar-hover); }
.history-item.active { background: var(--sidebar-active-bg); }

.history-title {
  flex: 1;
  font-size: 13px;
  color: var(--sidebar-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 8px;
}

.history-time {
  font-size: 11px;
  color: var(--sidebar-text-secondary);
  flex-shrink: 0;
  margin-right: 4px;
}

.history-delete {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  border: none;
  background: transparent;
  color: var(--sidebar-text-secondary);
  font-size: 12px;
  cursor: pointer;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: all 0.15s;
}

.history-item:hover .history-delete { opacity: 1; }
.history-delete:hover { background: rgba(197, 96, 58, 0.2); color: var(--color-classic); }

.history-empty {
  text-align: center;
  padding: 40px 16px;
  font-size: 13px;
  color: var(--sidebar-text-secondary);
}

/* 对话主区 */
.chat-main {
  flex: 1;
  min-width: 0;
}

/* Hero 区微调 */
.chat-main .hero {
  padding: 40px 32px 32px;
}
.chat-main .hero h1 { font-size: 24px; }
.chat-main .hero p { font-size: 13px; }

.hero-sm {
  padding: 28px 32px 20px !important;
}
.hero-sm h1 { font-size: 22px !important; }

/* 模式切换标签 */
.mode-tabs {
  display: flex;
  gap: 4px;
  padding: 12px 24px;
  background: var(--bg-primary);
  border-bottom: 1px solid var(--border-light);
}

.mode-tab {
  padding: 8px 20px;
  border: none;
  background: transparent;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-secondary);
  cursor: pointer;
  border-radius: var(--radius-pill);
  transition: all 0.2s;
  font-family: inherit;
}

.mode-tab:hover {
  background: var(--accent-light);
  color: var(--accent);
}

.mode-tab.active {
  background: var(--accent);
  color: #fff;
}
</style>
