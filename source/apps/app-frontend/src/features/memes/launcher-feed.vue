<script setup lang="ts">
import { injectNotificationManager } from '@modrinth/ui'
import { useQuery } from '@tanstack/vue-query'
import { computed, ref, watch } from 'vue'

import { newsArticlesQueryOptions } from '@/features/news/queries'
import { customization } from '@/features/settings/display/launcher-customization'
import { openExternalUrl } from '@/platform/external-links'

type Meme = { title: string; image?: string; caption?: string }
const memes: Meme[] = Object.entries(
	import.meta.glob<string>('./images/*.{jpg,jpeg,png,webp}', {
		eager: true,
		import: 'default',
		query: '?url',
	}),
).map(([file, image]) => ({ image, title: file.split('/').pop()?.replace(/\.[^.]+$/, '') ?? 'Мем' }))
if (!memes.length) {
	memes.push(
		{ title: 'Нашёл первые алмазы.', caption: 'Лава тоже их нашла.' },
		{ title: '«Поставлю всего один мод».', caption: 'Через час — 86 зависимостей.' },
		{ title: 'Землянка — временное решение.', caption: 'Игровой день 247.' },
	)
}
const tabs = computed(() => [
	...(customization.showMemes ? [{ id: 'memes' as const, label: 'Мемы' }] : []),
	...(customization.showNews ? [{ id: 'news' as const, label: 'Новости Modrinth' }] : []),
])
const selected = ref<'memes' | 'news'>('memes')
const { handleError } = injectNotificationManager()
const activeTab = computed(
	() => tabs.value.find((tab) => tab.id === selected.value) ?? tabs.value[0],
)
const { data: articles } = useQuery({
	...newsArticlesQueryOptions(),
	enabled: computed(() => activeTab.value?.id === 'news'),
})
const memeIndex = ref(0)
const articleIndex = ref(0)
const meme = computed(() => memes[memeIndex.value])
const article = computed(() => articles.value?.[articleIndex.value] ?? articles.value?.[0])
const isNews = computed(() => activeTab.value?.id === 'news')
const index = computed(() => (isNews.value ? articleIndex.value : memeIndex.value))
const count = computed(() => (isNews.value ? (articles.value?.length ?? 0) : memes.length))
const preview = ref<HTMLDialogElement>()
const failedThumbnail = ref('')
watch(articles, (items) => {
	if (articleIndex.value >= (items?.length ?? 0)) articleIndex.value = 0
})
watch(activeTab, () => preview.value?.close())

function move(delta: number) {
	if (count.value < 2) return
	const next = (index.value + delta + count.value) % count.value
	if (isNews.value) articleIndex.value = next
	else memeIndex.value = next
}

let lastWheel = 0
function onWheel(event: WheelEvent) {
	const delta =
		Math.abs(event.deltaX) > Math.abs(event.deltaY)
			? event.deltaX
			: event.shiftKey
				? event.deltaY
				: 0
	if (!delta || count.value < 2) return
	event.preventDefault()
	const now = Date.now()
	if (now - lastWheel > 260) {
		move(Math.sign(delta))
		lastWheel = now
	}
}
</script>

<template>
	<section v-if="activeTab" class="grid gap-3 p-4" aria-label="Лента">
		<div v-if="tabs.length > 1" class="flex flex-wrap gap-2">
			<button
				v-for="tab in tabs"
				:key="tab.id"
				class="btn"
				type="button"
				:class="{ 'bg-highlight-green text-green': activeTab.id === tab.id }"
				:aria-pressed="activeTab.id === tab.id"
				@click="selected = tab.id"
			>
				{{ tab.label }}
			</button>
		</div>
		<h3 v-else class="m-0 text-base">{{ activeTab.label }}</h3>
		<div
			class="grid gap-3 overflow-hidden rounded-xl bg-bg-raised"
			tabindex="0"
			:aria-label="activeTab.label"
			@keydown.left.prevent="move(-1)"
			@keydown.right.prevent="move(1)"
			@wheel="onWheel"
		>
			<template v-if="isNews">
				<a
					v-if="article"
					:href="article.path"
					class="grid gap-2 p-3 text-contrast"
					@click.prevent="openExternalUrl(article.path).catch(handleError)"
				>
					<img
						v-if="article.thumbnail && failedThumbnail !== article.thumbnail"
						:key="article.thumbnail"
						:src="article.thumbnail"
						alt=""
						class="aspect-video w-full rounded-lg object-cover"
						loading="lazy"
						@error="failedThumbnail = article.thumbnail"
					/>
					<strong>{{ article.title }}</strong>
					<span v-if="article.summary" class="text-sm text-secondary">{{ article.summary }}</span>
				</a>
				<p v-else class="m-0 p-3 text-secondary">Новости пока недоступны</p>
			</template>
			<button
				v-else-if="meme.image"
				type="button"
				class="m-0 block w-full cursor-zoom-in border-0 bg-transparent p-0"
				:aria-label="`Увеличить — ${meme.title}`"
				@click="preview?.showModal()"
			>
				<img
					:src="meme.image"
					:alt="meme.title"
					class="block aspect-[4/3] w-full object-contain"
					loading="lazy"
				/>
			</button>
			<div v-else class="grid gap-1 p-4">
				<strong>{{ meme.title }}</strong>
				<span class="text-secondary">{{ meme.caption }}</span>
			</div>
			<div v-if="count > 1" class="flex items-center justify-between gap-2 px-3 pb-3">
				<button class="btn" type="button" aria-label="Назад" @click="move(-1)">←</button>
				<span class="text-sm tabular-nums text-secondary" aria-live="polite"
					>{{ index + 1 }} / {{ count }}</span
				>
				<button class="btn" type="button" aria-label="Вперёд" @click="move(1)">→</button>
			</div>
		</div>
		<dialog
			ref="preview"
			class="max-h-[90vh] max-w-[90vw] rounded-xl border-0 bg-bg-raised p-3 text-contrast backdrop:bg-black/70"
			aria-label="Просмотр мема"
			@click.self="preview?.close()"
		>
			<form method="dialog" class="mb-2 flex justify-end">
				<button class="btn" aria-label="Закрыть" autofocus>×</button>
			</form>
			<img
				v-if="meme.image"
				:src="meme.image"
				:alt="meme.title"
				class="block max-h-[72vh] max-w-full rounded-lg object-contain"
			/>
		</dialog>
	</section>
</template>
