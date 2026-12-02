import { useDocumentVisibility, useWindowFocus } from '@vueuse/core'
import { onScopeDispose, watchEffect } from 'vue'

import { customization } from '@/features/settings/display/launcher-customization'

export function useBackgroundRendering() {
	const focused = useWindowFocus()
	const visibility = useDocumentVisibility()
	const root = document.documentElement
	watchEffect(() => {
		root.toggleAttribute(
			'data-voch-background',
			customization.reduceBackgroundLoad && (!focused.value || visibility.value !== 'visible'),
		)
	})
	onScopeDispose(() => root.removeAttribute('data-voch-background'))
}
