<template>
  <div class="app-layout">
    <!-- 移动端遮罩层 -->
    <div
      class="sidebar-overlay"
      :class="{ visible: sidebarOpen }"
      @click="sidebarOpen = false"
    ></div>

    <!-- 侧边栏 -->
    <aside class="sidebar" :class="{ 'mobile-open': sidebarOpen }">
      <div class="sidebar-logo">☯️ qins-命理知识库</div>
      <div class="sidebar-divider"></div>

      <nav class="sidebar-nav">
        <router-link to="/" class="nav-item" active-class="active" exact @click="closeSidebar">
          <span class="icon">🏠</span> 知识库首页
        </router-link>

        <div class="nav-label">索引</div>

        <router-link to="/category/concepts" class="nav-item" active-class="active" @click="closeSidebar">
          <span class="icon">💡</span> 命理概念
          <span class="badge">{{ counts.concepts }}</span>
        </router-link>

        <router-link to="/category/classics" class="nav-item" active-class="active" @click="closeSidebar">
          <span class="icon">📜</span> 经典典籍
          <span class="badge">{{ counts.classics }}</span>
        </router-link>

        <router-link to="/category/people" class="nav-item" active-class="active" @click="closeSidebar">
          <span class="icon">👤</span> 命理人物
          <span class="badge">{{ counts.people }}</span>
        </router-link>

        <router-link to="/category/schools" class="nav-item" active-class="active" @click="closeSidebar">
          <span class="icon">🏫</span> 命理学派
          <span class="badge">{{ counts.schools }}</span>
        </router-link>

        <div class="nav-label">工具</div>

        <router-link to="/graph" class="nav-item" active-class="active" @click="closeSidebar">
          <span class="icon">🕸️</span> 知识图谱
        </router-link>
      </nav>

      <div class="sidebar-footer">
        <router-link to="/chat" class="ai-btn" @click="closeSidebar">
          🔮 AI命理师
          <span class="new-badge">NEW</span>
        </router-link>
      </div>
    </aside>

    <!-- 主内容区 -->
    <main class="main-content">
      <!-- 移动端顶部栏 -->
      <div class="mobile-topbar">
        <button class="hamburger" @click="sidebarOpen = !sidebarOpen" aria-label="菜单">
          <span></span>
          <span></span>
          <span></span>
        </button>
        <span class="mobile-title">qins-命理知识库</span>
        <span class="mobile-spacer"></span>
      </div>
      <router-view />
    </main>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'

const sidebarOpen = ref(false)
const counts = ref({ concepts: 0, classics: 0, people: 0, schools: 0 })

function closeSidebar() {
  sidebarOpen.value = false
}

onMounted(async () => {
  try {
    const res = await fetch('/api/wiki-index.json')
    if (!res.ok) {
      const r2 = await fetch('/data/wiki-index.json')
      if (r2.ok) {
        const data = await r2.json()
        countPages(data)
      }
      return
    }
    const data = await res.json()
    countPages(data)
  } catch {
    try {
      const r2 = await fetch('/data/wiki-index.json')
      if (r2.ok) {
        const data = await r2.json()
        countPages(data)
      }
    } catch {}
  }
})

function countPages(data) {
  for (const item of data) {
    const cat = item.category
    if (cat && counts.value[cat] !== undefined) {
      counts.value[cat]++
    }
  }
}
</script>
