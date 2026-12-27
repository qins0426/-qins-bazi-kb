/**
 * IndexedDB wrapper — 替代 localStorage 存储聊天记录
 * 
 * 为什么用 IndexedDB：
 * - localStorage 限制 ~5-10MB，命理师回答通常很长，几轮对话就会填满
 * - IndexedDB 限制 ~50MB+，足够保存上百条历史对话
 * - 异步 API，不阻塞 UI
 */

const DB_NAME = 'bazi_chat_db'
const DB_VERSION = 1
const STORE_NAME = 'conversations'
const MESSAGES_ROUND_LIMIT = 30  // 每条对话最多保留30轮（60条消息）

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = (e) => {
      const db = e.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = (e) => resolve(e.target.result)
    req.onerror = (e) => reject(e.target.error)
  })
}

/**
 * 加载所有对话（元数据 + 消息，按 updatedAt 倒序）
 */
export async function loadConversations() {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const req = store.getAll()
    req.onsuccess = () => {
      const list = req.result || []
      list.sort((a, b) => b.createdAt - a.createdAt)
      resolve(list)
    }
    req.onerror = () => reject(req.error)
  })
}

/**
 * 保存/更新一条对话
 * conv = { id, title, messages, createdAt, updatedAt }
 * 自动裁剪 messages 到最近 N 轮
 */
export async function saveConversation(conv) {
  // 裁剪消息：只保留最近 MESSAGES_ROUND_LIMIT 轮
  if (conv.messages && conv.messages.length > MESSAGES_ROUND_LIMIT * 2) {
    conv.messages = conv.messages.slice(-MESSAGES_ROUND_LIMIT * 2)
  }

  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    store.put(conv)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/**
 * 删除一条对话
 */
export async function deleteConversation(id) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    store.delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
