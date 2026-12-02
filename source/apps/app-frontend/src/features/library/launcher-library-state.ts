import { reactive, ref, watch } from 'vue'

import type { LaunchPreset } from '@/helpers/instance'

import type { PerformanceChanges } from './game-performance'

export type PresetName = 'FPS' | 'Запись' | 'Шейдеры'
export type SavedSnapshot = {
	id: string
	sourceId: string
	jobId: string
	name: string
	state: 'pending' | 'ready' | 'failed'
}

const storageKey = 'vochdemo-library'
const defaults = {
	FPS: { memory_mb: 3072, java_args: ['-XX:+UseG1GC', '-XX:MaxGCPauseMillis=80'] },
	Запись: { memory_mb: 4096, java_args: ['-XX:+UseG1GC', '-XX:MaxGCPauseMillis=150'] },
	Шейдеры: { memory_mb: 6144, java_args: ['-XX:+UseG1GC', '-XX:MaxGCPauseMillis=200'] },
} satisfies Record<PresetName, LaunchPreset>

export const presetNames = Object.keys(defaults) as PresetName[]

type LibraryState = {
	compact: boolean
	tags: Record<string, string[]>
	presets: Record<string, Partial<Record<PresetName, LaunchPreset>>>
	snapshots: SavedSnapshot[]
	performanceBackups: Record<string, PerformanceChanges>
}

const empty: LibraryState = {
	compact: false,
	tags: {},
	presets: {},
	snapshots: [],
	performanceBackups: {},
}

function readState(): LibraryState {
	try {
		const value = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
		return { ...empty, ...value }
	} catch {
		return { ...empty }
	}
}

export const launcherLibrary = reactive(readState())
export const searchRequest = ref(0)

export function saveLibraryState() {
	localStorage.setItem(storageKey, JSON.stringify(launcherLibrary))
}

watch(launcherLibrary, saveLibraryState)

export function getPreset(instanceId: string, name: PresetName): LaunchPreset {
	return launcherLibrary.presets[instanceId]?.[name] ?? defaults[name]
}

export function setPreset(instanceId: string, name: PresetName, preset: LaunchPreset) {
	launcherLibrary.presets[instanceId] ??= {}
	launcherLibrary.presets[instanceId][name] = preset
}
