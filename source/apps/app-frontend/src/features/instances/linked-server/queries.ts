import { queryOptions } from '@tanstack/vue-query'

import { get_instance_worlds } from '@/helpers/worlds'

export const linkedServerKeys = {
	worlds: (instanceId: string) => ['instances', instanceId, 'hosting-worlds'] as const,
}

export function linkedServerWorldsQueryOptions(instanceId: string) {
	return queryOptions({
		queryKey: linkedServerKeys.worlds(instanceId),
		queryFn: () => get_instance_worlds(instanceId),
		networkMode: 'always',
	})
}
