<template>
  <div>
    <!-- 面包屑 -->
    <div class="breadcrumb" style="padding: 16px 40px 0; background: var(--bg-page)">
      <router-link to="/">首页</router-link>
      <span style="color:var(--text-tertiary)"> / </span>
      <span style="color:var(--text-tertiary)">{{ categoryLabel }}</span>
    </div>

    <!-- 页面头部 -->
    <div class="page-hero">
      <span :class="['badge-tag', badgeClass]">{{ categoryLabel }}</span>
      <h1>{{ emoji }} {{ categoryLabel }}</h1>
      <div class="page-date">{{ filteredPages.length }} 个页面</div>
    </div>

    <!-- 加载状态 -->
    <div v-if="loading" class="content-container" style="text-align:center;padding:40px;color:var(--text-tertiary)">加载中...</div>

    <!-- 加载失败 -->
    <div v-else-if="loadError" class="content-container" style="text-align:center;padding:40px;color:var(--color-classic)">加载失败</div>

    <!-- 暂无内容 -->
    <div v-else-if="filteredPages.length === 0 && !searchQuery" class="content-container" style="text-align:center;padding:40px;color:var(--text-tertiary)">暂无内容</div>

    <div v-else class="content-container">
      <!-- 搜索框 -->
      <div class="search-box">
        <span class="search-icon">🔍</span>
        <input
          v-model="searchQuery"
          type="text"
          :placeholder="`在 ${categoryLabel} 中搜索...`"
        />
        <span v-if="searchQuery" style="color:var(--text-tertiary);font-size:13px;cursor:pointer" @click="searchQuery=''">✕</span>
      </div>

      <!-- 搜索结果为空 -->
      <div v-if="filteredPages.length === 0 && searchQuery" style="text-align:center;padding:40px;color:var(--text-tertiary)">
        未找到匹配「{{ searchQuery }}」的内容
      </div>

      <!-- 分类列表 -->
      <div v-else class="category-list">
        <router-link
          v-for="item in filteredPages"
          :key="item.slug"
          :to="`/page/${item.category}/${item.slug}`"
          class="category-item"
          style="text-decoration:none;color:inherit"
        >
          <span class="item-title">{{ item.title }}</span>
          <span class="item-date">{{ formatDate(item.date) }}</span>
        </router-link>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()

const loading = ref(true)
const loadError = ref(false)
const wikiData = ref([])
const searchQuery = ref('')

const categoryLabels = {
  concepts: '命理概念',
  classics: '经典典籍',
  people: '命理人物',
  schools: '命理学派',
}

const categoryIcons = {
  concepts: '💡',
  classics: '📜',
  people: '👤',
  schools: '🏫',
}

const badgeClassMap = {
  concepts: 'badge-concept',
  classics: 'badge-classic',
  people: 'badge-person',
  schools: 'badge-school',
}

const type = computed(() => route.params.type || '')
const categoryLabel = computed(() => categoryLabels[type.value] || type.value)
const emoji = computed(() => categoryIcons[type.value] || '📄')
const badgeClass = computed(() => badgeClassMap[type.value] || 'badge-concept')

onMounted(async () => {
  await loadData()
})

watch(() => route.params.type, () => {
  searchQuery.value = ''
  loadData()
})

async function loadData() {
  loading.value = true
  loadError.value = false
  try {
    const res = await fetch('/data/wiki-index.json')
    if (!res.ok) throw new Error('Fetch failed')
    wikiData.value = await res.json()
    loading.value = false
  } catch {
    loadError.value = true
    loading.value = false
  }
}

// 当前分类页面
const categoryPages = computed(() => {
  return wikiData.value.filter(item => item.category === type.value)
})

// 搜索过滤
const filteredPages = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return categoryPages.value
  return categoryPages.value.filter(item =>
    item.title.toLowerCase().includes(q.toLowerCase())
  )
})

function formatDate(dateStr) {
  if (!dateStr) return ''
  const parts = dateStr.split('-')
  if (parts.length >= 3) {
    return `${parts[0]}年${parseInt(parts[1])}月${parseInt(parts[2])}日`
  }
  if (parts.length === 1) {
    return `${parts[0]}年`
  }
  return dateStr
}
</script>
