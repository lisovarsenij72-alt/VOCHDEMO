<script setup lang="ts">
import { watch } from 'vue'

import { presenceLinks, shareFriendPresence } from '@/features/friends/local-friends'
import { configureOfflinePresence } from '@/platform/offline-presence'

watch(
	() => shareFriendPresence.value ? Object.values(presenceLinks.value).flat().map(({ write }) => write) : [],
	(keys) => { void configureOfflinePresence(keys).catch(console.error) },
	{ immediate: true },
)
</script>

<template></template>
