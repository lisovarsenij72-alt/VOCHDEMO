<script setup lang="ts">
import { XIcon } from '@modrinth/assets'
import { defineMessages, IconButton, Toggle, useVIntl } from '@modrinth/ui'
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'

import { readOfflinePresence } from '@/platform/offline-presence'

import { linksForFriend, localFriends, presenceLinks, removeLocalFriend, shareFriendPresence } from '../local-friends'

const props = defineProps<{ search: string }>()
const { formatMessage } = useVIntl()
const matching = computed(() => localFriends.value.filter((name) =>
	name.toLowerCase().includes(props.search.trim().toLowerCase()),
))
const keys = computed(() => Object.values(presenceLinks.value).flat().map(({ read }) => read).sort())
const query = useQuery(computed(() => ({
	queryKey: ['offline-friends-presence', keys.value] as const,
	queryFn: ({ queryKey }) => readOfflinePresence(queryKey[1]),
	enabled: keys.value.length > 0,
	refetchInterval: 30_000,
	retry: false,
})))

const messages = defineMessages({
	title: { id: 'friends.local.title', defaultMessage: 'Local friends' },
	remove: { id: 'friends.local.remove', defaultMessage: 'Remove {name}' },

	share: { id: 'friends.presence.share', defaultMessage: 'Show my status to friends' },
	shareHint: { id: 'friends.presence.share-hint', defaultMessage: 'Friends linked by code can see when you are online and which instance you are playing.' },
	reconnect: { id: 'friends.presence.reconnect', defaultMessage: 'Exchange new invite codes with older contacts to enable statuses.' },
	unlinked: { id: 'friends.presence.unlinked', defaultMessage: 'Status needs a new invite' },
	unavailable: { id: 'friends.presence.unavailable', defaultMessage: 'Status unavailable' },
	offline: { id: 'friends.presence.offline', defaultMessage: 'Offline' },
	launcher: { id: 'friends.presence.launcher', defaultMessage: 'In the launcher' },
	playing: { id: 'friends.presence.playing', defaultMessage: 'Playing {name}' },
})

function statusFor(name: string) {
	const links = linksForFriend(name)
	if (!links.length) return formatMessage(messages.unlinked)
	if (query.isError.value || !query.data.value) return formatMessage(messages.unavailable)
	const statuses = links.map(({ read }) => query.data.value?.[read])
	const status = statuses.find((item) => item?.state === 'playing') ?? statuses.find(Boolean)
	if (status?.state === 'playing') return formatMessage(messages.playing, { name: status.instance })
	return formatMessage(status ? messages.launcher : messages.offline)
}
</script>

<template>
	<section v-if="localFriends.length" class="mt-3 rounded-xl border border-solid border-surface-5 p-2">
		<h4 class="m-0 font-medium">{{ formatMessage(messages.title) }} ({{ localFriends.length }})</h4>
		<div v-if="keys.length" class="mt-2 flex items-center justify-between gap-2">
			<span id="vochdemo-share-presence" class="text-sm">{{ formatMessage(messages.share) }}</span>
			<Toggle v-model="shareFriendPresence" aria-labelledby="vochdemo-share-presence" small />
		</div>
		<p class="my-2 text-xs text-secondary">{{ formatMessage(keys.length ? messages.shareHint : messages.reconnect) }}</p>
		<ul v-if="matching.length" class="m-0 mt-2 list-none p-0">
			<li v-for="name in matching" :key="name" class="flex items-center justify-between gap-2">
				<div class="min-w-0">
					<div class="truncate">{{ name }}</div>
					<div class="truncate text-xs text-secondary">{{ statusFor(name) }}</div>
				</div>
				<IconButton
					type="quiet"
					:label="formatMessage(messages.remove, { name })"
					@click="removeLocalFriend(name)"
				>
					<XIcon />
				</IconButton>
			</li>
		</ul>
	</section>
</template>
