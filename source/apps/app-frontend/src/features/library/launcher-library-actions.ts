import { injectNotificationManager } from '@modrinth/ui'

import { handleSevereError } from '@/composables/use-error.js'
import { injectInstanceLaunchState } from '@/features/instances/launch-state'
import { get_projects, type LaunchPreset, run } from '@/helpers/instance'
import { get_logs, get_output_by_filename } from '@/helpers/logs'
import { get_by_instance_id } from '@/helpers/process'
import type { ContentFile, GameInstance } from '@/helpers/types'
import { readGameOptions } from '@/platform/app-lib/instances/commands'

export function useLibraryLaunch() {
	const state = injectInstanceLaunchState()
	const { addNotification } = injectNotificationManager()
	return async (instance: GameInstance, preset?: LaunchPreset) => {
		if (instance.launch_blocked || instance.install_stage.includes('installing')) return
		await state.run(instance.id, async () => {
			try {
				if ((await get_by_instance_id(instance.id)).length > 0) {
					addNotification({ type: 'warning', title: 'Сборка уже запущена' })
					return
				}
				await run(instance.id, null, preset)
			} catch (error) {
				await handleSevereError(error, { instanceId: instance.id })
			}
		})
	}
}

type IndexedFile = ContentFile & { hash?: string; project_type?: string; file_name?: string }

function indexMods(items: Record<string, IndexedFile>) {
	const mods = new Map<string, { file: string; version: string; enabled: boolean }>()
	for (const [file, item] of Object.entries(items)) {
		if (
			item.project_type
				? item.project_type !== 'mod'
				: !file.replaceAll('\\', '/').startsWith('mods/')
		)
			continue
		const version = item.hash ?? item.metadata?.version_id ?? file
		const project = item.metadata?.project_id
		const base = project ?? file.replace(/\.disabled$/, '')
		let key = base
		if (mods.has(key)) key = `${base}:${file}`
		mods.set(key, { file: item.file_name ?? file, version, enabled: item.enabled })
	}
	return mods
}

export async function compareInstances(left: GameInstance, right: GameInstance) {
	const [leftFiles, rightFiles, leftOptions, rightOptions] = await Promise.all([
		get_projects(left.id, 'stale_while_revalidate_skip_offline'),
		get_projects(right.id, 'stale_while_revalidate_skip_offline'),
		readGameOptions(left.id).catch(() => ''),
		readGameOptions(right.id).catch(() => ''),
	])
	const a = indexMods(leftFiles)
	const b = indexMods(rightFiles)
	const mods = [...new Set([...a.keys(), ...b.keys()])].sort().flatMap((key) => {
		const before = a.get(key)
		const after = b.get(key)
		if (before?.version === after?.version && before?.enabled === after?.enabled) return []
		const describe = (item: typeof before) =>
			item ? `${item.file.split('/').at(-1)}${item.enabled ? '' : ' (отключён)'}` : '—'
		return [{ label: key, left: describe(before), right: describe(after) }]
	})
	const settings = [
		['Minecraft', left.game_version, right.game_version],
		['Загрузчик', [left.loader, left.loader_version], [right.loader, right.loader_version]],
		['Память', left.memory?.maximum, right.memory?.maximum],
		['Java', left.java_path, right.java_path],
		['Аргументы JVM', left.extra_launch_args, right.extra_launch_args],
		['Разрешение', left.game_resolution, right.game_resolution],
		['Полноэкранный режим', left.force_fullscreen, right.force_fullscreen],
	].flatMap(([label, a, b]) =>
		JSON.stringify(a) === JSON.stringify(b)
			? []
			: [
					{
						label: String(label),
						left: a == null ? 'По умолчанию' : String(a),
						right: b == null ? 'По умолчанию' : String(b),
					},
				],
	)
	const parseOptions = (options: string) => {
		const result = new Map<string, string>()
		for (const line of options.split(/\r?\n/)) {
			const separator = line.indexOf(':')
			if (separator > 0) result.set(line.slice(0, separator), line.slice(separator + 1))
		}
		return result
	}
	const optionsA = parseOptions(leftOptions)
	const optionsB = parseOptions(rightOptions)
	const gameOptions = [...new Set([...optionsA.keys(), ...optionsB.keys()])]
		.sort()
		.flatMap((label) => {
			const a = optionsA.get(label)
			const b = optionsB.get(label)
			return a === b ? [] : [{ label, left: a ?? '—', right: b ?? '—' }]
		})
	return { mods, settings, gameOptions }
}

const logClues = [
	{
		pattern:
			/UnsupportedClassVersionError|class file version|requires java\s+\d+|Java version .{0,80}(?:required|too old)/i,
		hint: 'Версия Java не подходит. Проверь требуемую версию Java для Minecraft и загрузчика.',
	},
	{
		pattern: /OutOfMemoryError|Could not reserve enough space|Java heap space/i,
		hint: 'Проблема с памятью JVM. Сверь лимит памяти сборки с доступной ОЗУ.',
	},
	{
		pattern:
			/Missing (?:mandatory |required )?dependenc|ModResolutionException|requires (?:version )?.{1,100}(?:which is missing|not installed)|NoClassDefFoundError/i,
		hint: 'Возможна отсутствующая или несовместимая зависимость. Проверь мод и требуемую версию в строке ниже.',
	},
	{
		pattern:
			/MixinApplyError|MixinTransformerError|InvalidMixinException|DuplicateModsFoundException|Duplicate mod/i,
		hint: 'Возможен конфликт или дубликат модов. Проверь названия модов и mixin в журнале.',
	},
]

export async function diagnoseInstance(instanceId: string) {
	const logs = (await get_logs(instanceId, true)) as Array<{ filename: string; log_type: string }>
	const latest = logs.find(
		(log) =>
			log.log_type === 'CrashReport' || /(?:\.log(?:\.gz)?|launcher_log\.txt)$/i.test(log.filename),
	)
	const filename = latest?.filename ?? 'latest.log'
	const output = latest ? await get_output_by_filename(instanceId, latest.log_type, filename) : ''
	const lines = String(output).slice(-600_000).split(/\r?\n/)
	const findings = logClues.flatMap(({ pattern, hint }) => {
		const line = lines.findLast((line) => pattern.test(line))
		return line ? [{ hint, line: line.slice(0, 420) }] : []
	})
	return { filename, findings, hasLog: lines.some((line) => line.length > 0) }
}
