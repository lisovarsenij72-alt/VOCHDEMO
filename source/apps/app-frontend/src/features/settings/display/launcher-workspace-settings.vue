<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import { list } from '@/helpers/instance'
import type { GameInstance } from '@/helpers/types'

import {
	customization,
	cursors,
	headSound,
	type InstanceLook,
	panels,
	type Panel,
	playLauncherSound,
	playSoundEvent,
	profileFonts,
	readSplashPhoto,
	readThemeFile,
	setThemeAsset,
	type SoundEvent,
	soundEvents,
	soundPacks,
	widgetNames,
} from './launcher-customization'
import { clearInstanceMedia, instanceMediaRevision, isAnimatedInstanceBackground, readInstanceMedia, saveInstanceMedia } from './instance-media'
import { type ThemeSurface, themeSurfaces, useLauncherAppearance } from './use-launcher-appearance'

const names = {
	widgets: 'Виджеты',
	favorites: 'Избранное',
	recent: 'Недавнее',
	tools: 'Инструменты',
	library: 'Библиотека',
}
const surfaces = {
	main: 'Страницы',
	title: 'Верхняя панель',
	sidebar: 'Боковые панели',
	dialog: 'Диалоги',
	menu: 'Меню',
	splash: 'Заставка',
}
const surface = ref<ThemeSurface>('main')
const layoutName = ref('')
const selectedLayout = ref('')
const dragging = ref<Panel>()
const instances = ref<GameInstance[]>([])
const selected = ref('')
const error = ref('')
const look = computed(() => customization.looks[selected.value])
const appearance = useLauncherAppearance()
const changingBackground = ref(false)
const hasAnimatedBackground = ref(false)
watch(() => [selected.value, instanceMediaRevision(selected.value)] as const, async ([id], _, onCleanup) => {
	hasAnimatedBackground.value = false
	if (!id) return
	let cancelled = false
	onCleanup(() => { cancelled = true })
	const asset = await readInstanceMedia(id).catch(() => undefined)
	if (!cancelled) hasAnimatedBackground.value = Boolean(asset)
})

async function resetBackground() {
	const id = selected.value
	const instance = look.value
	if (!instance) return
	changingBackground.value = true
	error.value = ''
	try {
		await clearInstanceMedia(id)
		delete instance.background
	} catch (reason) {
		error.value = String(reason instanceof Error ? reason.message : reason)
	} finally {
		changingBackground.value = false
	}
}

onMounted(async () => {
	try {
		instances.value = await list()
	} catch {
		error.value = 'Не удалось прочитать список сборок.'
	}
})

function selectInstance() {
	if (selected.value) customization.looks[selected.value] ??= {}
}
function move(panel: Panel, target: number) {
	const order = customization.layout.order
	if (target < 0 || target >= order.length) return
	order.splice(order.indexOf(panel), 1)
	order.splice(target, 0, panel)
}
function startDrag(event: DragEvent, panel: Panel) {
	dragging.value = panel
	event.dataTransfer?.setData('text/plain', panel)
}
function dropPanel(index: number) {
	if (dragging.value) move(dragging.value, index)
	dragging.value = undefined
}
function copyLayout() {
	const { order, hidden, sidebar } = customization.layout
	return { order: [...order], hidden: [...hidden], sidebar }
}
function saveLayout() {
	const name = layoutName.value.trim()
	if (!name) return
	customization.layouts[name] = copyLayout()
	selectedLayout.value = name
	layoutName.value = ''
}
function applyLayout() {
	const layout = customization.layouts[selectedLayout.value]
	if (layout)
		customization.layout = {
			order: [...layout.order],
			hidden: [...layout.hidden],
			sidebar: layout.sidebar,
		}
}
async function loadAsset(
	event: Event,
	field:
		| 'icon'
		| 'cover'
		| 'background'
		| 'wallpaper'
		| 'splashPhoto'
		| 'sound'
		| 'fontFile'
		| 'cursor'
		| SoundEvent,
) {
	const input = event.target as HTMLInputElement
	const file = input.files?.[0]
	input.value = ''
	if (!file) return
	const window = surface.value
	const instance: InstanceLook | undefined = look.value
	const instanceId = selected.value
	if (field === 'background') changingBackground.value = true
	error.value = ''
	try {
		if (field === 'background' && isAnimatedInstanceBackground(file)) {
			await saveInstanceMedia(instanceId, file)
			return
		}
		const soundEvent = Object.hasOwn(soundEvents, field) ? (field as SoundEvent) : undefined
		const value =
			field === 'background' ||
			field === 'splashPhoto' ||
			(field === 'wallpaper' && window === 'splash')
				? await readSplashPhoto(file)
				: await readThemeFile(
						file,
						field === 'sound' || soundEvent ? 'audio' : field === 'fontFile' ? 'font' : 'image',
					)
		if (soundEvent) setThemeAsset(customization.sounds, soundEvent, value)
		else if (field === 'sound') setThemeAsset(customization, 'splashSound', value)
		else if (field === 'cursor') {
			setThemeAsset(customization, 'cursor', value)
			customization.cursorMode = 'custom'
		} else if (field === 'splashPhoto') setThemeAsset(customization.wallpapers, 'splash', value)
		else if (field === 'wallpaper') setThemeAsset(customization.wallpapers, window, value)
		else if (
			instance &&
			(field === 'icon' || field === 'cover' || field === 'background' || field === 'fontFile')
		) {
			setThemeAsset(instance, field, value)
			if (field === 'background') await clearInstanceMedia(instanceId)
		}
	} catch (reason) {
		error.value = String(reason instanceof Error ? reason.message : reason)
	} finally {
		if (field === 'background') changingBackground.value = false
	}
}
</script>

