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

type FriendInvite = { id: string; from: string; to: string }

const outgoingInvites = useLocalStorage<FriendInvite[]>('vochdemo.outgoing-friend-invites', [])

function nicknameMatches(left: string, right: string) {
	return left.toLowerCase() === right.toLowerCase()
}

export function createFriendInvite(from: string, to: string) {
	if (!isLocalNickname(from) || !isLocalNickname(to) || nicknameMatches(from, to)) return

	let invite = outgoingInvites.value.find(
		(item) => nicknameMatches(item.from, from) && nicknameMatches(item.to, to),
	)
	if (!invite) {
		invite = { id: crypto.randomUUID(), from, to }
		outgoingInvites.value = [...outgoingInvites.value, invite]
	}
	return `WD1.I.${invite.id}.${invite.from}.${invite.to}`
}

export function acceptFriendCode(nickname: string, code: string) {
	const match = /^WD1\.([IA])\.([\da-f-]{36})\.([A-Za-z0-9_]{3,16})\.([A-Za-z0-9_]{3,16})$/.exec(
		code.trim(),
	)
	if (!match) return

	const [, type, id, from, to] = match
	if (nicknameMatches(from, to)) return

	if (type === 'I') {
		if (!nicknameMatches(nickname, to)) return
		addLocalFriend(from)
		return { confirmation: `WD1.A.${id}.${from}.${to}` }
	}

	const pending = outgoingInvites.value.find(
		(item) => item.id === id && item.from === from && item.to === to,
	)
	if (!pending || !nicknameMatches(nickname, from)) return

	addLocalFriend(to)
	outgoingInvites.value = outgoingInvites.value.filter((item) => item.id !== id)
	return { confirmation: null }
}
