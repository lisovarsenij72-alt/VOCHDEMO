type OptionChange = { before: string; after: string }
export type PerformanceChanges = Record<string, OptionChange>

const limits = {
	renderDistance: 8,
	simulationDistance: 5,
	entityDistanceScaling: 0.75,
}

export function tuneGameOptions(text: string, fps: number) {
	const changes: PerformanceChanges = {}
	const result = text.replace(/^(\w+):([^\r\n]*)/gm, (line, key: string, before: string) => {
		const value = Number(before)
		if (!before.trim() || !Number.isFinite(value)) return line
		let next = value
		if (key === 'maxFps' && value >= 0) next = value === 0 ? fps : Math.min(value, fps)
		else if (key === 'particles' && value >= 0 && value <= 2) next = Math.max(value, 1)
		else if (Object.hasOwn(limits, key) && value > 0)
			next = Math.min(value, limits[key as keyof typeof limits])
		if (next === value) return line
		const after = String(next)
		changes[key] = { before, after }
		return `${key}:${after}`
	})
	return { text: result, changes }
}

export function restoreGameOptions(text: string, changes: PerformanceChanges) {
	return text.replace(/^(\w+):([^\r\n]*)/gm, (line, key: string, value: string) => {
		const change = Object.hasOwn(changes, key) ? changes[key] : undefined
		return change?.after === value ? `${key}:${change.before}` : line
	})
}
