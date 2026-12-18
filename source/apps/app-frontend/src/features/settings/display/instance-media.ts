import { reactive } from 'vue'

const revisions = reactive<Record<string, number>>({})
const types = { gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm' } as const
const storeName = 'backgrounds'

function openDatabase(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open('vochdemo-instance-media', 1)
		request.onupgradeneeded = () => request.result.createObjectStore(storeName)
		request.onsuccess = () => resolve(request.result)
		request.onerror = () => reject(new Error('Не удалось открыть хранилище фонов.'))
	})
}

async function transaction<T>(
	mode: IDBTransactionMode,
	action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	const db = await openDatabase()
	try {
		return await new Promise((resolve, reject) => {
			const tx = db.transaction(storeName, mode)
			const request = action(tx.objectStore(storeName))
			tx.oncomplete = () => resolve(request.result)
			tx.onabort = () => reject(new Error('Не удалось сохранить или прочитать фон сборки.'))
		})
	} finally {
		db.close()
	}
}

export function instanceMediaRevision(id: string) {
	return revisions[id]
}

export function readInstanceMedia(id: string) {
	return transaction<Blob | undefined>('readonly', (store) => store.get(id))
}

export function isAnimatedInstanceBackground(file: File) {
	return /\.(gif|mp4|webm)$/i.test(file.name)
}

function validateVideo(url: string) {
	return new Promise<void>((resolve, reject) => {
		const video = document.createElement('video')
		const timer = setTimeout(() => finish(false), 6000)
		function finish(valid: boolean) {
			clearTimeout(timer)
			video.onloadeddata = null
			video.onerror = null
			video.removeAttribute('src')
			video.load()
			if (valid) resolve()
			else reject(new Error('Видео не читается. Попробуй WebM или MP4 с кодеком H.264.'))
		}
		video.preload = 'auto'
		video.onloadeddata = () => finish(true)
		video.onerror = () => finish(false)
		video.src = url
	})
}

export async function saveInstanceMedia(id: string, file: File) {
	const extension = file.name.split('.').pop()?.toLowerCase() as keyof typeof types
	const type = types[extension]
	const limit = extension === 'gif' ? 20 : 64
	if (!type || !file.size || file.size > limit * 1024 * 1024) {
		throw new Error('Выбери GIF до 20 МБ или MP4/WebM до 64 МБ.')
	}
	const blob = new Blob([file], { type })
	if (type === 'image/gif') {
		const signature = await blob.slice(0, 6).text()
		if (signature !== 'GIF87a' && signature !== 'GIF89a') throw new Error('Файл GIF повреждён.')
		const bitmap = await createImageBitmap(blob)
		bitmap.close()
	} else {
		const url = URL.createObjectURL(blob)
		try {
			await validateVideo(url)
		} finally {
			URL.revokeObjectURL(url)
		}
	}
	await transaction('readwrite', (store) => store.put(blob, id))
	revisions[id] = (revisions[id] ?? 0) + 1
}

export async function clearInstanceMedia(id: string) {
	await transaction('readwrite', (store) => store.delete(id))
	revisions[id] = (revisions[id] ?? 0) + 1
}
