import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

const KEY = 'sayakat.theme'
const MODES = ['system', 'light', 'dark']

function stored() {
  try {
    const value = localStorage.getItem(KEY)
    return MODES.includes(value) ? value : 'system'
  } catch {
    return 'system'
  }
}

export const useThemeStore = defineStore('theme', () => {
  const mode = ref(stored())
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const systemDark = ref(media.matches)
  media.addEventListener('change', (e) => (systemDark.value = e.matches))

  const isDark = computed(() => mode.value === 'dark' || (mode.value === 'system' && systemDark.value))

  watch(
    isDark,
    (dark) => {
      document.documentElement.classList.toggle('app-dark', dark)
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f0d0c' : '#fafaf9')
    },
    { immediate: true },
  )

  watch(mode, (value) => {
    try {
      localStorage.setItem(KEY, value)
    } catch {
      return
    }
  })

  function cycle() {
    mode.value = MODES[(MODES.indexOf(mode.value) + 1) % MODES.length]
  }

  return { mode, isDark, cycle }
})
