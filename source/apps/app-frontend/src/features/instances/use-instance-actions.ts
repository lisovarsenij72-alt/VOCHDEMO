import { injectNotificationManager } from '@modrinth/ui'
import { computed, type MaybeRefOrGetter, onMounted, ref, toValue } from 'vue'
import { useRouter } from 'vue-router'

import { useAppEvent } from '@/composables/use-app-event'
import { handleSevereError } from '@/composables/use-error.js'
import { kill, run } from '@/helpers/instance'
import { get_all } from '@/helpers/process'
import type { GameInstance } from '@/helpers/types'
import { showInstanceInFolder } from '@/helpers/utils.js'

import { injectInstanceLaunchState } from './launch-state'

type ProcessEvent = 'installing' | 'launched' | 'finished'

let runningInstancesRequest: Promise<Set<string>> | null = null

function getRunningInstances() {
	runningInstancesRequest ??= get_all()
		.then(
			(processes: Array<{ instance_id: string }>) =>
				new Set(processes.map(({ instance_id }) => instance_id)),
		)
		.finally(() => {
			runningInstancesRequest = null
		})
	return runningInstancesRequest
}

export type InstanceCard = {
	instance: GameInstance
	playing: boolean
	play: (event: MouseEvent | null) => Promise<void>
	stop: (event: MouseEvent | null) => Promise<void>
	addContent: () => Promise<void>
	seeInstance: () => Promise<void>
	openFolder: () => Promise<void>
}

export function useInstanceActions(
	instanceSource: MaybeRefOrGetter<GameInstance>,
	options: { beforeNavigate?: () => boolean } = {},
) {
	const { handleError } = injectNotificationManager()
	const launchState = injectInstanceLaunchState()
	const router = useRouter()
	const instance = computed(() => toValue(instanceSource))

	const playing = ref(false)
	const loading = ref(false)
	const currentEvent = ref<ProcessEvent | null>(null)
	let processRevision = 0
	const modLoading = computed(
		() =>
			loading.value ||
			currentEvent.value === 'installing' ||
			(currentEvent.value === 'launched' && !playing.value),
	)
	const installing = computed(() => instance.value.install_stage.includes('installing'))

	const navigate = async (to: Parameters<typeof router.push>[0]) => {
		if (options.beforeNavigate && !options.beforeNavigate()) return
		await router.push(to)
	}

	const checkProcess = async () => {
		const revision = processRevision
		const id = instance.value.id
		const runningInstances = await getRunningInstances().catch(handleError)
		if (runningInstances && revision === processRevision && id === instance.value.id) {
			playing.value = runningInstances.has(id)
		}
	}

	const play = async (event: MouseEvent | null) => {
		event?.stopPropagation()
		if (instance.value.launch_blocked || installing.value || modLoading.value) return
		const id = instance.value.id
		await launchState.run(id, async () => {
			loading.value = true
			try {
				await run(id).catch((err) => handleSevereError(err, { instanceId: id }))
			} finally {
				loading.value = false
			}
		})
	}

	const stop = async (event: MouseEvent | null) => {
		event?.stopPropagation()
		playing.value = false

		await kill(instance.value.id).catch(handleError)
	}

	const seeInstance = async () => {
		if (installing.value) return
		await navigate(`/instance/${encodeURIComponent(instance.value.id)}`)
	}

	const openFolder = async () => {
		await showInstanceInFolder(instance.value.id)
	}

	const addContent = async () => {
		if (instance.value.content_locked || installing.value || modLoading.value) return
		await navigate({
			path: `/browse/${instance.value.loader === 'vanilla' ? 'datapack' : 'mod'}`,
			query: { i: instance.value.id },
		})
	}

	useAppEvent('process', (event) => {
		if (event.instance_id === instance.value.id) {
			processRevision++
			currentEvent.value = event.event
			playing.value = event.event === 'launched'
		}
	})

	onMounted(() => {
		void checkProcess()
	})

	const card = computed<InstanceCard>(() => ({
		instance: instance.value,
		playing: playing.value,
		play,
		stop,
		addContent,
		seeInstance,
		openFolder,
	}))

	return {
		playing,
		loading,
		modLoading,
		installing,
		checkProcess,
		play,
		stop,
		seeInstance,
		openFolder,
		addContent,
		card,
	}
}
