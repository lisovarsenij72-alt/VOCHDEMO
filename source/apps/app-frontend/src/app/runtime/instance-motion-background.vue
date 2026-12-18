<script setup lang="ts">
import { useDocumentVisibility, usePreferredReducedMotion, useWindowFocus } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'

import { instanceMediaRevision, readInstanceMedia } from '@/features/settings/display/instance-media'
import { customization } from '@/features/settings/display/launcher-customization'

const route = useRoute()
const focused = useWindowFocus()
const visibility = useDocumentVisibility()
const reducedMotion = usePreferredReducedMotion()
const id = computed(() => route.path.startsWith('/instance/') ? String(route.params.id ?? '') : '')
const media = shallowRef<{ url: string; video: boolean }>()
const active = computed(() =>
	customization.motion !== 'off' &&
	reducedMotion.value !== 'reduce' &&
	visibility.value === 'visible' &&
	(!customization.reduceBackgroundLoad || focused.value),
)

watch(() => [id.value, instanceMediaRevision(id.value)] as const, ([instance], _, onCleanup) => {
	media.value = undefined
	if (!instance) return
	let cancelled = false
	let url: string | undefined
	onCleanup(() => {
		cancelled = true
		if (url) URL.revokeObjectURL(url)
	})
	void readInstanceMedia(instance).then((blob) => {
		if (!blob || cancelled) return
		url = URL.createObjectURL(blob)
		media.value = { url, video: blob.type.startsWith('video/') }
	}).catch(() => undefined)
}, { immediate: true })
</script>

<template>
	<div v-if="media && active" class="instance-motion-background" aria-hidden="true">
		<video v-if="media.video" :key="media.url" :src="media.url" autoplay muted loop playsinline />
		<img v-else :key="media.url" :src="media.url" alt="" />
	</div>
</template>

<style scoped>
.instance-motion-background {
	position: sticky;
	top: 0;
	height: 0;
	z-index: -1;
	pointer-events: none;
}

.instance-motion-background > :is(img, video),
.instance-motion-background::after {
	position: absolute;
	inset: 0;
	width: 100%;
	height: calc(100dvh - var(--top-bar-height));
	object-fit: cover;
}

.instance-motion-background::after {
	content: '';
	background: linear-gradient(#1010197a, #101019c4);
}
</style>
