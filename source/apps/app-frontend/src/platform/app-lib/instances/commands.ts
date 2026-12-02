import { invoke } from '@tauri-apps/api/core'

import type { CacheBehaviour, ContentFile, GameInstance } from '@/helpers/types'

export function get(instanceId: string): Promise<GameInstance | null> {
	return invoke('plugin:instance|instance_get', { instanceId })
}

export function get_projects(
	instanceId: string,
	cacheBehaviour?: CacheBehaviour,
): Promise<Record<string, ContentFile>> {
	return invoke('plugin:instance|instance_get_projects', { instanceId, cacheBehaviour })
}

export async function readGameOptions(instanceId: string): Promise<string> {
	const bytes = await invoke<number[]>('plugin:files|file_read', {
		instanceId,
		path: 'options.txt',
	})
	return new TextDecoder().decode(Uint8Array.from(bytes))
}

export async function writeGameOptions(instanceId: string, text: string): Promise<void> {
	await invoke('plugin:files|file_write', {
		instanceId,
		path: 'options.txt',
		bytes: Array.from(new TextEncoder().encode(text)),
		createOnly: false,
	})
}

export type LinkedModpackContentCounts = Partial<
	Record<'mod' | 'datapack' | 'resourcepack' | 'shaderpack', number>
>

export function getRecommendedJavaVersion(instanceId: string): Promise<number> {
	return invoke('plugin:instance|instance_get_recommended_java_version', { instanceId })
}

export function getLinkedModpackContentCounts(
	instanceId: string,
): Promise<LinkedModpackContentCounts> {
	return invoke('plugin:instance|instance_get_linked_modpack_content_counts', { instanceId })
}
