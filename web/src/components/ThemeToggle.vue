<script setup>
import { computed } from 'vue'
import { useThemeStore } from '@/stores/theme'

defineProps({ onDark: { type: Boolean, default: false } })

const theme = useThemeStore()

const ICONS = { system: 'pi-desktop', light: 'pi-sun', dark: 'pi-moon' }
const LABELS = { system: 'Theme: system', light: 'Theme: light', dark: 'Theme: dark' }
const icon = computed(() => ICONS[theme.mode])
const label = computed(() => LABELS[theme.mode])
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    v-tooltip.bottom="label"
    :class="[
      'flex h-8 w-8 items-center justify-center rounded-full transition',
      onDark ? 'text-white/80 hover:bg-white/10 hover:text-white' : 'text-stone-500 hover:bg-stone-100 hover:text-ink',
    ]"
    @click="theme.cycle()"
  >
    <i :class="['pi text-sm', icon]" />
  </button>
</template>
