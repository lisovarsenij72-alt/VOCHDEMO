<script setup lang="ts">
import { useAppEvent } from '@/composables/use-app-event'
import { playSoundEvent } from '@/features/settings/display/launcher-customization'

const terminalStates = new Map<string, string>()
useAppEvent('process', (event) => {
	if (event.event === 'launched') playSoundEvent('launch')
})
useAppEvent('install_job', (job) => {
	if (job.status !== 'succeeded' && job.status !== 'failed') return
	if (terminalStates.get(job.job_id) === job.status) return
	const oldest = terminalStates.keys().next().value
	if (terminalStates.size >= 256 && oldest) terminalStates.delete(oldest)
	terminalStates.set(job.job_id, job.status)
	playSoundEvent(job.status === 'succeeded' ? 'download' : 'error')
})
</script>

<template><slot /></template>
