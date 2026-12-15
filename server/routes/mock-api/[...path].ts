/**
 * Fake API for showcase mode. Returns data from JSON fixtures instead of real API.
 * Fixtures: server/assets/mocks/<path>.json
 *   /block/123/txs → mocks/block/123/txs.json
 *   if no such file exists → mocks/block/_/txs.json (general fixture for any id)
 */

import { getMockBlock, listMockBlocks } from "~/server/utils/mockBlocks"

const ROUTES = [
	// main
	"head", "constants", "asset", "enums", "search",
	// block
	"block", "block/count", "block/:height", "block/:height/txs", "block/:height/actions", "block/:height/prices",
	// tx
	"tx", "tx/count", "tx/:hash", "tx/:hash/actions", "tx/:hash/fees",
	// address
	"address", "address/:hash", "address/:hash/txs", "address/:hash/actions", "address/:hash/fees",
	"address/:hash/rollups", "address/:hash/roles", "address/:hash/deposits",
	// rollup
	"rollup", "rollup/:hash", "rollup/:hash/all_actions", "rollup/:hash/addresses",
	"rollup/:hash/bridges", "rollup/:hash/deposits", "action/:id",
	// app
	"app", "app/:slug",
	// validators
	"validators", "validators/:id", "validators/:id/blocks", "validators/:id/uptime",
	// price
	"price", "price/:pair", "price/:pair/series/:tf",
	// stats
	"stats/series/:name/:tf", "stats/rollup/series/:id/:name/:tf",
]

const PATTERNS = ROUTES.map((r) => r.split("/"))

const matchRoute = (segments: string[]) => {
	const candidates = PATTERNS.filter(
		(p) => p.length === segments.length && p.every((s, i) => s.startsWith(":") || s === segments[i]),
	)
	candidates.sort((a, b) => a.filter((s) => s.startsWith(":")).length - b.filter((s) => s.startsWith(":")).length)
	return candidates[0]
}

const shiftTime = (value: any, delta: number): any => {
	if (Array.isArray(value)) return value.map((v) => shiftTime(v, delta))
	if (value && typeof value === "object") {
		const result: Record<string, any> = {}
		for (const [key, v] of Object.entries(value)) {
            if ((key === "time" || key.endsWith("_time")) && typeof v === "string" && !Number.isNaN(Date.parse(v))) {
				result[key] = new Date(Date.parse(v) + delta).toISOString()
			} else {
				result[key] = shiftTime(v, delta)
			}
		}
		return result
	}
	return value
}

export default defineEventHandler(async (event) => {
	if (!useRuntimeConfig(event).public.SHOWCASE) {
		throw createError({ statusCode: 404 })
	}

	const path = (getRouterParam(event, "path") || "").replace(/\/+$/, "")
	const segments = path.split("/")
	const pattern = matchRoute(segments)

	if (!pattern) {
		console.warn(`[mock-api] unknown route: /${path}`)
		throw createError({ statusCode: 404, statusMessage: `Unknown mock route: /${path}` })
	}

	const storage = useStorage("assets:server")
    const routeKey = pattern.join("/")
	let data: any = null
	let paginated = false

    if (routeKey === "block") {
		data = await listMockBlocks(getQuery(event))
		paginated = true
	} else if (routeKey === "block/:height") {
		data = await getMockBlock(Number(segments[1]))
	} else {
		let suffix = ""
		if (routeKey === "rollup/:hash/all_actions") {
			const q = getQuery(event)
			const bridge = q.bridge_actions !== "false"
			const rollup = q.rollup_actions !== "false"
			suffix = bridge && !rollup ? "_bridge" : !bridge && rollup ? "_rollup" : ""
		}
		const fallback = pattern.map((s, i) => (s.startsWith(":") ? "_" : segments[i])).join("/")
		data = await storage.getItem<any>(`mocks/${path}${suffix}.json`)
		if (data === null && fallback !== path) data = await storage.getItem<any>(`mocks/${fallback}${suffix}.json`)
	}

	if (data === null) {
		console.warn(`[mock-api] no fixture for /${path} (tried mocks/${path}.json)`)
		throw createError({ statusCode: 404, statusMessage: `No fixture for /${path}` })
	}

    if (routeKey === "tx" && Array.isArray(data)) {
		const q = getQuery(event)
		if (q.height) data = data.filter((t: any) => t.height === Number(q.height))
		if (q.status) data = data.filter((t: any) => t.status === q.status)
		if (q.action_types) {
			const types = String(q.action_types).split(",")
			data = data.filter((t: any) => t.action_types?.some((a: string) => types.includes(a)))
		}
	}

	if (Array.isArray(data) && !paginated) {
		const query = getQuery(event)
		if (query.sort === "asc") data = [...data].reverse()
		const offset = Number(query.offset) || 0
		const limit = Number(query.limit) || data.length
		data = data.slice(offset, offset + limit)
	}

	const meta = await storage.getItem<{ capturedAt: string }>("mocks/_meta.json")
	if (meta?.capturedAt) {
		data = shiftTime(data, Date.now() - Date.parse(meta.capturedAt))
	}

	return data
})
