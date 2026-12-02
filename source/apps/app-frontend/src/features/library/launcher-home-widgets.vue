<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed, onMounted, onScopeDispose, ref } from 'vue'

import { customization } from '@/features/settings/display/launcher-customization'
import { list_all_screenshots } from '@/helpers/instance'
import type { GameInstance } from '@/helpers/types'

const props = defineProps<{ instances: GameInstance[] }>()
const now = ref(new Date())
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const date = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
const duration = computed(() => {
	const seconds = props.instances.reduce(
		(total, instance) => total + instance.recent_time_played + instance.submitted_time_played,
		0,
	)
	return `${Math.floor(seconds / 3600)} ч ${Math.floor(seconds / 60) % 60} мин`
})
const screenshots = useQuery({
	queryKey: ['vochdemo-home', 'screenshots'],
	enabled: computed(() => customization.widgets.screenshot),
	queryFn: list_all_screenshots,
	networkMode: 'always',
	staleTime: 30_000,
	refetchInterval: 60_000,
	select: (items) =>
		items.reduce<(typeof items)[number] | undefined>(
			(latest, image) => (!latest || image.modified_at > latest.modified_at ? image : latest),
			undefined,
		),
})
const latestScreenshot = screenshots.data
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
	timer = setInterval(() => {
		if (customization.widgets.clock) now.value = new Date()
	}, 1000)
})
onScopeDispose(() => clearInterval(timer))
</script>

<template>
	<section class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3" aria-label="Виджеты">
		<div
			v-if="customization.widgets.clock"
			class="grid content-center gap-1 rounded-xl bg-bg-raised p-4"
		>
			<time class="text-xl font-bold tabular-nums" :datetime="now.toISOString()">{{
				clock.format(now)
			}}</time>
			<span class="text-secondary">{{ date.format(now) }}</span>
		</div>
		<div
			v-if="customization.widgets.playtime"
			class="grid content-center gap-1 rounded-xl bg-bg-raised p-4"
		>
			<strong class="text-xl tabular-nums">{{ duration }}</strong>
			<span class="text-secondary">Время в игре</span>
		</div>
		<RouterLink
			v-if="customization.widgets.screenshot"
			to="/screenshots"
			class="relative isolate grid min-h-20 content-end overflow-hidden rounded-xl bg-bg-raised p-4 font-semibold"
		>
			<img
				v-if="latestScreenshot"
				:src="latestScreenshot.url"
				alt=""
				class="absolute inset-0 -z-10 h-full w-full object-cover opacity-50"
				loading="lazy"
			/>
			{{ latestScreenshot ? 'Последний скриншот' : 'Скриншоты' }}
		</RouterLink>
	</section>
</template>
