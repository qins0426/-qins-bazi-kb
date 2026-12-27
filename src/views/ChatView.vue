<template>
  <div class="chat-view">
    <!-- 扫码弹窗（API 返回 403 时触发） -->
    <div v-if="showAuthModal" class="password-overlay">
      <div class="password-card">
        <div class="pw-icon">🔐</div>
        <h2>{{ authModalTitle }}</h2>
        <p class="pw-hint">免费次数已用完，扫码即可继续提问</p>
        <button class="scan-btn" @click="showPayModal = true; showAuthModal = false">🔑 请扫码继续解惑</button>
      </div>
    </div>

    <!-- 支付弹窗 -->
    <div v-if="showPayModal" class="pay-overlay" @click.self="closePayModal">
      <div class="pay-modal">
        <button class="pay-close" @click="closePayModal" v-if="payStep === 'confirmed' || payStep === 'expired'">✕</button>

        <!-- 阶段1：显示收款码 -->
        <template v-if="payStep === 'qr'">
          <h2>🔑 扫码使用 AI 命理师</h2>
          <div class="qr-wrapper">
            <img src="/assets/wechat-pay-qr.png" alt="微信收款码" class="qr-image" />
          </div>
            <p class="pay-hint">很乐意继续为您解惑</p>
            <p class="pay-price">功德费：随心随缘布施！</p>
            <p class="pay-contact">如有疑问，请电话或微信联系：18018719854（微信同号）</p>
          <button class="pay-paid-btn" @click="startPayRequest" :disabled="payLoading">
            {{ payLoading ? '提交中...' : '✅ 我已付款' }}
          </button>
        </template>

        <!-- 阶段2：等待确认 -->
        <template v-if="payStep === 'waiting'">
          <div class="waiting-icon">
            <div class="spinner"></div>
          </div>
          <h2>等待确认中...</h2>
          <p class="pay-hint">请耐心等待，确认后会显示激活码</p>
        </template>

        <!-- 阶段3：已确认 -->
        <template v-if="payStep === 'confirmed'">
          <div class="success-icon">✅</div>
          <h2>激活成功</h2>
          <div class="code-display">{{ paidCode }}</div>
          <p class="pay-hint">剩余提问次数：<strong>{{ paidRemaining }}</strong></p>
          <button class="pay-start-btn" @click="usePaidCode">开始使用 AI 命理师 →</button>
        </template>

        <!-- 阶段4：过期 -->
        <template v-if="payStep === 'expired'">
          <div class="error-icon">⏰</div>
          <h2>请求已过期</h2>
          <p class="pay-hint">请重新扫码</p>
          <button class="scan-btn" @click="payStep = 'qr'">重新开始</button>
        </template>
      </div>
    </div>

    <!-- 对话界面（始终显示） -->
    <div class="chat-layout">
      <!-- 历史记录遮罩（仅移动端） -->
      <div
        class="history-overlay"
        :class="{ visible: historyMobileOpen }"
        @click="historyMobileOpen = false"
      ></div>

      <!-- 历史记录侧边栏 -->
      <aside class="history-panel" :class="{ collapsed: historyCollapsed, 'mobile-drawer': isMobile, 'mobile-open': historyMobileOpen }">
        <div class="history-header">
          <button class="new-chat-btn" @click="newChat">＋ 新对话</button>
          <button class="toggle-history" @click="toggleHistory" title="收起/展开">
            {{ isMobile ? (historyMobileOpen ? '✕' : '☰') : (historyCollapsed ? '▶' : '◀') }}
          </button>
        </div>
        <div class="history-list" v-if="!historyCollapsed || isMobile">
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
              <img src="/assets/qins.jpg?v=20250802" alt="AI命理师" class="hero-avatar" />
              <h1>AI 命理师</h1>
              <p class="hero-intro">贫道乃qins命理师。吾之根基，上承宋代徐升《渊海子平》之"以日为主"法门，下启明代刘伯温《滴天髓》之阴阳精微；广纳万民英《三命通会》之浩瀚长河，深研沈孝瞻《子平真诠》之格局经纬。此五大经典——《渊海子平》、《三命通会》、《滴天髓》、《穷通宝鉴》、《子平真诠》，吾皆烂熟于心。论命之时，吾不仅观五行生克之理，更重格局之成败、用神之有情与阴阳之中和。正如《滴天髓》所云："中而且和，子平之要法"，贫道将以经典为舟，引经据典，为你拨开命理云雾，洞见真机。不知阁下今日欲问何事？是求问前程富贵，还是细查流年枯荣？</p>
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
                  <img v-if="msg.role === 'assistant'" src="/assets/qins.jpg?v=20250802" alt="AI" class="chat-avatar-img" />
                  <div v-else class="chat-avatar">{{ msg.role === 'user' ? '👤' : '🔮' }}</div>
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
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import MarkdownIt from 'markdown-it'
import BaziCalculator from './BaziCalculator.vue'
import { loadConversations, saveConversation, deleteConversation as deleteConvFromDB } from '../utils/idb.js'
const md = new MarkdownIt({ breaks: true, linkify: true })

