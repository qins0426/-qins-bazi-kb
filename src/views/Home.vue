<template>
  <div>
    <!-- Hero 区 -->
    <div class="hero">
      <h1>探索命理智慧</h1>
      <p>基于五大经典、70+概念的八字命理知识图谱</p>
      <div class="hero-actions">
        <router-link to="/chat" class="btn btn-gold">🔮 问 AI 命理师</router-link>
        <router-link to="/graph" class="btn btn-outline">🕸️ 探索知识图谱</router-link>
      </div>
    </div>

    <div class="content-container">
      <!-- 统计卡片行 -->
      <div class="stats-row">
        <router-link to="/category/concepts" class="stat-card stat-concept" style="text-decoration:none;color:inherit">
          <div class="stat-header">
            <span class="stat-icon">💡</span>
            <span class="stat-number">{{ counts.concepts }}</span>
          </div>
          <div class="stat-label">命理概念</div>
        </router-link>
        <router-link to="/category/classics" class="stat-card stat-classic" style="text-decoration:none;color:inherit">
          <div class="stat-header">
            <span class="stat-icon">📜</span>
            <span class="stat-number">{{ counts.classics }}</span>
          </div>
          <div class="stat-label">经典典籍</div>
        </router-link>
        <router-link to="/category/schools" class="stat-card stat-school" style="text-decoration:none;color:inherit">
          <div class="stat-header">
            <span class="stat-icon">🏫</span>
            <span class="stat-number">{{ counts.schools }}</span>
          </div>
          <div class="stat-label">命理学派</div>
        </router-link>
        <router-link to="/category/people" class="stat-card stat-person" style="text-decoration:none;color:inherit">
          <div class="stat-header">
            <span class="stat-icon">👤</span>
            <span class="stat-number">{{ counts.people }}</span>
          </div>
          <div class="stat-label">命理人物</div>
        </router-link>
      </div>

      <!-- 搜索框 -->
      <div class="search-box" style="position:relative">
        <span class="search-icon">🔍</span>
        <input
          v-model="searchQuery"
          type="text"
          placeholder="搜索命理概念、典籍、人物..."
          @input="onSearchInput"
          @focus="searchFocused = true"
          @blur="onSearchBlur"
        />
        <!-- 下拉结果 -->
        <div v-if="searchFocused && searchResults.length > 0" class="search-dropdown">
          <div
            v-for="item in searchResults"
            :key="item.slug"
            class="search-result-item"
            @mousedown.prevent="goToPage(item)"
          >
            <span class="search-result-title">{{ item.title }}</span>
            <span class="search-result-meta">{{ item.category_name }}</span>
          </div>
        </div>
        <div v-else-if="searchFocused && searchQuery.length >= 1 && searchResults.length === 0" class="search-dropdown">
          <div class="search-result-empty">未找到匹配结果</div>
        </div>
      </div>

      <!-- 加载状态 -->
      <div v-if="loading" style="text-align:center;padding:40px;color:var(--text-tertiary)">加载中...</div>

      <!-- 加载失败 -->
      <div v-else-if="loadError" style="text-align:center;padding:40px;color:var(--color-classic)">加载失败，请刷新重试</div>

      <template v-else>
        <!-- TOP 15 概念区 -->
        <div v-if="topConcepts.length > 0" class="chip-section concept-bg">
          <div class="chip-header">
            <h2>💡 核心概念</h2>
            <span class="top-label">TOP {{ topConcepts.length }}</span>
          </div>
          <div class="chip-list">
            <router-link
              v-for="(c, i) in topConcepts"
              :key="c.name"
              :to="`/page/concepts/${c.name}`"
              class="chip"
            >
              <span class="chip-badge purple">{{ i + 1 }}</span>
              <span>{{ c.name }}</span>
            </router-link>
          </div>
        </div>

        <!-- 经典典籍区 -->
        <div v-if="classicsPages.length > 0" class="chip-section classic-bg">
          <div class="chip-header">
            <h2>📜 经典典籍</h2>
            <span class="top-label">{{ classicsPages.length }} 部</span>
          </div>
          <div class="chip-list">
            <router-link
              v-for="(c, i) in classicsPages"
              :key="c.slug"
              :to="`/page/classics/${c.slug}`"
              class="chip"
            >
              <span class="chip-badge brick">{{ i + 1 }}</span>
              <span>{{ c.title }}</span>
            </router-link>
          </div>
        </div>

        <!-- 人物区 -->
        <div v-if="peoplePages.length > 0" class="card" style="margin-bottom:24px">
          <div class="section-title">👤 命理人物</div>
          <div class="people-grid">
            <router-link
              v-for="(p, i) in peoplePages"
              :key="p.slug"
              :to="`/page/people/${p.slug}`"
              class="person-card"
              style="text-decoration:none;color:inherit"
            >
              <div class="person-avatar" :style="{ background: `hsl(${(i * 47) % 360}, 60%, 50%)` }">
                {{ p.title.charAt(0) }}
              </div>
              <div class="person-name">{{ p.title }}</div>
            </router-link>
          </div>
        </div>

        <!-- 图谱节点统计 -->
        <div v-if="graphStats" class="card" style="display:flex;align-items:center;gap:32px;margin-bottom:24px">
          <div style="text-align:center">
            <div style="font-size:28px;font-weight:700;color:var(--accent)">{{ graphStats.nodes }}</div>
            <div style="font-size:13px;color:var(--text-tertiary)">知识节点</div>
          </div>
          <div style="text-align:center">
            <div style="font-size:28px;font-weight:700;color:var(--gold)">{{ graphStats.edges }}</div>
            <div style="font-size:13px;color:var(--text-tertiary)">关联边</div>
          </div>
          <div style="margin-left:auto">
            <router-link to="/graph" class="btn btn-primary">🕸️ 查看知识图谱</router-link>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()

