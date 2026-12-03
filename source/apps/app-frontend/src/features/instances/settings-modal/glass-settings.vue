<script setup lang="ts">
import { defineMessages, useVIntl } from '@modrinth/ui'
import { computed } from 'vue'

import { customization } from '@/features/settings/display/launcher-customization'

import { injectInstanceSettings } from './instance-settings-context'

const { instance } = injectInstanceSettings()
const { formatMessage } = useVIntl()
const style = computed({
	get: () => customization.looks[instance.value.id]?.buttonStyle ?? 'standard',
	set: (value: 'standard' | 'transparent') => {
		const look = (customization.looks[instance.value.id] ??= {})
		look.buttonStyle = value
	},
})

const messages = defineMessages({
	buttons: { id: 'instance.settings.glass.buttons', defaultMessage: 'Button appearance' },
	standard: { id: 'instance.settings.glass.standard', defaultMessage: 'Standard' },
	transparent: { id: 'instance.settings.glass.transparent', defaultMessage: 'Transparent' },
})
</script>

<template>
	<fieldset class="m-0 flex flex-col gap-3 border-0 p-0">
		<legend class="mb-3 text-lg font-semibold">{{ formatMessage(messages.buttons) }}</legend>
		<label class="flex items-center gap-2">
			<input v-model="style" type="radio" value="standard" />
			{{ formatMessage(messages.standard) }}
		</label>
		<label class="flex items-center gap-2">
			<input v-model="style" type="radio" value="transparent" />
			{{ formatMessage(messages.transparent) }}
		</label>
	</fieldset>
</template>
