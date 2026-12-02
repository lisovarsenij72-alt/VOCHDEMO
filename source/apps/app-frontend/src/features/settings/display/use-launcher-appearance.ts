import { reactive, watch } from 'vue'

const storageKey = 'vochdemo-appearance'
const hexColor = /^#[0-9a-f]{6}$/i
export const defaultAppearance = { accent: '#a78bfa', tint: 12, corners: 10 }
export const appearancePresets = [
	defaultAppearance,
	{ accent: '#38bdf8', tint: 16, corners: 6 },
	{ accent: '#f59e0b', tint: 10, corners: 2 },
	{ accent: '#34d399', tint: 8, corners: 12 },
]
const backgroundPattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/
const maxBackgroundLength = 1_600_000
export const themeSurfaces = ['main', 'title', 'sidebar', 'dialog', 'menu', 'splash'] as const
export type ThemeSurface = (typeof themeSurfaces)[number]
type SurfaceTheme = {
	enabled: boolean
	fill: string
	text: string
	image: boolean
	visibility: number
}
export const defaultSurface: SurfaceTheme = {
	enabled: false,
	fill: '#191820',
	text: '#f5f2ff',
	image: false,
	visibility: 24,
}
export const defaultSplashTitle = 'ВОЧ ДЕМО'

function decodeSurface(value: unknown): SurfaceTheme {
	if (!value || typeof value !== 'object') return { ...defaultSurface }
	const data = value as Partial<SurfaceTheme>
	return {
		enabled: data.enabled === true,
		fill:
			typeof data.fill === 'string' && hexColor.test(data.fill) ? data.fill : defaultSurface.fill,
		text:
			typeof data.text === 'string' && hexColor.test(data.text) ? data.text : defaultSurface.text,
		image: data.image === true,
		visibility:
			typeof data.visibility === 'number' && Number.isInteger(data.visibility)
				? Math.min(80, Math.max(0, data.visibility))
				: defaultSurface.visibility,
	}
}

function decodeAppearance(stored: unknown) {
	if (!stored || typeof stored !== 'object') throw new Error('Invalid theme')
	const value = stored as Record<string, unknown>
	if (
		typeof value.accent !== 'string' ||
		!hexColor.test(value.accent) ||
		typeof value.tint !== 'number' ||
		!Number.isInteger(value.tint) ||
		value.tint < 0 ||
		value.tint > 30 ||
		typeof value.corners !== 'number' ||
		!Number.isInteger(value.corners) ||
		value.corners < 0 ||
		value.corners > 20
	)
		throw new Error('Invalid theme settings')
	const background = value.background ?? ''
	const transparency = value.transparency ?? 24
	if (
		typeof background !== 'string' ||
		background.length > maxBackgroundLength ||
		(background && !backgroundPattern.test(background)) ||
		typeof transparency !== 'number' ||
		!Number.isInteger(transparency) ||
		transparency < 0 ||
		transparency > 65
	)
		throw new Error('Invalid background settings')
	const windows = value.windows as Partial<Record<ThemeSurface, unknown>> | undefined
	return {
		accent: value.accent,
		tint: value.tint,
		corners: value.corners,
		background,
		transparency,
		windows: Object.fromEntries(
			themeSurfaces.map((surface) => [surface, decodeSurface(windows?.[surface])]),
		) as Record<ThemeSurface, SurfaceTheme>,
		splashTitle:
			typeof value.splashTitle === 'string'
				? value.splashTitle.trim().slice(0, 60) || defaultSplashTitle
				: defaultSplashTitle,
	}
}

function readAppearance() {
	try {
		return decodeAppearance(JSON.parse(localStorage.getItem(storageKey) ?? 'null'))
	} catch {
		return decodeAppearance(defaultAppearance)
	}
}

const appearance = reactive(readAppearance())

export function useLauncherAppearance() {
	return appearance
}

export function resetLauncherAppearance() {
	Object.assign(appearance, decodeAppearance(defaultAppearance))
}

export function importLauncherAppearance(json: string) {
	if (json.length > maxBackgroundLength + 1024) throw new Error('Theme file is too large')
	Object.assign(appearance, decodeAppearance(JSON.parse(json)))
}

export async function setLauncherBackground(file: File) {
	if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1_190_000) {
		throw new Error('Use a PNG, JPEG or WebP up to 1.1 MiB')
	}
	const background = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(String(reader.result))
		reader.onerror = () => reject(reader.error)
		reader.readAsDataURL(file)
	})
	await createImageBitmap(file).then((bitmap) => bitmap.close())
	Object.assign(appearance, decodeAppearance({ ...appearance, background }))
}

export function setupLauncherAppearance() {
	watch(
		appearance,
		({ accent, tint, corners, background, transparency, windows }) => {
			const root = document.documentElement
			root.style.setProperty('--vochdemo-accent', accent)
			root.style.setProperty('--vochdemo-tint', `${tint}%`)
			root.style.setProperty('--vochdemo-corners', `${corners}px`)
			root.style.setProperty('--vochdemo-background', background ? `url("${background}")` : 'none')
			root.style.setProperty('--vochdemo-transparency', background ? `${transparency}%` : '0%')
			for (const surface of themeSurfaces) {
				const value = windows[surface]
				root.toggleAttribute(`data-vochdemo-${surface}`, value.enabled)
				root.style.setProperty(`--voch-${surface}-fill`, value.fill)
				root.style.setProperty(`--voch-${surface}-text`, value.text)
				root.style.setProperty(
					`--voch-${surface}-image`,
					value.image && background ? 'var(--vochdemo-background)' : 'none',
				)
				root.style.setProperty(
					`--voch-${surface}-visibility`,
					value.image && background ? `${value.visibility}%` : '0%',
				)
			}
			try {
				localStorage.setItem(storageKey, JSON.stringify(appearance))
			} catch {
				// Keep the applied settings for this session if storage is unavailable.
			}
		},
		{ immediate: true },
	)
}
