<template>
  <div class="graph-view">
    <!-- Hero 区 -->
    <div class="hero">
      <h1>命理知识图谱</h1>
      <p>{{ stats.nodeCount }} 个节点 · {{ stats.edgeCount }} 条连线</p>
    </div>

    <!-- 加载失败 -->
    <div v-if="error" class="content-container" style="text-align:center;padding:60px;color:var(--text-secondary);">
      ⚠️ 加载失败，请检查网络连接
    </div>

    <!-- 图谱 -->
    <div v-if="!error" class="graph-container" ref="containerRef">
      <!-- 图例 -->
      <div class="graph-legend">
        <div class="legend-item">
          <span class="legend-dot concept"></span> 命理概念
        </div>
        <div class="legend-item">
          <span class="legend-dot classic"></span> 经典典籍
        </div>
        <div class="legend-item">
          <span class="legend-dot person"></span> 命理人物
        </div>
        <div class="legend-item">
          <span class="legend-dot school"></span> 命理学派
        </div>
      </div>
      <!-- D3 画布 -->
      <div ref="svgContainer" style="width:100%;height:calc(100vh - 280px);"></div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import * as d3 from 'd3'

const router = useRouter()
const containerRef = ref(null)
const svgContainer = ref(null)
const stats = ref({ nodeCount: 0, edgeCount: 0 })
const error = ref(false)

let simulation = null
let svg = null
let resizeObserver = null

// 节点半径映射
function getNodeRadius(type) {
  switch (type) {
    case 'classic': return 12
    case 'person':  return 8
    case 'school':  return 9
    case 'concept':
    default:        return 10
  }
}

async function initGraph() {
  try {
    const res = await fetch('/data/graph.json')
    if (!res.ok) throw new Error('Failed to load graph data')
    const data = await res.json()

    const nodes = data.nodes || []
    const edges = data.edges || []

    stats.value.nodeCount = nodes.length
    stats.value.edgeCount = edges.length

    await nextTick()

    const container = svgContainer.value
    if (!container) return
    const width = container.clientWidth
    const height = container.clientHeight

    // 清空旧 SVG
    d3.select(container).selectAll('*').remove()

    svg = d3.select(container)
      .append('svg')
      .attr('width', width)
      .attr('height', height)

    const g = svg.append('g')

    // 缩放
    const zoom = d3.zoom()
      .scaleExtent([0.2, 5])
      .on('zoom', (event) => {
        g.attr('transform', event.transform)
      })

    svg.call(zoom)

    // 力模拟
    simulation = d3.forceSimulation(nodes)
      .force('link', d3.forceLink(edges).id(d => d.id).distance(80))
      .force('charge', d3.forceManyBody().strength(-200))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collision', d3.forceCollide().radius(d => getNodeRadius(d.type) + 8))

    // 连线
    const link = g.append('g')
      .attr('stroke', '#E5E5EA')
      .attr('stroke-width', 0.5)
      .selectAll('line')
      .data(edges)
      .join('line')

    // 节点组
    const node = g.append('g')
      .selectAll('g')
      .data(nodes)
      .join('g')
      .call(d3.drag()
        .on('start', (event, d) => {
          if (!event.active) simulation.alphaTarget(0.3).restart()
          d.fx = d.x
          d.fy = d.y
        })
        .on('drag', (event, d) => {
          d.fx = event.x
          d.fy = event.y
        })
        .on('end', (event, d) => {
          if (!event.active) simulation.alphaTarget(0)
          d.fx = null
          d.fy = null
        })
      )

    // 节点圆
    node.append('circle')
      .attr('r', d => getNodeRadius(d.type))
      .attr('fill', d => d.color || '#8B5CF6')
      .attr('stroke', '#fff')
      .attr('stroke-width', 1.5)
      .attr('cursor', 'pointer')
      .on('click', (event, d) => {
        event.stopPropagation()
        if (d.path) {
          router.push(d.path)
        } else if (d.category) {
          // 从 id 或 path 中提取 slug
          const parts = d.id ? d.id.split('/') : []
          const slug = parts.length > 1 ? parts[1] : d.title
          router.push(`/page/${d.category}/${encodeURIComponent(slug)}`)
        }
      })

    // 节点标签
    node.append('text')
      .text(d => d.title || '')
      .attr('font-size', '10px')
      .attr('fill', '#6B6B6B')
      .attr('dx', d => getNodeRadius(d.type) + 4)
      .attr('dy', 4)
      .attr('pointer-events', 'none')

    // 模拟更新
    simulation.on('tick', () => {
      link
        .attr('x1', d => d.source.x)
        .attr('y1', d => d.source.y)
        .attr('x2', d => d.target.x)
        .attr('y2', d => d.target.y)

      node
        .attr('transform', d => `translate(${d.x},${d.y})`)
    })

    // 点击空白处取消选中
    svg.on('click', () => {
      node.select('circle').attr('stroke', '#fff').attr('stroke-width', 1.5)
    })

  } catch (err) {
    console.error('GraphView error:', err)
    error.value = true
  }
}

function handleResize() {
  if (!svg || !svgContainer.value) return
  const width = svgContainer.value.clientWidth
  const height = svgContainer.value.clientHeight
  svg.attr('width', width).attr('height', height)
  if (simulation) {
    simulation.force('center', d3.forceCenter(width / 2, height / 2))
    simulation.alpha(0.3).restart()
  }
}

onMounted(() => {
  initGraph()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  if (simulation) simulation.stop()
})
</script>

<style scoped>
.graph-view {
  min-height: 100vh;
}
</style>
