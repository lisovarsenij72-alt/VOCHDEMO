<script setup lang="ts">
import { defineMessages, useVIntl } from '@modrinth/ui'

import {
	appearancePresets,
	importLauncherAppearance,
	setLauncherBackground,
	resetLauncherAppearance,
	themeSurfaces,
	type ThemeSurface,
	useLauncherAppearance,
} from './use-launcher-appearance'
import { computed, ref } from 'vue'

const appearance = useLauncherAppearance()
const target = ref<ThemeSurface>('main')
const windowTheme = computed(() => appearance.windows[target.value])
const windowNames = {
	main: 'Главная и страницы',
	title: 'Верхняя панель',
	sidebar: 'Боковые панели',
	dialog: 'Диалоги и настройки',
	menu: 'Всплывающие меню',
	splash: 'Заставка',
}
const { formatMessage } = useVIntl()
const fileError = ref('')
const savingFile = ref(false)
const messages = defineMessages({
	title: { id: 'app.vochdemo.appearance.title', defaultMessage: 'ВОЧДЕМО customization' },
	accent: { id: 'app.vochdemo.appearance.accent', defaultMessage: 'Accent color' },
	tint: { id: 'app.vochdemo.appearance.tint', defaultMessage: 'Panel tint' },
	corners: { id: 'app.vochdemo.appearance.corners', defaultMessage: 'Corner radius' },
	reset: { id: 'app.vochdemo.appearance.reset', defaultMessage: 'Restore defaults' },
	preset: { id: 'app.vochdemo.appearance.preset', defaultMessage: 'Apply palette {color}' },
})

async function loadFile(event: Event, kind: 'theme' | 'image') {
	const input = event.target as HTMLInputElement
	const file = input.files?.[0]
	input.value = ''
	if (!file) return
	fileError.value = ''
	savingFile.value = true
	try {
		if (kind === 'image') {
			await setLauncherBackground(file)
		} else {
			if (file.size > 1_601_024) throw new Error('Theme file is too large')
			importLauncherAppearance(await file.text())
		}
	} catch {
		fileError.value =
			kind === 'image'
				? 'Выбери исправный PNG, JPEG или WebP до 1,1 МиБ.'
				: 'Файл темы повреждён или имеет неподдерживаемый формат.'
	} finally {
		savingFile.value = false
	}
}

function exportTheme() {
	const url = URL.createObjectURL(
		new Blob([JSON.stringify(appearance, null, 2)], { type: 'application/json' }),
	)
	const link = document.createElement('a')
	link.href = url
	link.download = 'vochdemo-theme.json'
	link.click()
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
	<section class="flex flex-col gap-4 rounded-lg bg-bg-raised p-4">
		<h3 class="m-0 text-lg">{{ formatMessage(messages.title) }}</h3>
		<div class="flex flex-wrap items-center gap-3">
			<label class="flex items-center gap-2">
				{{ formatMessage(messages.accent) }}
				<input v-model="appearance.accent" type="color" class="h-8 w-12 cursor-pointer" />
			</label>
			<button
				v-for="preset in appearancePresets"
				:key="preset.accent"
				type="button"
				class="size-7 cursor-pointer rounded-full border border-solid border-divider focus-visible:outline"
				:style="{ backgroundColor: preset.accent }"
				:aria-label="formatMessage(messages.preset, { color: preset.accent })"
				:aria-pressed="
					appearance.accent === preset.accent &&
					appearance.tint === preset.tint &&
					appearance.corners === preset.corners
				"
				@click="Object.assign(appearance, preset)"
			/>
		</div>
		<label class="grid max-w-md grid-cols-[1fr_auto] items-center gap-x-3">
			{{ formatMessage(messages.tint) }}
			<span>{{ appearance.tint }}%</span>
			<input v-model.number="appearance.tint" class="col-span-2" type="range" min="0" max="30" />
		</label>
		<label class="grid max-w-md grid-cols-[1fr_auto] items-center gap-x-3">
			{{ formatMessage(messages.corners) }}
			<span>{{ appearance.corners }} px</span>
			<input v-model.number="appearance.corners" class="col-span-2" type="range" min="0" max="20" />
		</label>
		<label
			v-if="appearance.background"
			class="grid max-w-md grid-cols-[1fr_auto] items-center gap-x-3"
		>
			Прозрачность панелей
			<span>{{ appearance.transparency }}%</span>
			<input
				v-model.number="appearance.transparency"
				class="col-span-2"
				type="range"
				min="0"
				max="65"
			/>
		</label>
		<div class="flex flex-wrap items-center gap-2">
			<label class="btn cursor-pointer focus-within:outline">
				Выбрать фон
				<input
					class="sr-only"
					type="file"
					accept="image/png,image/jpeg,image/webp"
					:disabled="savingFile"
					@change="loadFile($event, 'image')"
				/>
			</label>
			<button
				v-if="appearance.background"
				class="btn"
				type="button"
				@click="appearance.background = ''"
			>
				Убрать фон
			</button>
			<label class="btn cursor-pointer focus-within:outline">
				Импорт темы
				<input
					class="sr-only"
					type="file"
					accept=".json,application/json"
					:disabled="savingFile"
					@change="loadFile($event, 'theme')"
				/>
			</label>
			<button class="btn" type="button" :disabled="savingFile" @click="exportTheme">
				Экспорт темы
			</button>
		</div>
		<p v-if="fileError" role="alert" class="m-0 text-red">{{ fileError }}</p>
		<div class="grid gap-3 rounded-lg bg-surface-2 p-3">
			<label class="flex flex-wrap items-center gap-2">
				Окно
				<select v-model="target" class="rounded bg-surface-4 p-2 text-contrast">
					<option v-for="surface in themeSurfaces" :key="surface" :value="surface">
						{{ windowNames[surface] }}
					</option>
				</select>
			</label>
			<label class="flex items-center gap-2">
				<input v-model="windowTheme.enabled" type="checkbox" />
				Свои цвета окна
			</label>
			<div v-if="windowTheme.enabled" class="flex flex-wrap items-center gap-3">
				<label class="flex items-center gap-2"
					>Фон <input v-model="windowTheme.fill" type="color"
				/></label>
				<label class="flex items-center gap-2"
					>Текст <input v-model="windowTheme.text" type="color"
				/></label>
				<label v-if="appearance.background" class="flex items-center gap-2">
					<input v-model="windowTheme.image" type="checkbox" /> Показать выбранное изображение
				</label>
				<label v-if="appearance.background && windowTheme.image" class="flex items-center gap-2">
					Яркость изображения
					<input v-model.number="windowTheme.visibility" type="range" min="0" max="80" />
				</label>
			</div>
			<label v-if="target === 'splash'" class="grid gap-1">
				Текст заставки <input v-model="appearance.splashTitle" type="text" maxlength="60" />
			</label>
		</div>
		<button class="btn self-start" type="button" @click="resetLauncherAppearance">
			{{ formatMessage(messages.reset) }}
		</button>
	</section>
</template>
