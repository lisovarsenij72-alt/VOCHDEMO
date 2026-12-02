<script setup lang="ts">
import { injectNotificationManager } from '@modrinth/ui'
import { useQueryClient } from '@tanstack/vue-query'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import { useAppEvent } from '@/composables/use-app-event'
import { get as getInstance } from '@/helpers/instance'
import { FAVORITES_GROUP_ID, set_group_memberships } from '@/helpers/instance-groups'
import {
	install_duplicate_instance,
	install_job_get,
	type InstallJobSnapshot,
} from '@/helpers/install'
import type { GameInstance } from '@/helpers/types'
import { showInstanceInFolder } from '@/helpers/utils.js'
import { instanceKeys } from '@/pages/instance/query-options'

import { compareInstances, diagnoseInstance, useLibraryLaunch } from './launcher-library-actions'
import GamePerformancePanel from './game-performance-panel.vue'
import {
	getPreset,
	launcherLibrary,
	type PresetName,
	presetNames,
	searchRequest,
	setPreset,
} from './launcher-library-state'

const props = defineProps<{ instances: GameInstance[] }>()
const { addNotification, handleError } = injectNotificationManager()
const queryClient = useQueryClient()
const launch = useLibraryLaunch()
const search = ref('')
const searchInput = ref<HTMLInputElement>()
const tagFilter = ref('')
const selectedId = ref('')
const comparedId = ref('')
const tool = ref<'compare' | 'diagnose' | 'presets' | 'performance' | 'snapshots' | 'tags' | null>(
	null,
)
const busy = ref(false)
const comparison = ref<Awaited<ReturnType<typeof compareInstances>>>()
const diagnosis = ref<Awaited<ReturnType<typeof diagnoseInstance>>>()
const tagDraft = ref('')
const presetName = ref<PresetName>('FPS')
const memory = ref(3072)
const args = ref('')
const presetError = ref('')
const selected = computed(() =>
	props.instances.find((instance) => instance.id === selectedId.value),
)
const snapshots = computed(() =>
	launcherLibrary.snapshots.filter((snapshot) => snapshot.sourceId === selectedId.value),
)

const tagsFor = (id: string) => launcherLibrary.tags[id] ?? []
const isPinned = (instance: GameInstance) => instance.group_ids.includes(FAVORITES_GROUP_ID)
const allTags = computed(() =>
	[...new Set(props.instances.flatMap((instance) => tagsFor(instance.id)))].sort(),
)
const visibleInstances = computed(() => {
	const term = search.value.trim().toLocaleLowerCase()
	return props.instances
		.filter(
			(instance) =>
				(!tagFilter.value || tagsFor(instance.id).includes(tagFilter.value)) &&
				(!term ||
					[instance.name, instance.loader, instance.game_version, ...tagsFor(instance.id)].some(
						(value) => value.toLocaleLowerCase().includes(term),
					)),
		)
		.sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)) || a.name.localeCompare(b.name))
})

function choose(instance: GameInstance) {
	selectedId.value = instance.id
	tool.value = 'performance'
}

async function togglePin(instance: GameInstance) {
	const groups = isPinned(instance)
		? instance.group_ids.filter((id) => id !== FAVORITES_GROUP_ID)
		: [...instance.group_ids, FAVORITES_GROUP_ID]
	await set_group_memberships([{ instance_id: instance.id, group_ids: groups }])
	await queryClient.invalidateQueries({ queryKey: instanceKeys.list() })
}

function saveTags() {
	if (!selected.value) return
	launcherLibrary.tags[selected.value.id] = [
		...new Set(
			tagDraft.value
				.split(',')
				.map((tag) => tag.trim().slice(0, 40))
				.filter(Boolean),
		),
	].slice(0, 20)
}

function focusSearch() {
	void nextTick(() => searchInput.value?.focus())
}

watch(searchRequest, focusSearch)
onMounted(() => {
	if (searchRequest.value) focusSearch()
	for (const snapshot of launcherLibrary.snapshots) {
		if (snapshot.state === 'pending')
			void install_job_get(snapshot.jobId)
				.then(updateSnapshot)
				.catch(async () => {
					const instance = await getInstance(snapshot.id).catch(() => null)
					snapshot.state = instance?.install_stage === 'installed' ? 'ready' : 'failed'
				})
	}
})

watch(
	() => props.instances,
	(instances) => {
		if (!instances.some((item) => item.id === selectedId.value))
			selectedId.value = instances[0]?.id ?? ''
	},
	{ immediate: true },
)

watch(
	[selectedId, presetName],
	([id, name]) => {
		const preset = getPreset(id, name)
		memory.value = preset.memory_mb
		args.value = preset.java_args.join('\n')
		presetError.value = ''
	},
	{ immediate: true },
)

