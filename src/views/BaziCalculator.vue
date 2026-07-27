<template>
  <div class="bazi-calc">
    <!-- 输入表单 -->
    <div class="bazi-form card">
      <h3>📅 八字排盘</h3>
      <p class="form-hint">输入公历出生日期、时间和出生地（使用真太阳时）</p>

      <div class="form-grid">
        <!-- 日期 -->
        <div class="form-group">
          <label>出生日期</label>
          <input type="date" v-model="birthDate" class="form-input" />
        </div>

        <!-- 时间 -->
        <div class="form-group">
          <label>出生时间</label>
          <input type="time" v-model="birthTime" class="form-input" step="60" />
        </div>

        <!-- 城市 -->
        <div class="form-group">
          <label>出生城市</label>
          <select v-model="selectedCity" class="form-input" @change="onCityChange">
            <option value="">-- 选择城市 --</option>
            <option v-for="(coord, name) in CITY_COORDS" :key="name" :value="name">{{ name }}</option>
          </select>
        </div>

        <!-- 经度（手动） -->
        <div class="form-group">
          <label>经度 <span class="hint">（°E，自动填入）</span></label>
          <input type="number" v-model.number="lng" class="form-input" step="0.1" placeholder="如 116.4" />
        </div>

        <!-- 性别 -->
        <div class="form-group">
          <label>性别</label>
          <div class="gender-toggle">
            <button :class="['gender-btn', { active: gender === 'male' }]" @click="gender = 'male'">♂ 男命</button>
            <button :class="['gender-btn', { active: gender === 'female' }]" @click="gender = 'female'">♀ 女命</button>
          </div>
        </div>
      </div>

      <button class="btn btn-primary calc-btn" @click="doCalc" :disabled="!canCalc">
        🔮 排盘
      </button>
    </div>

    <!-- 结果展示 -->
    <div v-if="result" class="bazi-result">
      <!-- 四柱表格 -->
      <div class="pillars-table card">
        <div class="pillar-col" v-for="p in pillars" :key="p.label">
          <div class="pillar-label">{{ p.label }}</div>
          <div class="pillar-stem" :style="{ color: pillarColors[p.label] }">{{ p.stem }}</div>
          <div class="pillar-branch" :style="{ color: pillarColors[p.label] }">{{ p.branch }}</div>
        </div>
      </div>

      <!-- 附加信息 -->
      <div class="bazi-info card">
        <div class="info-row">
          <span class="info-label">性别：</span>
          <span class="info-value">{{ gender === 'male' ? '♂ 男命' : '♀ 女命' }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">生肖：</span>
          <span class="info-value">{{ result.zodiac }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">八字：</span>
          <span class="info-value bazi-string">{{ baziString }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">真太阳时：</span>
          <span class="info-value">{{ formatSolarTime(result.solarHour) }}（{{ result.hourName }}）</span>
        </div>
        <div class="info-row">
          <span class="info-label">经度校正：</span>
          <span class="info-value">{{ lng }}°E → {{ lng > 120 ? '+' : '' }}{{ ((lng - 120) * 4).toFixed(0) }}分钟</span>
        </div>
      </div>

      <!-- AI 解读按钮 -->
      <button class="btn btn-gold ai-ask-btn" @click="$emit('askAi', buildAskPrompt())">
        🤖 让 AI命理师 解读此八字
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import {
  STEMS, BRANCHES, CITY_COORDS,
  calculateBazi, toTrueSolarTime
} from '../utils/bazi.js'

// ---- 表单 ----
const birthDate = ref('')
const birthTime = ref('12:00')
const selectedCity = ref('北京')
const lng = ref(116.4)
const gender = ref('male')

// 默认日期 = 今天
const today = new Date()
birthDate.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

// ---- 结果 ----
const result = ref(null)

// ---- 计算 ----
const emit = defineEmits(['askAi'])

const pillarColors = { '年柱': '#C5603A', '月柱': '#4A9E6E', '日柱': '#D4A017', '时柱': '#8B5CF6' }

const pillars = computed(() => {
  if (!result.value) return []
  const r = result.value
  return [
    { label: '年柱', stem: r.year.stemName,  branch: r.year.branchName },
    { label: '月柱', stem: r.month.stemName, branch: r.month.branchName },
    { label: '日柱', stem: r.day.stemName,   branch: r.day.branchName },
    { label: '时柱', stem: r.hour.stemName,  branch: r.hour.branchName },
  ]
})

const baziString = computed(() => {
  if (!result.value) return ''
  const r = result.value
  return `${r.year.stemName}${r.year.branchName} ${r.month.stemName}${r.month.branchName} ${r.day.stemName}${r.day.branchName} ${r.hour.stemName}${r.hour.branchName}`
})

const canCalc = computed(() => birthDate.value && birthTime.value && lng.value)

function onCityChange() {
  if (selectedCity.value && CITY_COORDS[selectedCity.value]) {
    lng.value = CITY_COORDS[selectedCity.value].lng
  }
}

function doCalc() {
  if (!canCalc.value) return
  const [y, m, d] = birthDate.value.split('-').map(Number)
  const [h, min] = birthTime.value.split(':').map(Number)
  const hour24 = h + min / 60
  result.value = calculateBazi(y, m, d, hour24, lng.value)
}

function formatSolarTime(h) {
  const hh = Math.floor(h)
  const mm = Math.round((h - hh) * 60)
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

function buildAskPrompt() {
  if (!result.value) return ''
  const r = result.value
  return `请帮我分析这个八字：${baziString.value}，${gender.value === 'male' ? '男命' : '女命'}，出生于${birthDate.value} ${birthTime.value}，${selectedCity.value || '未知城市'}（经度${lng.value}°E，真太阳时${formatSolarTime(r.solarHour)}），生肖${r.zodiac}。请从日主强弱、格局、用神、大运方面做简要分析。`
}

// 初始化默认城市
onCityChange()
</script>

<style scoped>
.bazi-calc {
  max-width: 700px;
  margin: 0 auto;
}

.bazi-form {
  margin-bottom: 24px;
}

.bazi-form h3 {
  font-size: 18px;
  font-weight: 700;
  margin-bottom: 4px;
}

.form-hint {
  font-size: 13px;
  color: var(--text-tertiary);
  margin-bottom: 20px;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-bottom: 20px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-group label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
}

.form-group .hint {
  font-weight: 400;
  color: var(--text-tertiary);
}

.form-input {
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-family: inherit;
  outline: none;
  transition: border-color 0.2s;
  background: var(--bg-primary);
}

.form-input:focus {
  border-color: var(--accent);
}

.calc-btn {
  width: 100%;
  padding: 12px;
  font-size: 15px;
}

/* 性别切换 */
.gender-toggle {
  display: flex;
  gap: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.gender-btn {
  flex: 1;
  padding: 9px 0;
  border: none;
  background: var(--bg-primary);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  font-family: inherit;
  color: var(--text-secondary);
}

.gender-btn:first-child {
  border-right: 1px solid var(--border);
}

.gender-btn.active {
  background: var(--accent);
  color: #fff;
}

/* 结果 */
.pillars-table {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 2px;
  margin-bottom: 16px;
  overflow: hidden;
}

.pillar-col {
  text-align: center;
  padding: 16px 8px;
  background: var(--bg-primary);
}

.pillar-label {
  font-size: 12px;
  color: var(--text-tertiary);
  margin-bottom: 8px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.pillar-stem {
  font-size: 32px;
  font-weight: 700;
  line-height: 1.2;
}

.pillar-branch {
  font-size: 32px;
  font-weight: 700;
  line-height: 1.2;
}

.bazi-info {
  margin-bottom: 20px;
}

.info-row {
  display: flex;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--border-light);
}

.info-row:last-child {
  border-bottom: none;
}

.info-label {
  font-size: 14px;
  color: var(--text-secondary);
  min-width: 90px;
}

.info-value {
  font-size: 14px;
  font-weight: 600;
}

.bazi-string {
  font-size: 16px !important;
  letter-spacing: 0.15em;
  color: var(--accent);
}

.ai-ask-btn {
  width: 100%;
  padding: 14px;
  font-size: 15px;
}

@media (max-width: 480px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
  .pillars-table {
    grid-template-columns: repeat(2, 1fr);
  }
  .pillar-stem, .pillar-branch {
    font-size: 24px;
  }
}
</style>
