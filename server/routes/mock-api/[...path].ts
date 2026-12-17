/**
 * Fake API for showcase mode. Returns data from JSON fixtures instead of real API.
 * Fixtures: server/assets/mocks/<path>.json
 *   /block/123/txs → mocks/block/123/txs.json
 *   if no such file exists → mocks/block/_/txs.json (general fixture for any id)
 */

import { getClock, getMockBlock, getMockHead, listMockBlocks, mapTime } from "~/server/utils/mockBlocks"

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

const shiftTime = (value: any, map: (t: number) => number): any => {
	if (Array.isArray(value)) return value.map((v) => shiftTime(v, map))
	if (value && typeof value === "object") {
		const result: Record<string, any> = {}
		for (const [key, v] of Object.entries(value)) {
			if ((key === "time" || key.endsWith("_time")) && typeof v === "string" && !Number.isNaN(Date.parse(v))) {
				result[key] = new Date(map(Date.parse(v))).toISOString()
			} else {
				result[key] = shiftTime(v, map)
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
	const query = getQuery(event)
	const clock = await getClock()
	let data: any = null
	let paginated = false

	if (routeKey === "head") {
		data = await getMockHead(clock, await storage.getItem<any>("mocks/head.json"))
	} else if (routeKey === "block") {
		data = await listMockBlocks(query, clock)
		paginated = true
	} else if (routeKey === "block/:height") {
		data = await getMockBlock(Number(segments[1]))
	} else {
		let suffix = ""
		if (routeKey === "rollup/:hash/all_actions") {
			const bridge = query.bridge_actions !== "false"
			const rollup = query.rollup_actions !== "false"
			suffix = bridge && !rollup ? "_bridge" : !bridge && rollup ? "_rollup" : ""
		}
		const fallback = pattern.map((s, i) => (s.startsWith(":") ? "_" : segments[i])).join("/")
		data = await storage.getItem<any>(`mocks/${path}${suffix}.json`)
		if (data === null && fallback !== path) data = await storage.getItem<any>(`mocks/${fallback}${suffix}.json`)
	}

	if (data === null) {
		console.warn(`[mock-api] no fixture for /${path}`)
		throw createError({ statusCode: 404, statusMessage: `No fixture for /${path}` })
	}

	if (routeKey === "tx" && Array.isArray(data)) {
		if (query.height) data = data.filter((t: any) => t.height === Number(query.height))
		if (query.status) data = data.filter((t: any) => t.status === query.status)
		if (query.action_types) {
			const types = String(query.action_types).split(",")
			data = data.filter((t: any) => t.action_types?.some((a: string) => types.includes(a)))
		}
	}

	const isSeries = routeKey.startsWith("stats/") || routeKey === "price/:pair/series/:tf"
	if (isSeries) {
		const HOUR = 3_600_000
		const delta = Math.round((clock.k * clock.idx.period) / HOUR) * HOUR
		data = shiftTime(data, (t) => t + delta)
		if (Array.isArray(data)) {
			const from = query.from ? Number(query.from) * 1000 : -Infinity
			const to = Math.min(query.to ? Number(query.to) * 1000 : Infinity, clock.now)
			data = data.filter((p: any) => {
				if (!p?.time) return true
				const t = Date.parse(p.time)
				return t >= from && t <= to
			})
		}
	} else {
		data = shiftTime(data, (t) => mapTime(t, clock))
	}

	if (Array.isArray(data) && !paginated) {
		if (!isSeries && data.length && data.every((i: any) => typeof i?.time === "string")) {
			data = [...data].sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
		}
		if (query.sort === "asc") data = [...data].reverse()
		const offset = Number(query.offset) || 0
		const limit = Number(query.limit) || data.length
		data = data.slice(offset, offset + limit)
	}

	return data
})
