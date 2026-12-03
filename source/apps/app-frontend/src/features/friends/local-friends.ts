import { useLocalStorage } from '@vueuse/core'

import { isLocalNickname } from '@/features/minecraft-accounts/local-account'

export const localFriends = useLocalStorage<string[]>('vochdemo.local-friends', [])

type PresenceLink = { id: string; write: string; read: string }
type FriendInvite = { id: string; from: string; to: string; write?: string }

export const presenceLinks = useLocalStorage<Record<string, PresenceLink[]>>('vochdemo.presence-links', {})
export const shareFriendPresence = useLocalStorage('vochdemo.share-friend-presence', false)
const outgoingInvites = useLocalStorage<FriendInvite[]>('vochdemo.outgoing-friend-invites', [])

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

export function removeLocalFriend(nickname: string) {
	localFriends.value = localFriends.value.filter((name) => name !== nickname)
	const links = { ...presenceLinks.value }
	delete links[nickname.toLowerCase()]
	presenceLinks.value = links
}

function nicknameMatches(left: string, right: string) {
	return left.toLowerCase() === right.toLowerCase()
}

function hex(bytes: Uint8Array) {
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function newWriteKey() {
	return hex(crypto.getRandomValues(new Uint8Array(32)))
}

export function linksForFriend(name: string): PresenceLink[] {
	const links = presenceLinks.value[name.toLowerCase()]
	return Array.isArray(links) ? links : []
}

function pairFriend(name: string, link: PresenceLink) {
	const friend = name.toLowerCase()
	const previous = linksForFriend(friend)
	presenceLinks.value = { ...presenceLinks.value, [friend]: [...previous.filter(({ id }) => id !== link.id), link] }
}

async function readKey(write: string) {
	return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(write))))
}

export async function createFriendInvite(from: string, to: string) {
	if (!isLocalNickname(from) || !isLocalNickname(to) || nicknameMatches(from, to)) return

	const existing = outgoingInvites.value.find(
		(item) => item.write && nicknameMatches(item.from, from) && nicknameMatches(item.to, to),
	)
	const write = existing?.write ?? newWriteKey()
	const invite = existing ?? { id: crypto.randomUUID(), from, to, write }
	if (!existing) {
		outgoingInvites.value = [
			...outgoingInvites.value.filter((item) => item.write || !nicknameMatches(item.from, from) || !nicknameMatches(item.to, to)),
			invite,
		]
	}
	return `WD2.I.${invite.id}.${invite.from}.${invite.to}.${await readKey(write)}`
}

export async function acceptFriendCode(nickname: string, code: string) {
	const match = /^(WD[12])\.([IA])\.([\da-f-]{36})\.([A-Za-z0-9_]{3,16})\.([A-Za-z0-9_]{3,16})(?:\.([a-f0-9]{64}))?$/.exec(
		code.trim(),
	)
	if (!match) return

	const [, version, type, id, from, to, read] = match
	if ((version === 'WD2') !== Boolean(read) || nicknameMatches(from, to)) return

	if (type === 'I') {
		if (!nicknameMatches(nickname, to)) return
		addLocalFriend(from)
		if (!read) return { confirmation: `WD1.A.${id}.${from}.${to}` }

		const friend = from.toLowerCase()
		const previous = linksForFriend(friend).find((link) => link.id === id)
		const write = previous?.read === read ? previous.write : newWriteKey()
		pairFriend(friend, { id, write, read })
		return { confirmation: `WD2.A.${id}.${from}.${to}.${await readKey(write)}` }
	}

	const pending = outgoingInvites.value.find(
		(item) => item.id === id && item.from === from && item.to === to,
	)
	if (!pending || !nicknameMatches(nickname, from) || Boolean(pending.write) !== Boolean(read)) return

	addLocalFriend(to)
	if (pending.write && read) {
		pairFriend(to, { id, write: pending.write, read })
	}
	outgoingInvites.value = outgoingInvites.value.filter((item) => item.id !== id)
	return { confirmation: null }
}
