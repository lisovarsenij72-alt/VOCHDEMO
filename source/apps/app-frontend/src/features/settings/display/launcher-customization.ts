import { reactive, watch } from 'vue'

export const panels = ['widgets', 'favorites', 'recent', 'tools', 'library'] as const
export type Panel = (typeof panels)[number]
export const widgetNames = { clock: 'Часы', playtime: 'Время в игре', screenshot: 'Скриншот' }
export const soundEvents = {
	launch: 'Запуск игры',
	error: 'Ошибка',
	download: 'Загрузка завершена',
}
export type SoundEvent = keyof typeof soundEvents
export const soundPacks = { silent: 'Без звука', soft: 'Мягкий', pixel: 'Пиксельный' }
export const cursors = {
	system: 'Системный',
	mint: 'Мятная стрелка',
	diamond: 'Алмаз',
	crosshair: 'Пиксельный прицел',
	head: 'Голова WEAK_L',
	custom: 'Своя картинка',
} as const
export type InstanceLook = {
	icon?: string
	cover?: string
	background?: string
	font?: string
	fontFile?: string
	fontScale?: number
	accent?: string
	buttonStyle?: 'standard' | 'transparent'
}
type Layout = { order: Panel[]; hidden: Panel[]; sidebar: number }
type Customization = {
	glass: boolean
	reduceBackgroundLoad: boolean
	blur: number
	layout: Layout
	layouts: Record<string, Layout>
	looks: Record<string, InstanceLook>
	wallpapers: Record<string, string>
	splashMotion: 'fade' | 'lift' | 'none'
	splashSound: string
	splashDuration: number
	videoIntro: boolean
	seasonEffect: 'auto' | 'winter' | 'autumn' | 'off'
	motion: 'system' | 'fast' | 'slow' | 'off'
	cursor: string
	cursorMode: keyof typeof cursors
	cursorSize: number
	widgets: Record<keyof typeof widgetNames, boolean>
	sounds: Partial<Record<SoundEvent, string>>
	soundVolume: number
	soundPack: keyof typeof soundPacks
	checkMods: boolean
}
const key = 'vochdemo-customization'
const defaults: Customization = {
	glass: true,
	reduceBackgroundLoad: true,
	blur: 20,
	layout: { order: [...panels], hidden: [], sidebar: 300 },
	layouts: {},
	looks: {},
	wallpapers: {},
	splashMotion: 'lift',
	splashSound: '',
	splashDuration: 500,
	videoIntro: true,
	seasonEffect: 'auto',
	motion: 'system',
	cursor: '',
	cursorMode: 'system',
	cursorSize: 24,
	widgets: { clock: true, playtime: true, screenshot: true },
	sounds: {},
	soundVolume: 70,
	soundPack: 'silent',
	checkMods: true,
}
function restoreLayout(layout: Layout): Layout {
	return {
		...layout,
		order: [...new Set([...layout.order, ...panels])].filter((panel) => panels.includes(panel)),
	}
}
function readCustomization(): Customization {
	try {
		const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
		const settings: Customization = {
			...structuredClone(defaults),
			...saved,
		}
		if (!saved.cursorMode && settings.cursor) settings.cursorMode = 'custom'
		settings.layout = restoreLayout(settings.layout)
		for (const name of Object.keys(settings.layouts))
			settings.layouts[name] = restoreLayout(settings.layouts[name])
		return settings
	} catch {
		return structuredClone(defaults)
	}
}
export const customization = reactive(readCustomization())
export const profileFonts = ['Системный', 'Segoe UI', 'Georgia', 'Consolas']
const loadedFonts = new Map<string, { url: string; face: FontFace }>()