watch(
	selectedId,
	(id) => {
		if (comparedId.value === id) comparedId.value = ''
		tagDraft.value = tagsFor(id).join(', ')
		comparison.value = undefined
		diagnosis.value = undefined
	},
	{ immediate: true },
)
watch(comparedId, () => {
	comparison.value = undefined
})

function saveLaunchPreset() {
	const javaArgs = args.value
		.split('\n')
		.map((arg) => arg.trim())
		.filter(Boolean)
	if (
		!Number.isInteger(memory.value) ||
		memory.value < 512 ||
		javaArgs.some((arg) => /^-Xmx/i.test(arg))
	) {
		presetError.value =
			'Укажи память от 512 МиБ. Для максимальной памяти используй поле ОЗУ вместо -Xmx.'
		return null
	}
	const preset = { memory_mb: memory.value, java_args: javaArgs }
	setPreset(selectedId.value, presetName.value, preset)
	presetError.value = ''
	return preset
}

function updateSnapshot(job: InstallJobSnapshot) {
	const record = launcherLibrary.snapshots.find((snapshot) => snapshot.jobId === job.job_id)
	if (!record || record.state !== 'pending') return
	if (job.status === 'succeeded') record.state = 'ready'
	else if (!['queued', 'running'].includes(job.status)) record.state = 'failed'
}

useAppEvent('install_job', updateSnapshot)

async function perform(action: () => Promise<void>) {
	if (busy.value) return
	busy.value = true
	try {
		await action()
	} catch (error) {
		handleError(error as Error)
	} finally {
		busy.value = false
	}
}

async function createSnapshot(instance: GameInstance) {
	const date = new Intl.DateTimeFormat('ru', {
		dateStyle: 'short',
		timeStyle: 'medium',
	})
		.format(new Date())
		.replaceAll(':', '-')
	const name = `${instance.name} · снимок ${date}`
	const job = await install_duplicate_instance(instance.id, name)
	if (!job.instance_id) throw new Error('В задаче копирования нет сборки')
	launcherLibrary.snapshots.unshift({
		id: job.instance_id,
		sourceId: instance.id,
		jobId: job.job_id,
		name,
		state: 'pending',
	})
	updateSnapshot(job)
	void install_job_get(job.job_id)
		.then(updateSnapshot)
		.catch(() => undefined)
	const savedPreset = launcherLibrary.presets[instance.id]
	if (savedPreset)
		launcherLibrary.presets[job.instance_id] = JSON.parse(JSON.stringify(savedPreset))
	await queryClient.invalidateQueries({ queryKey: instanceKeys.list() })
}

async function restoreSnapshot(id: string, originalName: string) {
	const job = await install_duplicate_instance(id, `${originalName} · восстановлено`)
	const presets = launcherLibrary.presets[id]
	if (job.instance_id && presets)
		launcherLibrary.presets[job.instance_id] = JSON.parse(JSON.stringify(presets))
	addNotification({
		type: 'info',
		title: 'Восстановление запущено',
		text: 'Новая сборка появится в библиотеке после копирования.',
	})
}

function showComparison() {
	const left = selected.value
	const right = props.instances.find((instance) => instance.id === comparedId.value)
	if (!left || !right) return
	void perform(async () => {
		const result = await compareInstances(left, right)
		if (selectedId.value === left.id && comparedId.value === right.id) comparison.value = result
	})
}

function showDiagnosis() {
	const id = selectedId.value
	void perform(async () => {
		const result = await diagnoseInstance(id)
		if (selectedId.value === id) diagnosis.value = result
	})
}
</script>

