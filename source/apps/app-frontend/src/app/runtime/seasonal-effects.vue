<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import { customization } from '@/features/settings/display/launcher-customization'

const month = ref(new Date().getMonth())
const season = computed(() => {
	if (customization.motion === 'off') return 'off'
	if (customization.seasonEffect !== 'auto') return customization.seasonEffect
	if (month.value < 2 || month.value === 11) return 'winter'
	return month.value >= 8 && month.value <= 10 ? 'autumn' : 'off'
})
let timer: ReturnType<typeof setInterval>
onMounted(() => {
	timer = setInterval(() => {
		month.value = new Date().getMonth()
	}, 60_000)
})
onUnmounted(() => clearInterval(timer))
</script>

<template>
	<div
		v-if="season !== 'off'"
		:key="season"
		class="seasonal-effects"
		:class="season"
		aria-hidden="true"
	>
		<span
			v-for="i in 20"
			:key="i"
			:style="{
				left: `${(i * 43) % 100}%`,
				animationDelay: `-${(i * 17) % 24}s`,
				animationDuration: `${13 + ((i * 7) % 14)}s`,
				fontSize: `${9 + ((i * 7) % 12)}px`,
				'--drift': `${i % 2 ? 85 : -85}px`,
			}"
			>{{ season === 'winter' ? '❄' : '◆' }}</span
		>
	</div>
</template>

<style scoped>
.seasonal-effects {
	position: fixed;
	inset: 44px 0 0;
	z-index: 20;
	pointer-events: none;
	overflow: hidden;
}
.seasonal-effects span {
	position: absolute;
	top: -24px;
	opacity: 0.48;
	animation: falling linear infinite;
}
.winter span {
	color: #e0f6ff;
}
.autumn span {
	color: #ffd25e;
	border-radius: 95% 0;
	width: 0.66em;
	height: 0.33em;
	background: currentColor;
	line-height: 0;
	font-size: inherit;
}
.autumn span:nth-child(odd) {
	color: #ff923d;
}
@keyframes falling {
	to {
		transform: translate3d(var(--drift), calc(100vh + 30px), 0) rotate(375deg);
	}
}
@media (prefers-reduced-motion: reduce) {
	.seasonal-effects {
		display: none;
	}
}
</style>