export function getProfileFont(id: string) {
	const look = customization.looks[id]
	const url = look?.fontFile
	const cached = loadedFonts.get(id)
	if (cached && cached.url !== url) {
		document.fonts.delete(cached.face)
		loadedFonts.delete(id)
	}
	if (url && /^data:font\/(woff2|otf|ttf);base64,[A-Za-z0-9+/]+=*$/.test(url)) {
		const family = `Vochdemo Profile ${id.replace(/[^a-z0-9]/gi, ' ')}`
		if (!loadedFonts.has(id)) {
			const face = new FontFace(family, `url("${url}")`)
			loadedFonts.set(id, { url, face })
			document.fonts.add(face)
			void face.load().catch(() => undefined)
		}
		return `"${family}", sans-serif`
	}
	return look?.font && profileFonts.includes(look.font) && look.font !== profileFonts[0]
		? look.font
		: undefined
}
export const headSound = '/vochdemo-voice.ogg'
let playing: HTMLAudioElement | undefined
let nextPhrase = 1
export function playHeadPhrase() {
	playLauncherSound(`/vochdemo-phrase-${nextPhrase}.ogg`)
	nextPhrase = (nextPhrase % 4) + 1
}
export function playLauncherSound(source: string, volume = 100) {
	if (!source) return
	playing?.pause()
	playing = new Audio(source)
	playing.volume = Math.max(0, Math.min(1, volume / 100))
	void playing.play().catch(() => undefined)
}

let audioContext: AudioContext | undefined
export function playSoundEvent(event: SoundEvent) {
	const source = customization.sounds[event]
	const { soundPack, soundVolume } = customization
	if (source) return playLauncherSound(source, soundVolume)
	if (soundPack === 'silent' || !soundVolume) return
	audioContext ??= new AudioContext()
	const context = audioContext
	void context
		.resume()
		.then(() => {
			const oscillator = context.createOscillator()
			const gain = context.createGain()
			const start = context.currentTime
			const notes = { launch: [392, 587], error: [330, 220], download: [523, 784] }[event]
			oscillator.type = soundPack === 'pixel' ? 'square' : 'sine'
			oscillator.frequency.setValueAtTime(notes[0], start)
			oscillator.frequency.setValueAtTime(notes[1], start + 0.075)
			gain.gain.setValueAtTime(soundVolume / 1800, start)
			gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18)
			oscillator.connect(gain).connect(context.destination)
			oscillator.start(start)
			oscillator.stop(start + 0.18)
			oscillator.onended = () => {
				oscillator.disconnect()
				gain.disconnect()
			}
		})
		.catch(() => undefined)
}

export async function makeCursor(value: string, size: number) {
	const image = new Image()
	image.src = value
	await image.decode()
	const canvas = document.createElement('canvas')
	canvas.width = canvas.height = size
	const scale = size / Math.max(image.naturalWidth, image.naturalHeight)
	canvas
		.getContext('2d')
		?.drawImage(image, 0, 0, image.naturalWidth * scale, image.naturalHeight * scale)
	return `url("${canvas.toDataURL()}") 0 0`
}

function drawPresetCursor(mode: 'mint' | 'diamond' | 'crosshair', size: number) {
	const canvas = document.createElement('canvas')
	canvas.width = canvas.height = size
	const context = canvas.getContext('2d')
	if (!context) return null
	context.scale(size / 16, size / 16)
	context.lineWidth = 1.1
	context.lineJoin = 'round'
	const points = {
		mint: [
			[1, 1],
			[1, 13],
			[4, 10],
			[7, 15],
			[9, 14],
			[6, 9],
			[11, 9],
		],
		diamond: [
			[8, 1],
			[15, 8],
			[8, 15],
			[1, 8],
		],
		crosshair: [
			[6, 1],
			[10, 1],
			[10, 6],
			[15, 6],
			[15, 10],
			[10, 10],
			[10, 15],
			[6, 15],
			[6, 10],
			[1, 10],
			[1, 6],
			[6, 6],
		],
	}[mode]
	context.beginPath()
	context.moveTo(...(points[0] as [number, number]))
	for (const [x, y] of points.slice(1)) context.lineTo(x, y)
	context.closePath()
	context.fillStyle = { mint: '#86ffd0', diamond: '#53dfff', crosshair: '#f4f4ff' }[mode]
	context.fill()
	context.strokeStyle = '#12243c'
	context.stroke()
	const hotspot = mode === 'mint' ? Math.round(size / 16) : Math.floor(size / 2)
	return `url("${canvas.toDataURL()}") ${hotspot} ${hotspot}`
}

