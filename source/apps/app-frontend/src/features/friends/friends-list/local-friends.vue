<script setup lang="ts">
import { XIcon } from '@modrinth/assets'
import { defineMessages, IconButton, useVIntl } from '@modrinth/ui'
import { computed } from 'vue'

import { localFriends } from '../local-friends'

const props = defineProps<{ search: string }>()
const { formatMessage } = useVIntl()
const matching = computed(() => localFriends.value.filter((name) =>
	name.toLowerCase().includes(props.search.trim().toLowerCase()),
))

function removeFriend(nickname: string) {
	localFriends.value = localFriends.value.filter((name) => name !== nickname)
}

const messages = defineMessages({
	title: { id: 'friends.local.title', defaultMessage: 'Local friends' },
	remove: { id: 'friends.local.remove', defaultMessage: 'Remove {name}' },
	description: { id: 'friends.local.description', defaultMessage: 'Saved on this device. Online status is unavailable.' },
})
</script>

<template>
	<section v-if="localFriends.length" class="mt-3 rounded-xl border border-solid border-surface-5 p-2">
		<h4 class="m-0 font-medium">{{ formatMessage(messages.title) }} ({{ localFriends.length }})</h4>
		<p class="my-2 text-xs text-secondary">{{ formatMessage(messages.description) }}</p>
		<ul v-if="matching.length" class="m-0 mt-2 list-none p-0">
			<li v-for="name in matching" :key="name" class="flex items-center justify-between gap-2">
				<span class="truncate">{{ name }}</span>
				<IconButton
					type="quiet"
					:label="formatMessage(messages.remove, { name })"
					@click="removeFriend(name)"
				>
					<XIcon />
				</IconButton>
			</li>
		</ul>
	</section>
</template>
