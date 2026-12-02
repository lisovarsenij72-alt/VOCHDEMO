<script setup lang="ts">
import { injectNotificationManager } from '@modrinth/ui'
import { computed, ref } from 'vue'

import { injectInstanceLaunchState } from '@/features/instances/launch-state'
import { get_by_instance_id } from '@/helpers/process.js'
import type { GameInstance } from '@/helpers/types'
import { readGameOptions, writeGameOptions } from '@/platform/app-lib/instances/commands'

import { restoreGameOptions, tuneGameOptions } from './game-performance'
import { launcherLibrary, saveLibraryState } from './launcher-library-state'

const props = defineProps<{ instance: GameInstance }>()
const launch = injectInstanceLaunchState()
const { addNotification, handleError } = injectNotificationManager()
const fps = ref(90)
const busy = ref(false)
const backups = launcherLibrary.performanceBackups
const disabled = computed(
	() =>
		busy.value ||
		launch.isStarting(props.instance.id) ||
		props.instance.install_stage !== 'installed' ||
		props.instance.synced_options.game_options,
)

async function update(restore: boolean) {
	if (disabled.value) return
	const { id } = props.instance
	busy.value = true
	try {
		await launch.run(id, async () => {
			if ((await get_by_instance_id(id)).length) {
				addNotification({ type: 'warning', title: 'Закрой Minecraft перед изменением настроек' })
				return
			}
			const current = await readGameOptions(id)
			const backup = backups[id]
			if (restore) {
				if (!backup) return
				const restored = restoreGameOptions(current, backup)
				if (restored !== current) await writeGameOptions(id, restored)
				delete backups[id]
				saveLibraryState()
				addNotification({
					type: 'success',
					title: 'Восстановлены параметры, которые менял лаунчер',
				})
				return
			}
			const result = tuneGameOptions(current, fps.value)
			if (result.text === current) {
				addNotification({
					type: 'info',
					title: 'Параметры уже укладываются в выбранные ограничения',
				})
				return
			}
			for (const [key, change] of Object.entries(result.changes)) {
				const previous = backup?.[key]
				if (previous && previous.after === change.before) change.before = previous.before
			}
			backups[id] = { ...backup, ...result.changes }
			try {
				saveLibraryState()
				await writeGameOptions(id, result.text)
			} catch (error) {
				if (backup) backups[id] = backup
				else delete backups[id]
				throw error
			}
			addNotification({ type: 'success', title: 'Режим плавности применён к сборке' })
		})
	} catch (error) {
		handleError(error as Error)
	} finally {
		busy.value = false
	}
}
</script>

<template>
	<div class="grid gap-3">
		<p class="m-0">
			Ограничивает FPS, дальность прорисовки до 8 чанков и симуляцию до 5. Также уменьшает дальность
			сущностей и число частиц, если сборка поддерживает эти параметры.
		</p>
		<p v-if="instance.synced_options.game_options" class="m-0 text-secondary">
			У сборки включена синхронизация настроек игры. Здесь можно менять только локальные настройки.
		</p>
		<div class="flex flex-wrap items-center gap-2">
			<label class="flex items-center gap-2">
				Предел FPS
				<select v-model.number="fps">
					<option :value="60">60</option>
					<option :value="90">90</option>
					<option :value="120">120</option>
				</select>
			</label>
			<button class="btn" type="button" :disabled="disabled" @click="update(false)">
				Применить режим плавности
			</button>
			<button
				v-if="backups[instance.id]"
				class="btn"
				type="button"
				:disabled="disabled"
				@click="update(true)"
			>
				Вернуть параметры
			</button>
		</div>
	</div>
</template>