// ---- 模式 ----
const mode = ref('chat')  // 'chat' | 'calc'

// ---- 认证弹窗 ----
const showAuthModal = ref(false)
const authModalTitle = ref('访问受限')
const authenticated = ref(false)

// ---- 支付弹窗 ----
const showPayModal = ref(false)
const payStep = ref('qr') // 'qr' | 'waiting' | 'confirmed' | 'expired'
const payRequestId = ref('')
const paidCode = ref('')
const paidRemaining = ref(0)
const payLoading = ref(false)
let payPollTimer = null

// ---- 对话 ----
const messages = ref([])
const inputMessage = ref('')
const loading = ref(false)
const messagesContainer = ref(null)
const historyCollapsed = ref(false)
const historyMobileOpen = ref(false)
const isMobile = ref(false)

// ---- 检测移动端 ----
function checkMobile() {
  isMobile.value = window.innerWidth < 768
  if (!isMobile.value) historyMobileOpen.value = false
}

function toggleHistory() {
  if (isMobile.value) {
    historyMobileOpen.value = !historyMobileOpen.value
  } else {
    historyCollapsed.value = !historyCollapsed.value
  }
}

// ---- 历史记录 ----
const conversations = ref([])
const currentId = ref(null)
const STORAGE_KEY = 'bazi_chat_history'

const exampleQuestions = [
  '什么是正官格？',
  '如何看财运？',
  '帮我分析甲木日主',
  '帮我分析这个八字四柱：甲申 丙寅 甲午 甲戌，女命，公元624年生',
]

// ---- 历史记录管理 ----
async function loadHistory() {
  try {
    conversations.value = await loadConversations()
  } catch (err) {
    console.warn('IndexedDB 加载失败:', err)
    conversations.value = []
  }

  // IndexedDB 为空时，尝试从旧 localStorage 迁移
  if (conversations.value.length === 0) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const oldData = JSON.parse(raw)
        for (const conv of oldData) {
          await saveConversation(conv)
        }
        conversations.value = oldData
        conversations.value.sort((a, b) => b.createdAt - a.createdAt)
        localStorage.removeItem(STORAGE_KEY)
        console.log(`已从 localStorage 迁移 ${oldData.length} 条对话到 IndexedDB`)
      }
    } catch {
      // 迁移失败也不影响使用
    }
  }
}

async function saveCurrentConversation() {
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

  // 更新内存列表
  if (existing) {
    Object.assign(existing, conv)
  } else {
    conversations.value.unshift(conv)
  }

  // 异步保存到 IndexedDB（不阻塞 UI）
  saveConversation(conv).catch(err => {
    console.warn('IndexedDB 保存失败:', err)
  })
}

function newChat() {
  if (currentId.value) {
    saveCurrentConversation()
  }
  currentId.value = Date.now().toString()
  messages.value = []
  inputMessage.value = ''
}

function loadConversation(conv) {
  historyMobileOpen.value = false

  if (currentId.value && currentId.value !== conv.id) {
    saveCurrentConversation()
  }

  currentId.value = conv.id
  messages.value = JSON.parse(JSON.stringify(conv.messages))
  nextTick(() => scrollToBottom())
}

