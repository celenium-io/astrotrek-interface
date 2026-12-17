import { useAppStore } from "@/store/app"
import { useServerURL } from "@/services/config"

const POLL_MS = 2000
const LATEST_LIMIT = 45

let timer = null

export const init = () => {
	const appStore = useAppStore()
	const base = useServerURL()

	const updateBlocks = async (prevHeight, newHeight) => {
		if (!appStore.latestBlocks?.length || !prevHeight) return

		if (newHeight < prevHeight) {
			appStore.latestBlocks = await $fetch(`${base}/block`, {
				query: { stats: true, sort: "desc", limit: LATEST_LIMIT },
			})
			return
		}

		const fresh = await $fetch(`${base}/block`, {
			query: { stats: true, sort: "desc", limit: Math.min(newHeight - prevHeight, LATEST_LIMIT) },
		})
		for (const block of [...fresh].reverse()) {
			if (block.height <= appStore.latestBlocks[0]?.height) continue
			appStore.latestBlocks.unshift(block)
			setTimeout(() => appStore.latestBlocks.pop(), 1000)
		}
	}

	const poll = async () => {
		try {
			const head = await $fetch(`${base}/head`)
			const prevHeight = appStore.lastHead?.last_height
			if (head && head.last_height !== prevHeight) {
				await updateBlocks(prevHeight, head.last_height)
				appStore.lastHead = head
			}
		} catch (e) {
			console.error(e)
		} finally {
			timer = setTimeout(poll, POLL_MS)
		}
	}

	timer = setTimeout(poll, POLL_MS)
}

export const close = () => {
	clearTimeout(timer)
	timer = null
}

export default { init, close }
