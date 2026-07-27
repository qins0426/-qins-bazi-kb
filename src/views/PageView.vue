<template>
  <div>
    <!-- 加载状态 -->
    <div v-if="loading" class="content-container" style="text-align:center;padding:60px;color:var(--text-tertiary)">加载中...</div>

    <!-- 加载失败 -->
    <div v-else-if="loadError" class="content-container" style="text-align:center;padding:60px;color:var(--color-classic)">加载失败</div>

    <!-- 暂无内容 -->
    <div v-else-if="!pageTitle" class="content-container" style="text-align:center;padding:60px;color:var(--text-tertiary)">暂无内容</div>

    <template v-else>
      <!-- 面包屑 -->
      <div class="breadcrumb" style="padding: 16px 40px 0; background: var(--bg-page)">
        <router-link to="/">首页</router-link>
        <span style="color:var(--text-tertiary)"> / </span>
        <router-link :to="`/category/${category}`">{{ categoryLabel }}</router-link>
        <span style="color:var(--text-tertiary)"> / </span>
        <span style="color:var(--text-tertiary)">{{ pageTitle }}</span>
      </div>

      <!-- 页面头部 -->
      <div class="page-hero">
        <span :class="['badge-tag', `badge-${pageType}`]">{{ categoryLabel }}</span>
        <h1>{{ pageTitle }}</h1>
        <div v-if="pageDate" class="page-date">{{ formatDate(pageDate) }}</div>
      </div>

      <!-- 正文 -->
      <div class="content-container">
        <div class="md-content" v-html="renderedHtml"></div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import MarkdownIt from 'markdown-it'

const route = useRoute()

const md = new MarkdownIt({
  html: false,
  breaks: true,
  linkify: true,
})

const loading = ref(true)
const loadError = ref(false)
const pageTitle = ref('')
const pageDate = ref('')
const pageType = ref('')
const renderedHtml = ref('')
const wikiIndex = ref([])

// 映射
const typeMap = {
  concept: 'concepts',
  classic: 'classics',
  person: 'people',
  school: 'schools',
}

const categoryLabels = {
  concepts: '命理概念',
  classics: '经典典籍',
  people: '命理人物',
  schools: '命理学派',
  concept: '命理概念',
  classic: '经典典籍',
  person: '命理人物',
  school: '命理学派',
}

const category = computed(() => route.params.category || '')
const slug = computed(() => route.params.slug || '')
const categoryLabel = computed(() => categoryLabels[category.value] || category.value)

onMounted(async () => {
  await Promise.all([loadWikiIndex(), loadPage()])
})

// 路由参数变化时重新加载
watch(() => route.params.slug, () => {
  loadPage()
})
watch(() => route.params.category, () => {
  loadPage()
})

// 加载 wiki-index 用于 [[链接]] 解析
async function loadWikiIndex() {
  try {
    const res = await fetch('/data/wiki-index.json')
    if (res.ok) {
      wikiIndex.value = await res.json()
    }
  } catch {
    // 非关键，链接可能无法完美解析
  }
}

// 加载页面 markdown
async function loadPage() {
  loading.value = true
  loadError.value = false
  pageTitle.value = ''
  pageDate.value = ''
  pageType.value = ''
  renderedHtml.value = ''

  if (!slug.value) {
    loading.value = false
    return
  }

  try {
    const res = await fetch(`/data/pages/${encodeURIComponent(slug.value)}.md`)
    if (!res.ok) {
      loadError.value = true
      loading.value = false
      return
    }

    const raw = await res.text()
    const { frontmatter, body } = parseFrontmatter(raw)

    pageTitle.value = frontmatter.title || slug.value
    pageDate.value = frontmatter.date || ''
    pageType.value = typeMap[frontmatter.type] || category.value

    // 处理 [[双向链接]]
    const processedBody = processWikiLinks(body)

    // 渲染 markdown
    renderedHtml.value = md.render(processedBody)
    loading.value = false
  } catch {
    loadError.value = true
    loading.value = false
  }
}

// 解析 frontmatter
function parseFrontmatter(raw) {
  const frontmatter = {}
  let body = raw

  // 检查是否以 --- 开头
  const trimmed = raw.trimStart()
  if (trimmed.startsWith('---')) {
    // 找到第二个 ---
    const secondDelim = trimmed.indexOf('---', 3)
    if (secondDelim !== -1) {
      const fmText = trimmed.substring(3, secondDelim).trim()
      body = trimmed.substring(secondDelim + 3).trim()

      // 手动解析 YAML 风格的 key: value
      for (const line of fmText.split('\n')) {
        const colonIdx = line.indexOf(':')
        if (colonIdx === -1) continue
        const key = line.substring(0, colonIdx).trim()
        let value = line.substring(colonIdx + 1).trim()

        // 去掉引号
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1)
        }
        // 忽略数组值（tags, related 等）
        if (value.startsWith('[') && value.endsWith(']')) {
          value = value.slice(1, -1).split(',').map(s => s.trim().replace(/["']/g, ''))
        }
        frontmatter[key] = value
      }
    }
  }

  return { frontmatter, body }
}

// 处理 [[双向链接]]
function processWikiLinks(markdown) {
  return markdown.replace(/\[\[([^\]]+)\]\]/g, (match, linkName) => {
    // 在 wiki-index 中查找该概念名
    const found = wikiIndex.value.find(
      item => item.title === linkName
    )
    if (found) {
      return `[${linkName}](/page/${found.category}/${found.slug})`
    }
    // 没找到则尝试根据当前分类推断
    const cat = category.value
    if (cat) {
      return `[${linkName}](/page/${cat}/${encodeURIComponent(linkName)})`
    }
    return `[${linkName}](#)`
  })
}

// 日期格式化
function formatDate(dateStr) {
  if (!dateStr) return ''
  // 处理 YYYY-MM-DD 或 YYYY 格式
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

