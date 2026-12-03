<script setup lang="ts">
import { Button, CopyCode, defineMessages, Input, useVIntl } from '@modrinth/ui'
import { computed, ref } from 'vue'

import { isLocalNickname, selectedLocalNickname } from '@/features/minecraft-accounts/local-account'

import { acceptFriendCode, createFriendInvite } from '../local-friends'

const emit = defineEmits<{ accepted: [] }>()
const { formatMessage } = useVIntl()
const nickname = ref(selectedLocalNickname() ?? '')
const friend = ref('')
const receivedCode = ref('')
const outgoingCode = ref('')
const confirmationCode = ref('')
const feedback = ref<'invalid' | 'added' | null>(null)
const validNickname = computed(() => isLocalNickname(nickname.value.trim()))
const canInvite = computed(
	() => validNickname.value && isLocalNickname(friend.value.trim())
		&& nickname.value.trim().toLowerCase() !== friend.value.trim().toLowerCase(),
)

async function generateCode() {
	outgoingCode.value = (await createFriendInvite(nickname.value.trim(), friend.value.trim())) ?? ''
}

async function applyCode() {
	const result = await acceptFriendCode(nickname.value.trim(), receivedCode.value)
	confirmationCode.value = result?.confirmation ?? ''
	feedback.value = result ? 'added' : 'invalid'
	if (!result) return
	receivedCode.value = ''
	emit('accepted')
}

const messages = defineMessages({
	title: { id: 'friends.offline-invite.title', defaultMessage: 'Invite without an account' },
	hint: { id: 'friends.offline-invite.hint', defaultMessage: 'Send your invite code to your friend. They accept it here and send you a confirmation code in return.' },
	nickname: { id: 'friends.offline-invite.nickname', defaultMessage: 'Your Minecraft nickname' },
	friend: { id: 'friends.offline-invite.friend', defaultMessage: "Friend's Minecraft nickname" },
	create: { id: 'friends.offline-invite.create', defaultMessage: 'Create invite' },
	copyInvite: { id: 'friends.offline-invite.copy-invite', defaultMessage: 'Copy invite code' },
	code: { id: 'friends.offline-invite.code', defaultMessage: 'Invite or confirmation code' },
	accept: { id: 'friends.offline-invite.accept', defaultMessage: 'Accept code' },
	copyConfirmation: { id: 'friends.offline-invite.copy-confirmation', defaultMessage: 'Copy confirmation to send back' },
	added: { id: 'friends.offline-invite.added', defaultMessage: 'Friend added on this device.' },
	invalid: { id: 'friends.offline-invite.invalid', defaultMessage: 'This code is invalid, intended for a different nickname, or already used.' },
})
</script>

<template>
	<details class="mt-4 border-0 border-t border-solid border-surface-5 pt-3">
		<summary class="cursor-pointer font-medium">{{ formatMessage(messages.title) }}</summary>
		<p class="text-sm text-secondary">{{ formatMessage(messages.hint) }}</p>
		<div class="flex flex-col gap-2">
			<Input
				v-model="nickname"
				:aria-label="formatMessage(messages.nickname)"
				:placeholder="formatMessage(messages.nickname)"
				maxlength="16"
			/>
			<div class="flex flex-wrap items-center gap-2">
				<Input
					v-model="friend"
					:aria-label="formatMessage(messages.friend)"
					:placeholder="formatMessage(messages.friend)"
					wrapper-class="flex-1"
					maxlength="16"
					@keyup.enter="canInvite && generateCode()"
				/>
				<Button :disabled="!canInvite" @click="generateCode">{{ formatMessage(messages.create) }}</Button>
			</div>
			<CopyCode v-if="outgoingCode" :text="outgoingCode" :display-text="formatMessage(messages.copyInvite)" />
			<div class="flex flex-wrap items-center gap-2">
				<Input
					v-model="receivedCode"
					:aria-label="formatMessage(messages.code)"
					:placeholder="formatMessage(messages.code)"
					wrapper-class="flex-1"
					maxlength="160"
					@keyup.enter="validNickname && receivedCode.trim() && applyCode()"
				/>
				<Button :disabled="!validNickname || !receivedCode.trim()" @click="applyCode">
					{{ formatMessage(messages.accept) }}
				</Button>
			</div>
			<p v-if="feedback" class="m-0 text-sm" role="status">{{ formatMessage(messages[feedback]) }}</p>
			<CopyCode v-if="confirmationCode" :text="confirmationCode" :display-text="formatMessage(messages.copyConfirmation)" />
		</div>
	</details>
</template>