const loading = ref(true)
const loadError = ref(false)
const wikiData = ref([])
const graphData = ref(null)
const searchQuery = ref('')
const searchFocused = ref(false)

const counts = ref({ concepts: 0, classics: 0, people: 0, schools: 0 })

onMounted(async () => {
  try {
    const [wikiRes, graphRes] = await Promise.all([
      fetch('/data/wiki-index.json'),
      fetch('/data/graph.json'),
    ])

    if (!wikiRes.ok || !graphRes.ok) throw new Error('Fetch failed')

    wikiData.value = await wikiRes.json()
    graphData.value = await graphRes.json()

    countPages()
    loading.value = false
  } catch {
    loadError.value = true
    loading.value = false
  }
})

function countPages() {
  const c = { concepts: 0, classics: 0, people: 0, schools: 0 }
  for (const item of wikiData.value) {
    const cat = item.category
    if (cat && c[cat] !== undefined) c[cat]++
  }
  counts.value = c
}

// 搜索过滤
const searchResults = computed(() => {
  const q = searchQuery.value.trim()
  if (!q || q.length < 1) return []
  const lowerQ = q.toLowerCase()
  return wikiData.value
    .filter(item => {
      return item.title.toLowerCase().includes(lowerQ)
        || (item.summary && item.summary.toLowerCase().includes(lowerQ))
    })
    .slice(0, 8)
})

function onSearchInput() {
  searchFocused.value = true
}

function onSearchBlur() {
  // 延迟关闭让 mousedown 能触发
  setTimeout(() => { searchFocused.value = false }, 200)
}

function goToPage(item) {
  searchFocused.value = false
  searchQuery.value = ''
  router.push(`/page/${item.category}/${item.slug}`)
}

// TOP 15 概念（从 graph edges 统计引用次数）
const topConcepts = computed(() => {
  if (!graphData.value) return []
  const edges = graphData.value.edges || []
  const conceptRefs = {}

  for (const edge of edges) {
    const target = edge.target || ''
    if (target.startsWith('concepts/')) {
      const name = target.replace('concepts/', '')
      conceptRefs[name] = (conceptRefs[name] || 0) + 1
    }
  }

  const sorted = Object.entries(conceptRefs)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([name, count]) => ({ name, count }))

  return sorted
})

// 分类过滤
const classicsPages = computed(() =>
  wikiData.value.filter(item => item.category === 'classics')
)

const peoplePages = computed(() =>
  wikiData.value.filter(item => item.category === 'people')
)

// 图谱统计
const graphStats = computed(() => {
  if (!graphData.value) return null
  return {
    nodes: (graphData.value.nodes || []).length,
    edges: (graphData.value.edges || []).length,
  }
})
</script>

<style scoped>
/* 搜索下拉 */
.search-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  margin-top: 4px;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  z-index: 50;
  overflow: hidden;
}

.search-result-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 20px;
  cursor: pointer;
  transition: background 0.15s;
}

.search-result-item:hover {
  background: var(--accent-light);
}

.search-result-title {
  font-size: 14px;
  font-weight: 500;
}

.search-result-meta {
  font-size: 12px;
  color: var(--text-tertiary);
}

.search-result-empty {
  padding: 16px 20px;
  text-align: center;
  color: var(--text-tertiary);
  font-size: 14px;
}
</style>
