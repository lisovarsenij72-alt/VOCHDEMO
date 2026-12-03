import { invoke } from '@tauri-apps/api/core'

export type OfflineFriendStatus = { state: 'launcher' } | { state: 'playing'; instance: string }

export function configureOfflinePresence(keys: string[]) {
	return invoke<void>('offline_presence_configure', { keys })
}

export function readOfflinePresence(keys: string[]) {
	return invoke<Record<string, OfflineFriendStatus>>('offline_presence_read', { keys })
}