export async function readSplashPhoto(file: File) {
	if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 12_000_000)
		throw new Error('Выбери PNG, JPEG или WebP до 12 МБ.')
	if (file.size <= 400_000) return readThemeFile(file, 'image')
	const bitmap = await createImageBitmap(file)
	try {
		const canvas = document.createElement('canvas')
		const context = canvas.getContext('2d')
		if (!context) throw new Error('Не удалось обработать фото.')
		for (const side of [1600, 1000, 640]) {
			const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
			canvas.width = Math.max(1, Math.round(bitmap.width * scale))
			canvas.height = Math.max(1, Math.round(bitmap.height * scale))
			context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
			const data = canvas.toDataURL('image/webp', 0.8)
			if (data.length < 535_000) return data
		}
		throw new Error('Не удалось уменьшить фото.')
	} finally {
		bitmap.close()
	}
}

export function persistCustomization() {
	localStorage.setItem(key, JSON.stringify(customization))
}

export async function readThemeFile(file: File, kind: 'image' | 'audio' | 'font') {
	if (kind === 'font') {
		const format = file.name.toLowerCase().match(/\.(woff2|otf|ttf)$/)?.[1]
		if (!format || file.size > 400_000)
			throw new Error('Выбери WOFF2, OTF или TTF до 400 КБ.')
		file = new File([file], file.name, { type: 'font/' + format })
	}
	const allowed = kind === 'image' ? /^image\/(png|jpeg|webp)$/ : /^audio\/(ogg|mpeg|wav|webm)$/
	if ((kind !== 'font' && !allowed.test(file.type)) || file.size > 400_000) {
		throw new Error(
			kind === 'image'
				? 'Выбери PNG, JPEG или WebP до 400 КБ.'
				: 'Выбери OGG, MP3, WAV или WebM до 400 КБ.',
		)
	}
	if (kind === 'image') (await createImageBitmap(file)).close()
	const data = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(String(reader.result))
		reader.onerror = () => reject(new Error('Файл не прочитан.'))
		reader.readAsDataURL(file)
	})
	if (kind === 'font') await new FontFace('Vochdemo Font Preview', `url("${data}")`).load()
	return data
}

export function imageLayer(value: string | undefined) {
	return value && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)
		? `url("${value}")`
		: undefined
}

export function setThemeAsset<K extends string>(
	target: Partial<Record<K, string>>,
	name: K,
	value: string,
) {
	const previous = target[name]
	target[name] = value
	try {
		persistCustomization()
	} catch {
		target[name] = previous
		throw new Error('В хранилище тем недостаточно места.')
	}
}

watch(
	customization,
	(settings) => {
		const root = document.documentElement
		try {
			persistCustomization()
		} catch {
			/* Asset additions are rolled back by setThemeAsset. */
		}
		root.toggleAttribute('data-vochdemo-glass', settings.glass)
		root.dataset.vochMotion = settings.motion
		root.style.setProperty('--voch-glass-blur', `${settings.blur}px`)
		root.style.setProperty('--voch-sidebar-width', `${settings.layout.sidebar}px`)
		for (const surface of ['main', 'title', 'sidebar', 'dialog', 'menu', 'splash']) {
			root.style.setProperty(
				`--voch-${surface}-wallpaper`,
				imageLayer(settings.wallpapers[surface]) ?? 'none',
			)
			root.toggleAttribute(
				`data-voch-wallpaper-${surface}`,
				!!imageLayer(settings.wallpapers[surface]),
			)
		}
	},
	{ immediate: true },
)

watch(
	() => [customization.cursorMode, customization.cursor, customization.cursorSize] as const,
	async ([mode, source, requestedSize], _, onCleanup) => {
		let current = true
		onCleanup(() => {
			current = false
		})
		const size = Math.max(16, Math.min(48, Math.round(requestedSize) || 24))
		let cursor: string | null = null
		if (mode === 'head') cursor = await makeCursor('/vochdemo.png', size).catch(() => null)
		else if (mode === 'custom' && imageLayer(source))
			cursor = await makeCursor(source, size).catch(() => null)
		else if (mode === 'mint' || mode === 'diamond' || mode === 'crosshair')
			cursor = drawPresetCursor(mode, size)
		if (!current) return
		const root = document.documentElement
		root.toggleAttribute('data-voch-cursor', !!cursor)
		if (cursor) root.style.setProperty('--voch-cursor', cursor)
		else root.style.removeProperty('--voch-cursor')
	},
	{ immediate: true },
)
