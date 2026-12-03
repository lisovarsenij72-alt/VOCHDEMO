import { useLocalStorage } from '@vueuse/core'

import { isLocalNickname } from '@/features/minecraft-accounts/local-account'

export const localFriends = useLocalStorage<string[]>('vochdemo.local-friends', [])

export function hasLocalFriend(nickname: string) {
	const key = nickname.trim().toLowerCase()
	return localFriends.value.some((name) => name.toLowerCase() === key)
}

export function addLocalFriend(nickname: string) {
	const name = nickname.trim()
	if (!isLocalNickname(name) || hasLocalFriend(name)) return false
	localFriends.value = [...localFriends.value, name]
	return true
}
