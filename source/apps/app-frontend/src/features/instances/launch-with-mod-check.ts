import type { Labrinth } from '@modrinth/api-client'

import { customization, playSoundEvent } from '@/features/settings/display/launcher-customization'
import { get_version_many } from '@/helpers/cache.js'
import { get, get_projects } from '@/platform/app-lib/instances/commands'
import { confirmModWarnings } from '@/platform/dialogs'

const cacheMode = 'stale_while_revalidate_skip_offline'
const checking = new Set<string>()

async function findModWarnings(instanceId: string) {
	const instance = await get(instanceId)
	if (!instance || instance.launch_blocked) return []

	const files = Object.entries(await get_projects(instanceId, cacheMode))
		.filter(
			([path, file]) =>
				file.enabled &&
				(file.project_type === 'mod' || path.replaceAll('\\', '/').startsWith('mods/')),
		)
		.map(([path, file]) => ({
			name: file.file_name ?? path.split(/[\\/]/).at(-1) ?? path,
			metadata: file.metadata,
		}))
	const versionIds = new Set(
		files.flatMap((file) => (file.metadata ? [file.metadata.version_id] : [])),
	)
	if (!versionIds.size && instance.loader !== 'vanilla') return []
	const projectIds = new Set(
		files.flatMap((file) => (file.metadata ? [file.metadata.project_id] : [])),
	)
	const names = new Set(files.map((file) => file.name))
	const versions: Labrinth.Versions.v2.Version[] = versionIds.size
		? await get_version_many([...versionIds], cacheMode)
		: []
	const byId = new Map(versions.map((version) => [version.id, version]))
	const warnings = new Set<string>()
	for (const file of files) {
		if (instance.loader === 'vanilla') {
			warnings.add(`${file.name} — нужен загрузчик модов`)
			continue
		}
		const version = byId.get(file.metadata?.version_id ?? '')
		if (!version) continue
		if (version.game_versions.length && !version.game_versions.includes(instance.game_version))
			warnings.add(`${file.name} — несовместим с Minecraft ${instance.game_version}`)
		const compatibleLoaders = instance.loader === 'quilt' ? ['quilt', 'fabric'] : [instance.loader]
		if (
			version.loaders.length &&
			!version.loaders.some((loader) => compatibleLoaders.includes(loader))
		)
			warnings.add(`${file.name} — несовместим с ${instance.loader}`)
		for (const dependency of version.dependencies) {
			if (dependency.dependency_type !== 'required') continue
			const requiredVersion = 'version_id' in dependency ? dependency.version_id : undefined
			if (dependency.file_name && names.has(dependency.file_name) && !requiredVersion) continue
			const installed = requiredVersion
				? versionIds.has(requiredVersion)
				: dependency.project_id && projectIds.has(dependency.project_id)
			const target = dependency.file_name || dependency.project_id || requiredVersion
			if (!installed && target) warnings.add(`${file.name} — нужна зависимость ${target}`)
		}
	}
	return [...warnings]
}

export async function launchWithModCheck<T>(instanceId: string, launch: () => Promise<T>) {
	if (checking.has(instanceId)) return
	checking.add(instanceId)
	try {
		if (customization.checkMods) {
			let timer: ReturnType<typeof setTimeout> | undefined
			const deadline = new Promise<string[]>((resolve) => {
				timer = setTimeout(() => resolve([]), 2500)
			})
			const warnings = await Promise.race([findModWarnings(instanceId), deadline]).catch(() => [])
			clearTimeout(timer)
			if (warnings.length) {
				const summary = warnings.slice(0, 8).join('\n')
				const more = warnings.length > 8 ? `\nЕщё предупреждений — ${warnings.length - 8}` : ''
				if (!(await confirmModWarnings(`Возможные проблемы с модами\n\n${summary}${more}`))) return
			}
		}
		return await launch()
	} catch (error) {
		playSoundEvent('error')
		throw error
	} finally {
		checking.delete(instanceId)
	}
}