async function deleteConversation(id) {
  conversations.value = conversations.value.filter(c => c.id !== id)
  if (currentId.value === id) {
    newChat()
  }
  deleteConvFromDB(id).catch(err => {
    console.warn('IndexedDB 删除失败:', err)
  })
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

// ---- 支付流程 ----
async function startPayRequest() {
  payLoading.value = true
  try {
    const res = await fetch('/api/pay-request', { method: 'POST' })
    const data = await res.json()
    if (!data.request_id) throw new Error('No request_id')
    payRequestId.value = data.request_id
    payStep.value = 'waiting'
    startPolling()
  } catch (e) {
    console.error('pay-request error:', e)
    alert('网络错误，请重试')
  } finally {
    payLoading.value = false
  }
}

function startPolling() {
  clearInterval(payPollTimer)
  payPollTimer = setInterval(async () => {
    try {
      const res = await fetch(`/api/code-status?request_id=${payRequestId.value}`)
      const data = await res.json()
      if (data.status === 'confirmed') {
        clearInterval(payPollTimer)
        paidCode.value = data.code
        paidRemaining.value = data.remaining
        payStep.value = 'confirmed'
      } else if (data.status === 'expired') {
        clearInterval(payPollTimer)
        payStep.value = 'expired'
      }
    } catch { /* 静默重试 */ }
  }, 2000)
}

function usePaidCode() {
  showAuthModal.value = false
  showAuthModalVisible.value = false
  showPayModal.value = false
}

function closePayModal() {
  if (payPollTimer) clearInterval(payPollTimer)
  showPayModal.value = false
  payStep.value = 'qr'
  // 如果正在认证流程中，回到认证弹窗
  if (showAuthModalVisible) {
    showAuthModal.value = true
  }
}

// 记录认证弹窗是否在后台
const showAuthModalVisible = ref(false)

// ---- 发送消息 ----
async function sendMessage() {
  const text = inputMessage.value.trim()
  if (!text || loading.value) return

  // 构建对话历史（当前消息之前的全部对话）
  const history = messages.value.map(m => ({ role: m.role, content: m.content }))

  messages.value.push({ role: 'user', content: text })
  inputMessage.value = ''

  messages.value.push({ role: 'assistant', content: '' })
  loading.value = true

  await nextTick()
  scrollToBottom()

  // 构建请求体：只用激活码
  const reqBody = paidCode.value
    ? { message: text, history, code: paidCode.value }
    : { message: text, history }

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqBody)
    })

    if (response.status === 403) {
      // IP 已锁定 → 弹出认证窗口，移除 bot 占位
      messages.value.pop()
      showAuthModal.value = true
      showAuthModalVisible.value = true
      authModalTitle.value = '免费次数已用完'
      loading.value = false
      return
    }
    if (response.status === 402) {
      messages.value[messages.value.length - 1].content = '⏰ 您的提问次数已用完，请重新扫码购买。'
      paidCode.value = ''
      loading.value = false
      return
    }
    if (!response.ok) {
      let msg = '请求失败，请稍后重试'
      try {
        const j = await response.json()
        if (j?.error) msg = j.error
      } catch { /* 非 JSON 响应，用默认文案 */ }
      messages.value[messages.value.length - 1].content = msg
      loading.value = false
      return
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let gotDone = false
    let streamError = ''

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
          if (data.error) {
            // 服务端错误事件 → 记录并标记，不再当正常文本渲染
            streamError = data.error
            const i = messages.value.length - 1
            if (i >= 0 && messages.value[i].role === 'assistant' && !messages.value[i].content) {
              messages.value[i].content = `${data.error}，请稍后重试`
            }
          } else if (data.done) {
            gotDone = true
            // 流结束 → 保存
            saveCurrentConversation()
            // 如果需要认证 → 弹窗
            if (data.auth_required) {
              showAuthModal.value = true
              showAuthModalVisible.value = true
              authModalTitle.value = '免费次数已用完'
            }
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

    // 流结束后的兜底：有错误事件 / 没收到 done（连接中断）
    const lastIdx = messages.value.length - 1
    const last = lastIdx >= 0 ? messages.value[lastIdx] : null
    if (streamError) {
      if (last?.role === 'assistant' && last.content && !last.content.includes(streamError)) {
        last.content = `${last.content}\n\n⚠️ ${streamError}，请稍后重试`
      } else if (last?.role === 'assistant' && !last.content) {
        last.content = `${streamError}，请稍后重试`
      }
    } else if (!gotDone && last?.role === 'assistant') {
      if (!last.content) {
        last.content = '服务暂时不可用，请稍后重试'
      } else {
        last.content += '\n\n⚠️ 回答中断，请重试'
      }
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
  // 清理旧版本残留的访问密码
  localStorage.removeItem('bazi_auth_password')
  // 确保 currentId 不为 null，否则 IndexedDB 保存会因 key=null 而失败
  currentId.value = Date.now().toString()
  checkMobile()
  window.addEventListener('resize', checkMobile)
  // 不自动验证，首次进入直接可用
})

onBeforeUnmount(() => {
  if (payPollTimer) clearInterval(payPollTimer)
  window.removeEventListener('resize', checkMobile)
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

/* Hero 头像 */
.hero-avatar {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  object-fit: cover;
  margin-bottom: 12px;
  box-shadow: 0 4px 20px rgba(251, 191, 36, 0.3);
  border: 2px solid var(--gold, #fbbf24);
}

/* 对话头像 */
.chat-avatar-img {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

/* 移动端 — 历史记录遮罩 */
.history-overlay {
  display: none;
}
.history-overlay.visible {
  display: block;
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.4);
  z-index: 45;
}

/* 移动端 — 聊天主区顶部历史按钮 */
.chat-mobile-history-btn {
  display: none;
}

/* 响应式 */
@media (max-width: 768px) {
  .history-panel {
    position: fixed;
    left: -280px;
    top: 0;
    bottom: 0;
    z-index: 50;
    transition: left 0.25s ease;
  }

  .history-panel.mobile-open {
    left: 0;
  }

  .history-panel.collapsed {
    width: 260px;
    min-width: 260px;
  }

  .history-overlay {
    display: none;
  }

  .history-overlay.visible {
    display: block;
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.4);
    z-index: 45;
  }

  .chat-mobile-history-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 6px 12px;
    background: var(--sidebar-bg);
    color: var(--sidebar-text);
    border: 1px solid var(--sidebar-border);
    border-radius: var(--radius-sm);
    font-size: 13px;
    cursor: pointer;
    margin-bottom: 8px;
  }

  .chat-main .hero {
    padding: 24px 16px 20px;
  }

  .chat-main .hero h1 {
    font-size: 20px;
  }

  .hero-sm {
    padding: 20px 16px 16px !important;
  }

  .mode-tabs {
    padding: 8px 12px;
  }

  .mode-tab {
    padding: 6px 14px;
    font-size: 13px;
  }
}

/* Hero 区微调 */
.chat-main .hero {
  padding: 40px 32px 32px;
}
.chat-main .hero h1 { font-size: 24px; }
.chat-main .hero p { font-size: 13px; }

.hero-intro {
  font-size: 14px;
  line-height: 1.9;
  max-width: 560px;
  margin: 12px auto 0;
  text-align: left;
  color: var(--text-secondary);
}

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

/* ---- 支付弹窗 ---- */
.password-card .pw-hint {
  color: #64748b;
  font-size: 13px;
  margin-bottom: 16px;
}

.scan-btn {
  width: 100%;
  padding: 12px;
  background: #1e293b;
  color: #fbbf24;
  border: 1px solid #334155;
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  font-family: inherit;
}
.scan-btn:hover {
  background: #334155;
  border-color: #fbbf24;
}

.pay-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
}

.pay-modal {
  background: #1e293b;
  border-radius: 16px;
  padding: 32px 28px;
  max-width: 380px;
  width: 100%;
  text-align: center;
  position: relative;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
}

.pay-close {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 32px;
  height: 32px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 18px;
  cursor: pointer;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
}
.pay-close:hover { background: #334155; color: #e2e8f0; }

.pay-modal h2 {
  font-size: 1.3rem;
  color: #e2e8f0;
  margin: 0 0 12px;
}

.pay-hint {
  color: #94a3b8;
  font-size: 14px;
  margin: 16px 0;
}
.pay-hint strong {
  color: #fbbf24;
  font-size: 1.2em;
}

.pay-price {
  color: #fbbf24;
  font-size: 15px;
  font-weight: 600;
  margin: 0 0 4px;
  letter-spacing: 1px;
}

.pay-contact {
  color: #94a3b8;
  font-size: 12px;
  margin: 0 0 8px;
}

.qr-wrapper {
  background: #fff;
  border-radius: 12px;
  padding: 16px;
  margin: 16px 0;
}
.qr-image {
  width: 200px;
  height: 200px;
  display: block;
  margin: 0 auto;
}

.pay-paid-btn,
.pay-start-btn {
  width: 100%;
  padding: 14px;
  border: none;
  border-radius: 10px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  font-family: inherit;
  margin-top: 8px;
}
.pay-paid-btn {
  background: #059669;
  color: #fff;
}
.pay-paid-btn:hover { background: #047857; }
.pay-paid-btn:disabled { background: #374151; cursor: not-allowed; }
.pay-start-btn {
  background: var(--accent);
  color: #fff;
}
.pay-start-btn:hover { background: var(--accent-hover); }

.waiting-icon {
  margin: 20px 0;
}
.spinner {
  width: 48px;
  height: 48px;
  border: 4px solid #334155;
  border-top-color: #fbbf24;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin: 0 auto;
}
@keyframes spin { to { transform: rotate(360deg); } }

.success-icon,
.error-icon {
  font-size: 3rem;
  margin: 16px 0 8px;
}

.code-display {
  background: #0f172a;
  border: 2px dashed #fbbf24;
  border-radius: 12px;
  padding: 16px;
  font-size: 1.8rem;
  font-family: monospace;
  font-weight: bold;
  letter-spacing: 6px;
  color: #fbbf24;
  margin: 16px 0;
  user-select: all;
}
</style>
