<template>
	<Transition name="splash-fade" @after-leave="onAfterLeave">
		<div v-if="!doneLoading" class="splash-screen" :class="`${theme.active}-mode`">
			<div class="app-logo-wrapper" data-tauri-drag-region>
				<div class="app-logo" :data-motion="customization.splashMotion">
					{{ appearance.splashTitle || defaultSplashTitle }}
				</div>
				<ProgressBar class="loading-bar" :progress="progress" />
				<span v-if="message" class="text-secondary">{{ message }}</span>
			</div>
			<div class="gradient-bg" data-tauri-drag-region></div>
			<div class="cube-bg"></div>
			<div class="base-bg"></div>
		</div>
	</Transition>
</template>

<script setup>
import { defineMessages, injectLoadingState, useVIntl } from '@modrinth/ui'
import { computed, onMounted, ref, watch } from 'vue'

import ProgressBar from '@/components/ui/ProgressBar.vue'
import { useAppEvent } from '@/composables/use-app-event'
import { useTheme } from '@/composables/use-theme.ts'
import {
	customization,
	playLauncherSound,
} from '@/features/settings/display/launcher-customization'
import {
	defaultSplashTitle,
	useLauncherAppearance,
} from '@/features/settings/display/use-launcher-appearance'
import { debugStartup } from '@/helpers/startup-debug'

const theme = useTheme()
const appearance = useLauncherAppearance()
const { formatMessage } = useVIntl()

const messages = defineMessages({
	movingAppDirectory: {
		id: 'app.splash.moving-app-directory',
		defaultMessage: 'Moving your app directory...',
	},
})

const doneLoading = ref(false)
const loadingProgress = ref(0)
const directoryMoveFraction = ref(null)

const progress = computed(() =>
	directoryMoveFraction.value === null
		? Math.min(loadingProgress.value, 100)
		: directoryMoveFraction.value * 100,
)
const message = computed(() =>
	directoryMoveFraction.value === null ? null : formatMessage(messages.movingAppDirectory),
)

const mountedAt = Date.now()

const loading = injectLoadingState()
onMounted(() => {
	debugStartup('Splash mounted')
	playLauncherSound(customization.splashSound)
})

function onAfterLeave() {
	debugStartup('Splash fade completed', { displayedMs: Date.now() - mountedAt })
	loading.setEnabled(true)
}

watch(
	[loading.barEnabled, loading.pending],
	([barEnabled, pending], _, onCleanup) => {
		debugStartup('Splash loading state changed', { barEnabled, pending })
		if (barEnabled) {
			return
		}

		if (pending) {
			loadingProgress.value = 0
			const timer = setInterval(() => {
				loadingProgress.value = Math.min(95, loadingProgress.value + 2)
				if (loadingProgress.value === 95) clearInterval(timer)
			}, 5)
			onCleanup(() => clearInterval(timer))
			return
		}

		const elapsed = Date.now() - mountedAt
		const delay = Math.max(0, customization.splashDuration - elapsed)
		debugStartup('Splash dismissal scheduled', { delayMs: delay, displayedMs: elapsed })

		const timer = setTimeout(() => {
			if (loading.pending.value) {
				debugStartup('Splash dismissal deferred: new loading work')
				return
			}
			doneLoading.value = true
			debugStartup('Splash fade started', { displayedMs: Date.now() - mountedAt })
		}, delay)
		onCleanup(() => clearTimeout(timer))
	},
	{ immediate: true },
)

useAppEvent('loading', (e) => {
	if (e.event.type === 'directory_move') {
		directoryMoveFraction.value = e.fraction ?? null
	}
})
</script>

<style scoped lang="scss">
.splash-screen {
	position: fixed;
	inset: 0;
	z-index: 10000;

	--splash-cube-image: url('@/assets/loading/cube.png');

	&.light-mode {
		--splash-cube-image: url('@/assets/loading/cube-light.webp');
	}
}

.splash-fade-leave-active {
	transition: opacity 0.3s ease-in-out;
}

.splash-fade-leave-to {
	opacity: 0;
}

.app-logo-wrapper {
	position: absolute;
	height: 100vh;
	width: 100%;

	display: flex;
	flex-direction: column;
	justify-content: center;
	align-items: center;

	gap: 1rem;
	color: var(--color-contrast);

	z-index: 9998;
}

.app-logo {
	font-size: clamp(2.5rem, 7vw, 5rem);
	font-weight: 900;
	line-height: 1;
	letter-spacing: 0.06em;
}

.loading-bar {
	max-width: 20rem;
}

@media (prefers-reduced-motion: no-preference) {
	.app-logo[data-motion='fade'] {
		animation: splash-text-fade 420ms ease-out both;
	}
	.app-logo[data-motion='lift'] {
		animation: splash-text-lift 420ms ease-out both;
	}
}

@keyframes splash-text-fade {
	from {
		opacity: 0;
	}
}
@keyframes splash-text-lift {
	from {
		opacity: 0;
		transform: translateY(14px);
	}
}

.gradient-bg {
	position: absolute;
	height: 100vh;
	width: 100vw;
	background:
		linear-gradient(180deg, var(--splash-tint-top) 0%, var(--splash-tint-bottom) 97.29%),
		linear-gradient(0deg, var(--splash-overlay), var(--splash-overlay));
	z-index: 9997;
}

.cube-bg {
	position: absolute;

	left: 50%;
	top: 50%;
	transform: translate(-50%, -50%);

	width: 180vw;
	height: 180vh;
	background-color: var(--color-bg);

	z-index: 9996;

	&::after {
		content: '';
		position: absolute;
		inset: 0;
		background: var(--splash-cube-image) center no-repeat;
		background-size: contain;
		opacity: var(--splash-cube-opacity);
		mix-blend-mode: var(--splash-cube-blend);
	}
}

.base-bg {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
	background: var(--color-bg);
	z-index: 9995;
}
</style>