<template>
	<div class="grid gap-4">
		<section class="grid gap-2 rounded-lg bg-bg-raised p-4">
			<h3 class="m-0">Стекло и обои</h3>
			<label><input v-model="customization.glass" type="checkbox" /> Стеклянные панели</label>
			<label v-if="customization.glass"
				>Размытие {{ customization.blur }} px
				<input v-model.number="customization.blur" type="range" min="0" max="40"
			/></label>
			<div class="flex flex-wrap gap-2">
				<select v-model="surface" aria-label="Обои окна">
					<option v-for="name in themeSurfaces" :key="name" :value="name">
						{{ surfaces[name] }}
					</option>
				</select>
				<label class="btn cursor-pointer">
					Обои окна
					<input
						class="sr-only"
						type="file"
						accept="image/png,image/jpeg,image/webp"
						@change="loadAsset($event, 'wallpaper')"
					/>
				</label>
				<button
					v-if="customization.wallpapers[surface]"
					class="btn"
					type="button"
					@click="delete customization.wallpapers[surface]"
				>
					Сбросить обои
				</button>
			</div>
		</section>

		<section class="grid gap-2 rounded-lg bg-bg-raised p-4">
			<h3 class="m-0">Курсор и анимации</h3>
			<label
				><input v-model="customization.reduceBackgroundLoad" type="checkbox" /> Снижать нагрузку
				лаунчера в фоне</label
			>
			<label>
				Сезонные эффекты
				<select v-model="customization.seasonEffect">
					<option value="auto">По календарю</option>
					<option value="winter">Снег</option>
					<option value="autumn">Осенние листья</option>
					<option value="off">Выключены</option>
				</select>
			</label>
			<label>
				Курсор
				<select v-model="customization.cursorMode">
					<option
						v-for="(label, name) in cursors"
						:key="name"
						:value="name"
						:disabled="name === 'custom' && !customization.cursor"
					>
						{{ label }}
					</option>
				</select>
			</label>
			<div class="flex flex-wrap gap-2">
				<label class="btn cursor-pointer">
					Выбрать курсор
					<input
						class="sr-only"
						type="file"
						accept="image/png,image/jpeg,image/webp"
						@change="loadAsset($event, 'cursor')"
					/>
				</label>
			</div>
			<label v-if="customization.cursorMode !== 'system'">
				Размер курсора {{ customization.cursorSize }} px
				<input v-model.number="customization.cursorSize" type="range" min="16" max="48" />
			</label>
			<label>
				Анимации
				<select v-model="customization.motion">
					<option value="system">По умолчанию</option>
					<option value="fast">Быстро</option>
					<option value="slow">Плавно</option>
					<option value="off">Без анимаций</option>
				</select>
			</label>
		</section>
		<section class="grid gap-2 rounded-lg bg-bg-raised p-4">
			<h3 class="m-0">Звуковые наборы</h3>
			<label>
				Набор
				<select v-model="customization.soundPack">
					<option v-for="(label, name) in soundPacks" :key="name" :value="name">{{ label }}</option>
				</select>
			</label>
			<label
				>Громкость {{ customization.soundVolume }}%
				<input v-model.number="customization.soundVolume" type="range" min="0" max="100" />
			</label>
			<div
				v-for="(label, event) in soundEvents"
				:key="event"
				class="flex flex-wrap items-center gap-2"
			>
				<span class="grow">{{ label }}</span>
				<label class="btn cursor-pointer">
					Свой звук
					<input
						class="sr-only"
						type="file"
						accept="audio/*"
						:aria-label="label"
						@change="loadAsset($event, event)"
					/>
				</label>
				<button
					class="btn"
					type="button"
					:aria-label="`Прослушать — ${label}`"
					:disabled="!customization.sounds[event] && customization.soundPack === 'silent'"
					@click="playSoundEvent(event)"
				>
					▶
				</button>
				<button
					v-if="customization.sounds[event]"
					class="btn"
					type="button"
					@click="delete customization.sounds[event]"
				>
					Сбросить
				</button>
			</div>
		</section>
		<section class="grid gap-2 rounded-lg bg-bg-raised p-4">
			<label
				><input v-model="customization.checkMods" type="checkbox" /> Проверять моды перед
				запуском</label
			>
		</section>

		<section class="grid gap-2 rounded-lg bg-bg-raised p-4">
			<h3 class="m-0">Раскладка главной</h3>
			<div class="flex flex-wrap gap-3">
				<label v-for="(label, widget) in widgetNames" :key="widget">
					<input v-model="customization.widgets[widget]" type="checkbox" /> {{ label }}
				</label>
			</div>
			<div
				v-for="(panel, index) in customization.layout.order"
				:key="panel"
				class="flex items-center gap-2 rounded bg-surface-2 p-2"
				draggable="true"
				@dragstart="startDrag($event, panel)"
				@dragend="dragging = undefined"
				@dragover.prevent
				@drop.prevent="dropPanel(index)"
			>
				<label class="grow cursor-move">
					<input
						type="checkbox"
						:checked="!customization.layout.hidden.includes(panel)"
						@change="
							($event.target as HTMLInputElement).checked
								? (customization.layout.hidden = customization.layout.hidden.filter(
										(p) => p !== panel,
									))
								: customization.layout.hidden.push(panel)
						"
					/>
					{{ names[panel] }}
				</label>
				<button
					class="btn"
					type="button"
					:disabled="index === 0"
					:aria-label="`Выше: ${names[panel]}`"
					@click="move(panel, index - 1)"
				>
					↑
				</button>
				<button
					class="btn"
					type="button"
					:disabled="index === panels.length - 1"
					:aria-label="`Ниже: ${names[panel]}`"
					@click="move(panel, index + 1)"
				>
					↓
				</button>
			</div>
			<label
				>Ширина боковой панели {{ customization.layout.sidebar }} px
				<input v-model.number="customization.layout.sidebar" type="range" min="220" max="380"
			/></label>
			<form class="flex flex-wrap gap-2" @submit.prevent="saveLayout">
				<input v-model="layoutName" placeholder="Имя раскладки" maxlength="40" />
				<button class="btn" type="submit" :disabled="!layoutName.trim()">Сохранить</button>
			</form>
			<div v-if="Object.keys(customization.layouts).length" class="flex flex-wrap gap-2">
				<select v-model="selectedLayout" aria-label="Сохранённая раскладка">
					<option value="">Выбери раскладку</option>
					<option v-for="name in Object.keys(customization.layouts)" :key="name">{{ name }}</option>
				</select>
				<button class="btn" type="button" :disabled="!selectedLayout" @click="applyLayout">
					Применить
				</button>
			</div>
		</section>

		<section class="grid gap-2 rounded-lg bg-bg-raised p-4">
			<h3 class="m-0">Своя тема сборки</h3>
			<select v-model="selected" aria-label="Сборка" @change="selectInstance">
				<option value="">Выбери сборку</option>
				<option v-for="instance in instances" :key="instance.id" :value="instance.id">
					{{ instance.name }}
				</option>
			</select>
			<template v-if="look">
				<div class="flex flex-wrap gap-2">
					<label class="btn cursor-pointer"
						>Свой шрифт WOFF2, OTF или TTF
						<input
							class="sr-only"
							type="file"
							accept=".woff2,.otf,.ttf"
							@change="loadAsset($event, 'fontFile')"
					/></label>
					<button v-if="look.fontFile" class="btn" type="button" @click="delete look.fontFile">
						Убрать свой шрифт
					</button>
				</div>
				<label
					>Шрифт
					<select v-model="look.font">
						<option v-for="font in profileFonts" :key="font">{{ font }}</option>
					</select></label
				>
				<label class="flex flex-wrap items-center gap-2">
					Размер шрифта {{ look.fontScale ?? 100 }}%
					<input :value="look.fontScale ?? 100" type="range" min="80" max="140" step="5" @input="look.fontScale = ($event.target as HTMLInputElement).valueAsNumber" />
				</label>
				<button v-if="look.fontScale && look.fontScale !== 100" class="btn w-fit" type="button" @click="delete look.fontScale">Обычный размер</button>
				<label>Акцент <input v-model="look.accent" type="color" /></label>
				<div class="flex flex-wrap gap-2">
					<label class="btn cursor-pointer">
						Фон сборки
						<input
							class="sr-only"
							type="file"
							accept="image/png,image/jpeg,image/webp,.gif,.mp4,.webm"
							:disabled="changingBackground"
							@change="loadAsset($event, 'background')"
						/>
					</label>
					<button v-if="look.background || hasAnimatedBackground" class="btn" type="button" :disabled="changingBackground" @click="resetBackground">
						Сбросить фон
					</button>
				</div>
				<div class="flex flex-wrap gap-2">
					<label class="btn cursor-pointer"
						>Иконка
						<input
							class="sr-only"
							type="file"
							accept="image/png,image/jpeg,image/webp"
							@change="loadAsset($event, 'icon')"
					/></label>
					<label class="btn cursor-pointer"
						>Обложка
						<input
							class="sr-only"
							type="file"
							accept="image/png,image/jpeg,image/webp"
							@change="loadAsset($event, 'cover')"
					/></label>
					<button class="btn" type="button" @click="customization.looks[selected] = {}">
						Сбросить тему сборки
					</button>
				</div>
			</template>
		</section>
		<section class="grid gap-2 rounded-lg bg-bg-raised p-4">
			<h3 class="m-0">Заставка</h3>
			<label><input v-model="customization.videoIntro" type="checkbox" /> Видео при запуске</label>
			<img
				v-if="customization.wallpapers.splash"
				:src="customization.wallpapers.splash"
				alt="Фото заставки"
				class="max-h-36 w-full rounded-lg object-cover"
			/>
			<div class="flex flex-wrap gap-2">
				<label class="btn cursor-pointer">
					Фото заставки
					<input
						class="sr-only"
						type="file"
						accept="image/png,image/jpeg,image/webp"
						@change="loadAsset($event, 'splashPhoto')"
					/>
				</label>
				<button
					v-if="customization.wallpapers.splash"
					class="btn"
					type="button"
					@click="delete customization.wallpapers.splash"
				>
					Убрать фото
				</button>
			</div>
			<label>Текст <input v-model="appearance.splashTitle" type="text" maxlength="60" /></label>
			<label
				>Минимальное время {{ customization.splashDuration / 1000 }} с
				<input
					v-model.number="customization.splashDuration"
					type="range"
					min="0"
					max="3000"
					step="100"
				/>
			</label>
			<label
				>Анимация текста
				<select v-model="customization.splashMotion">
					<option value="lift">Подъём</option>
					<option value="fade">Появление</option>
					<option value="none">Без анимации</option>
				</select>
			</label>
			<div class="flex flex-wrap gap-2">
				<label class="btn cursor-pointer"
					>Свой звук
					<input class="sr-only" type="file" accept="audio/*" @change="loadAsset($event, 'sound')"
				/></label>
				<button class="btn" type="button" @click="customization.splashSound = headSound">
					Голос WEAK_L
				</button>
				<button
					v-if="customization.splashSound"
					class="btn"
					type="button"
					@click="playLauncherSound(customization.splashSound)"
				>
					Прослушать
				</button>
				<button
					v-if="customization.splashSound"
					class="btn"
					type="button"
					@click="customization.splashSound = ''"
				>
					Без звука
				</button>
			</div>
		</section>
		<p v-if="error" class="m-0 text-red" role="alert">{{ error }}</p>
	</div>
</template>
