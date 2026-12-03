import { useLocalStorage } from '@vueuse/core'

export const localNickname = useLocalStorage('vochdemo.local-nickname', '')

export function isLocalNickname(value: string) {
	return /^[A-Za-z0-9_]{3,16}$/.test(value)
}

export function selectedLocalNickname() {
	return isLocalNickname(localNickname.value) ? localNickname.value : undefined
}
