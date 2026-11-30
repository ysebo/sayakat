<script setup>
import { computed } from 'vue'

const props = defineProps({ status: { type: String, required: true } })

const STYLES = {
  SOLVING: ['Planning', 'bg-sky-50 text-sky-700'],
  SOLVED: ['Ready', 'bg-teal-50 text-teal-700'],
  FAILED: ['Failed', 'bg-rose-50 text-rose-700'],
  PENDING: ['Pending', 'bg-amber-50 text-amber-700'],
  CONFIRMED: ['Confirmed', 'bg-teal-50 text-teal-700'],
  REJECTED: ['Rejected', 'bg-rose-50 text-rose-700'],
  CANCELLED: ['Cancelled', 'bg-stone-100 text-stone-500'],
}

const style = computed(() => STYLES[props.status] ?? [props.status, 'bg-stone-100 text-stone-600'])
</script>

<template>
  <span :class="['rounded-full px-2.5 py-1 text-xs font-medium', style[1]]">{{ style[0] }}</span>
</template>
