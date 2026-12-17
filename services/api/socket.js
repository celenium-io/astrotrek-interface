/** Services */
import { useSocketURL } from "../config"
import SocketMock from "./socketMock"

/** Store */
import { useAppStore } from "@/store/app"

export let socket = null

export const init = () => {
	if (useRuntimeConfig().public.SHOWCASE) return SocketMock.init()
	
	const url = useSocketURL()
	if (!url) return

	const appStore = useAppStore()

	socket = new WebSocket(url)

	socket.addEventListener("open", (e) => {
		/** Head Subscription */
		socket.send(
			JSON.stringify({
				method: "subscribe",
				body: {
					channel: "head",
				},
			}),
		)

		/** Blocks Subscription */
		socket.send(
			JSON.stringify({
				method: "subscribe",
				body: {
					channel: "blocks",
				},
			}),
		)
	})

	socket.addEventListener("message", (e) => {
		const data = JSON.parse(e.data)
		if (data.channel === 'head') {
			appStore.lastHead = data.body;
		} else if (data.channel === 'blocks') {
			appStore.latestBlocks.unshift(data.body);
			setTimeout(() => {
				appStore.latestBlocks.pop();
			}, 1000);
		}
	})
}

export const close = () => {
	SocketMock.close()
	socket?.close()
}

export default { init, close }
