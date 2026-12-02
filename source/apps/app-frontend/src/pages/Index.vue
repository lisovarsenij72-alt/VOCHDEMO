<script setup lang="ts">
import { PlayIcon, PlusIcon } from '@modrinth/assets'
import {
	ContextMenu,
	defineMessages,
	injectAuth,
	injectModrinthClient,
	injectNotificationManager,
	useVIntl,
} from '@modrinth/ui'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import dayjs from 'dayjs'
import { computed, defineAsyncComponent, inject, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import LibrarySection from '@/components/ui/library/index.vue'
import { libraryScrollTop } from '@/components/ui/library/view-state'
import WelcomeScreen from '@/components/ui/WelcomeScreen.vue'
import { useAppSettings } from '@/composables/use-app-settings.ts'
import { useHiddenInstances } from '@/features/library/hidden-instances/use-hidden-instances'
import LauncherHomeWidgets from '@/features/library/launcher-home-widgets.vue'
import { launcherLibrary } from '@/features/library/launcher-library-state'
import { useLibraryLaunch } from '@/features/library/launcher-library-actions'
import { customization, type Panel } from '@/features/settings/display/launcher-customization'
import { FAVORITES_GROUP_ID } from '@/helpers/instance-groups'
import { prefetchSharedInstanceLibrary } from '@/features/library/shared-instances/queries'
import { traceStartupStep } from '@/helpers/startup-debug'
import { instanceListQueryOptions } from '@/pages/instance/query-options'
import { skipCreateInstanceOnboarding } from '@/platform/app-lib/onboarding-checklist/commands'
import { injectOnboardingChecklist } from '@/providers/onboarding-checklist'
import { useRootBreadcrumb } from '@/shared/breadcrumbs'

defineOptions({
	name: 'LibraryPage',
})

const { formatMessage } = useVIntl()
const launch = useLibraryLaunch()
const visiblePanel = (panel: Panel) => !customization.layout.hidden.includes(panel)
const panelOrder = (panel: Panel) => ({ order: customization.layout.order.indexOf(panel) })
const RecentWorldsList = defineAsyncComponent({
	loader: () => import('@/components/ui/world/RecentWorldsList.vue'),
	suspensible: false,
})
const LauncherLibrary = defineAsyncComponent({
	loader: () => import('@/features/library/launcher-library.vue'),
	suspensible: false,
})
const { handleError } = injectNotificationManager()
const { hasCreatedInstance, isReady } = injectOnboardingChecklist()
const showCreationModal = inject<() => void>('showCreationModal')
const pageOptions = ref<InstanceType<typeof ContextMenu>>()
const appSettings = useAppSettings()
const { hiddenIds: hiddenInstanceIds } = useHiddenInstances()
const auth = injectAuth()
const modrinthClient = injectModrinthClient()
const queryClient = useQueryClient()
onBeforeRouteLeave(() => {
	libraryScrollTop.value = document.querySelector('.app-viewport')?.scrollTop ?? 0
})

const messages = defineMessages({
	home: {
		id: 'app.navigation.home',
		defaultMessage: 'Home',
	},
	newInstance: {
		id: 'app.library.context-menu.create-instance',
		defaultMessage: 'New instance',
	},
	libraryActionsLabel: {
		id: 'app.library.actions.label',
		defaultMessage: 'Library actions',
	},
})

useRootBreadcrumb({
	slot: 'root',
	id: 'home',
	label: formatMessage(messages.home),
	to: '/',
	visual: { type: 'icon', component: PlayIcon },
})

watch(
	() => (isReady.value && !hasCreatedInstance.value ? auth.user.value?.id : null),
	(userId) => {
		if (!userId) return
		prefetchSharedInstanceLibrary(queryClient, modrinthClient, userId).catch((error) =>
			console.warn('Failed to prefetch shared instance library:', error),
		)
	},
	{ immediate: true },
)

function skipWelcomeScreen() {
	skipCreateInstanceOnboarding().catch(handleError)
}

const instancesQuery = useQuery(instanceListQueryOptions())
const instances = computed(() => instancesQuery.data.value ?? [])
const normalInstances = computed(() => {
	const snapshots = new Set(launcherLibrary.snapshots.map((snapshot) => snapshot.id))
	return instances.value.filter((instance) => !snapshots.has(instance.id))
})
const compactInstances = computed(() =>
	normalInstances.value.filter((instance) => !hiddenInstanceIds.value.has(instance.id)),
)
if (hasCreatedInstance.value) {
	await traceStartupStep('Load library instances', () => instancesQuery.suspense()).catch(
		handleError,
	)
}

const recentInstances = computed(() =>
	normalInstances.value
		.filter((instance) => !instance.launch_blocked && !hiddenInstanceIds.value.has(instance.id))
		.sort((a, b) => dayjs(b.last_played ?? b.created).diff(dayjs(a.last_played ?? a.created))),
)

function openPageContextMenu(event: MouseEvent) {
	if (
		!(event.target instanceof HTMLElement) ||
		!event.target.hasAttribute('data-library-page-background')
	) {
		return
	}

	event.preventDefault()
	event.stopPropagation()
	pageOptions.value?.open(event, [
		{
			id: 'new_instance',
			label: formatMessage(messages.newInstance),
			icon: PlusIcon,
			action: () => showCreationModal?.(),
		},
	])
}
</script>

<template>
	<WelcomeScreen v-if="isReady && !hasCreatedInstance" @skip="skipWelcomeScreen" />
	<div
		v-else-if="isReady"
		data-library-page-background
		class="flex flex-col gap-3 p-6"
		@contextmenu="openPageContextMenu"
	>
		<LauncherHomeWidgets
			v-if="visiblePanel('widgets') && Object.values(customization.widgets).some(Boolean)"
			:style="panelOrder('widgets')"
			:instances="normalInstances"
		/>
		<RecentWorldsList
			v-if="visiblePanel('recent') && recentInstances?.length > 0 && appSettings.showJumpIn"
			:style="panelOrder('recent')"
			:recent-instances="recentInstances"
		/>
		<section
			v-if="
				visiblePanel('favorites') &&
				compactInstances.some((i) => i.group_ids.includes(FAVORITES_GROUP_ID))
			"
			:style="panelOrder('favorites')"
			class="grid gap-2 rounded-xl bg-bg-raised p-4"
		>
			<h2 class="m-0 text-lg">Избранное</h2>
			<div
				v-for="instance in compactInstances.filter((i) => i.group_ids.includes(FAVORITES_GROUP_ID))"
				:key="instance.id"
				class="flex flex-wrap items-center justify-between gap-2"
			>
				<RouterLink :to="`/instance/${encodeURIComponent(instance.id)}`">{{
					instance.name
				}}</RouterLink>
				<button
					class="btn"
					type="button"
					:disabled="instance.launch_blocked || instance.install_stage.includes('installing')"
					@click="launch(instance)"
				>
					Играть
				</button>
			</div>
		</section>
		<LauncherLibrary
			v-if="visiblePanel('tools') || (visiblePanel('library') && launcherLibrary.compact)"
			:style="panelOrder('tools')"
			:instances="compactInstances"
		/>
		<LibrarySection
			v-if="visiblePanel('library') && !launcherLibrary.compact"
			:style="panelOrder('library')"
			:instances="normalInstances"
		/>
		<ContextMenu ref="pageOptions" :label="formatMessage(messages.libraryActionsLabel)" />
	</div>
</template>
