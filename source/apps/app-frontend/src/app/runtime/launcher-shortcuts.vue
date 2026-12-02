<script setup lang="ts">
import { injectNotificationManager } from '@modrinth/ui'
import { useQueryClient } from '@tanstack/vue-query'
import { onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'

import { useLibraryLaunch } from '@/features/library/launcher-library-actions'
import { launcherLibrary, searchRequest } from '@/features/library/launcher-library-state'
import { showInstanceInFolder } from '@/helpers/utils.js'
import { instanceListQueryOptions } from '@/pages/instance/query-options'

const queryClient = useQueryClient()
const router = useRouter()
const launch = useLibraryLaunch()
const { addNotification, handleError } = injectNotificationManager()

type Shortcut = 'search' | 'play' | 'folder'

function getShortcut(event: KeyboardEvent): Shortcut | undefined {
	if (!event.ctrlKey || event.altKey || event.metaKey || event.repeat || event.defaultPrevented)
		return
	const key = event.code
	if (!event.shiftKey && (key === 'KeyF' || event.key.toLowerCase() === 'f')) {
		return 'search'
	}
	if (!event.shiftKey) return
	const openFolder = key === 'KeyO' || event.key.toLowerCase() === 'o'
	const playLast = key === 'Enter' || key === 'NumpadEnter' || event.key === 'Enter'
	if (openFolder) return 'folder'
	if (playLast) return 'play'
}

async function runShortcut(shortcut: Shortcut) {
	const focus = document.activeElement
	if (focus?.closest('[role="dialog"]')) return
	if (shortcut === 'search') {
		launcherLibrary.compact = true
		await router.push('/')
		searchRequest.value++
		return
	}
	if (focus?.closest('input,textarea,select,[contenteditable="true"]')) return
	const instances = await queryClient.fetchQuery(instanceListQueryOptions())
	const snapshotIds = new Set(launcherLibrary.snapshots.map((snapshot) => snapshot.id))
	const last = instances
		.filter(
			(instance) =>
				instance.last_played && !instance.launch_blocked && !snapshotIds.has(instance.id),
		)
		.sort((a, b) => new Date(b.last_played!).getTime() - new Date(a.last_played!).getTime())[0]
	if (!last) {
		addNotification({ type: 'info', title: 'Нет недавно запущенных сборок' })
		return
	}
	if (shortcut === 'folder') await showInstanceInFolder(last.id)
	else await launch(last)
}

function keyListener(event: KeyboardEvent) {
	const shortcut = getShortcut(event)
	if (!shortcut) return
	event.preventDefault()
	void runShortcut(shortcut).catch((error) => handleError(error as Error))
}

function nativeListener(event: Event) {
	const shortcut = (event as CustomEvent<Shortcut>).detail
	if (shortcut === 'search' || shortcut === 'play' || shortcut === 'folder') {
		void runShortcut(shortcut).catch((error) => handleError(error as Error))
	}
}

onMounted(() => {
	window.addEventListener('keydown', keyListener, true)
	window.addEventListener('vochdemo-shortcut', nativeListener)
})
onUnmounted(() => {
	window.removeEventListener('keydown', keyListener, true)
	window.removeEventListener('vochdemo-shortcut', nativeListener)
})
</script>

<template></template>