<template>
	<section class="vochdemo-library grid gap-3">
		<div class="flex flex-wrap items-center gap-2">
			<button
				class="btn"
				type="button"
				:aria-pressed="launcherLibrary.compact"
				@click="launcherLibrary.compact = !launcherLibrary.compact"
			>
				{{ launcherLibrary.compact ? 'Карточки сборок' : 'Компактный список' }}
			</button>
			<button
				v-if="instances.length"
				class="btn"
				type="button"
				:aria-expanded="!!tool"
				@click="tool = tool ? null : 'presets'"
			>
				Инструменты сборок
			</button>
		</div>

		<div v-if="launcherLibrary.compact" class="grid gap-2 rounded-lg bg-bg-raised p-3">
			<div class="flex flex-wrap gap-2">
				<input
					ref="searchInput"
					v-model="search"
					type="search"
					aria-label="Поиск сборок"
					placeholder="Поиск сборок и тегов"
					class="grow"
				/>
				<select v-model="tagFilter" aria-label="Фильтр по тегу">
					<option value="">Все теги</option>
					<option v-for="tag in allTags" :key="tag">{{ tag }}</option>
				</select>
			</div>
			<p v-if="!visibleInstances.length" class="m-0 p-2">Сборки не найдены.</p>
			<ul v-else class="m-0 grid list-none gap-1 p-0">
				<li
					v-for="instance in visibleInstances"
					:key="instance.id"
					class="flex flex-wrap items-center gap-2 rounded-md bg-surface-2 px-2 py-1"
				>
					<button
						class="btn"
						type="button"
						:disabled="busy"
						:aria-label="`Закрепить ${instance.name}`"
						:aria-pressed="isPinned(instance)"
						@click="perform(() => togglePin(instance))"
					>
						{{ isPinned(instance) ? '★' : '☆' }}
					</button>
					<RouterLink
						class="min-w-24 grow truncate font-semibold"
						:to="`/instance/${encodeURIComponent(instance.id)}`"
						>{{ instance.name }}</RouterLink
					>
					<span class="text-sm">{{ instance.loader }} {{ instance.game_version }}</span>
					<span
						v-for="tag in tagsFor(instance.id)"
						:key="tag"
						class="rounded bg-surface-4 px-2 text-sm"
						>{{ tag }}</span
					>
					<button
						class="btn"
						type="button"
						:disabled="instance.launch_blocked || instance.install_stage.includes('installing')"
						@click="launch(instance)"
					>
						Играть
					</button>
					<button
						class="btn"
						type="button"
						@click="perform(() => showInstanceInFolder(instance.id))"
					>
						Папка
					</button>
					<button
						class="btn"
						type="button"
						:disabled="
							busy || instance.launch_blocked || instance.install_stage.includes('installing')
						"
						@click="
							perform(async () => {
								await install_duplicate_instance(instance.id)
							})
						"
					>
						Копия
					</button>
					<button class="btn" type="button" @click="choose(instance)">Инструменты</button>
				</li>
			</ul>
		</div>

		<section v-if="tool && selected" class="grid gap-3 rounded-lg bg-bg-raised p-4">
			<label class="flex flex-wrap items-center gap-2">
				Сборка
				<select v-model="selectedId">
					<option v-for="instance in instances" :key="instance.id" :value="instance.id">
						{{ instance.name }}
					</option>
				</select>
			</label>
			<div class="flex flex-wrap gap-2">
				<button
					class="btn"
					type="button"
					:aria-pressed="tool === 'performance'"
					@click="tool = 'performance'"
				>
					Производительность
				</button>
				<button
					class="btn"
					type="button"
					:aria-pressed="tool === 'presets'"
					@click="tool = 'presets'"
				>
					Профили запуска
				</button>
				<button
					class="btn"
					type="button"
					:aria-pressed="tool === 'snapshots'"
					@click="tool = 'snapshots'"
				>
					Снимки
				</button>
				<button
					class="btn"
					type="button"
					:aria-pressed="tool === 'compare'"
					@click="tool = 'compare'"
				>
					Сравнение
				</button>
				<button
					class="btn"
					type="button"
					:aria-pressed="tool === 'diagnose'"
					@click="tool = 'diagnose'"
				>
					Диагностика
				</button>
				<button class="btn" type="button" :aria-pressed="tool === 'tags'" @click="tool = 'tags'">
					Теги
				</button>
			</div>
			<GamePerformancePanel v-if="tool === 'performance'" :instance="selected" />
			<form v-else-if="tool === 'presets'" class="grid gap-2" @submit.prevent="saveLaunchPreset">
				<div class="flex flex-wrap items-center gap-3">
					<label class="flex items-center gap-2"
						>Профиль
						<select v-model="presetName">
							<option v-for="name in presetNames" :key="name">{{ name }}</option>
						</select></label
					>
					<label class="flex items-center gap-2"
						>ОЗУ, МиБ
						<input v-model.number="memory" class="w-24" type="number" min="512" step="1" required
					/></label>
				</div>
				<label class="grid gap-1"
					>Аргументы JVM, по одному на строку<textarea v-model="args" rows="3" />
				</label>
				<p v-if="presetError" class="m-0 text-red" role="alert">{{ presetError }}</p>
				<div class="flex flex-wrap gap-2">
					<button class="btn" type="submit">Сохранить профиль</button>
					<button
						class="btn"
						type="button"
						:disabled="selected.launch_blocked || selected.install_stage.includes('installing')"
						@click="
							() => {
								const preset = saveLaunchPreset()
								if (preset && selected) void launch(selected, preset)
							}
						"
					>
						Запустить с профилем
					</button>
				</div>
			</form>
			<div v-else-if="tool === 'snapshots'" class="grid gap-2">
				<p class="m-0">
					Снимок сохраняет файлы, миры и параметры сборки. Восстановление создаёт отдельную сборку.
				</p>
				<button
					class="btn w-fit"
					type="button"
					:disabled="
						busy || selected.launch_blocked || selected.install_stage.includes('installing')
					"
					@click="perform(() => createSnapshot(selected!))"
				>
					Создать снимок
				</button>
				<div
					v-for="snapshot in snapshots"
					:key="snapshot.jobId"
					class="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-2 p-2"
				>
					<span>{{ snapshot.name }}</span>
					<button
						v-if="snapshot.state === 'ready'"
						class="btn"
						type="button"
						:disabled="busy"
						@click="perform(() => restoreSnapshot(snapshot.id, selected!.name))"
					>
						Восстановить копию
					</button>
					<span v-else>{{
						snapshot.state === 'pending' ? 'Копируется…' : 'Снимок не создан'
					}}</span>
				</div>
			</div>
			<div v-else-if="tool === 'compare'" class="grid gap-2">
				<div class="flex flex-wrap gap-2">
					<select v-model="comparedId" aria-label="Вторая сборка">
						<option value="">Вторая сборка</option>
						<option
							v-for="instance in instances.filter((item) => item.id !== selectedId)"
							:key="instance.id"
							:value="instance.id"
						>
							{{ instance.name }}
						</option>
					</select>
					<button class="btn" type="button" :disabled="busy || !comparedId" @click="showComparison">
						Сравнить
					</button>
				</div>
				<template v-if="comparison">
					<p class="m-0" role="status">
						Различия. Моды: {{ comparison.mods.length }}. Параметры запуска:
						{{ comparison.settings.length }}. Настройки Minecraft:
						{{ comparison.gameOptions.length }}.
					</p>
					<div
						v-if="
							comparison.mods.length || comparison.settings.length || comparison.gameOptions.length
						"
						class="max-h-72 overflow-auto"
					>
						<table class="w-full table-fixed text-left">
							<thead>
								<tr>
									<th>Отличие</th>
									<th>{{ selected.name }}</th>
									<th>{{ instances.find((item) => item.id === comparedId)?.name }}</th>
								</tr>
							</thead>
							<tbody>
								<tr
									v-for="item in [
										...comparison.settings,
										...comparison.mods,
										...comparison.gameOptions,
									]"
									:key="item.label"
								>
									<td class="break-words p-1">{{ item.label }}</td>
									<td class="break-words p-1">{{ item.left }}</td>
									<td class="break-words p-1">{{ item.right }}</td>
								</tr>
							</tbody>
						</table>
					</div>
				</template>
			</div>
			<div v-else-if="tool === 'diagnose'" class="grid gap-2">
				<button class="btn w-fit" type="button" :disabled="busy" @click="showDiagnosis">
					Проверить последний журнал
				</button>
				<template v-if="diagnosis">
					<p class="m-0" role="status">
						{{
							!diagnosis.hasLog
								? 'Журнал пуст или отсутствует.'
								: diagnosis.findings.length
									? diagnosis.filename
									: `В ${diagnosis.filename} знакомых признаков сбоя нет.`
						}}
					</p>
					<div
						v-for="finding in diagnosis.findings"
						:key="finding.hint"
						class="grid gap-1 rounded-md bg-surface-2 p-2"
					>
						<span>{{ finding.hint }}</span
						><code class="break-all">{{ finding.line }}</code>
					</div>
				</template>
			</div>
			<form v-else class="flex flex-wrap items-end gap-2" @submit.prevent="saveTags">
				<label class="grid grow gap-1"
					>Теги через запятую <input v-model="tagDraft" placeholder="PvP, выживание"
				/></label>
				<button class="btn" type="submit">Сохранить теги</button>
			</form>
		</section>
		<p v-if="launcherLibrary.compact" class="m-0 text-xs text-secondary">
			Ctrl+F — поиск · Ctrl+Shift+Enter — последняя сборка · Ctrl+Shift+O — её папка
		</p>
	</section>
</template>

<style scoped>
.vochdemo-library select,
.vochdemo-library input,
.vochdemo-library textarea {
	color: var(--color-contrast);
	background: var(--surface-4);
	border: 1px solid var(--color-divider);
	border-radius: var(--radius-sm);
	padding: 0.4rem 0.55rem;
}

.vochdemo-library select {
	appearance: auto;
	max-width: 100%;
}

.vochdemo-library [aria-pressed='true'] {
	color: var(--color-brand);
	background: var(--color-brand-highlight);
}
</style>
