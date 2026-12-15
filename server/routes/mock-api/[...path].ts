/**
 * Fake API for showcase mode. Returns data from JSON fixtures instead of real API.
 * Fixtures: server/assets/mocks/<path>.json
 *   /block/123/txs → mocks/block/123/txs.json
 *   if no such file exists → mocks/block/_/txs.json (general fixture for any id)
 */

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
			if (key === "time" && typeof v === "string" && !Number.isNaN(Date.parse(v))) {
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
	if (!useRuntimeConfig(event).public.showcase) {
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
	const fallback = pattern.map((s, i) => (s.startsWith(":") ? "_" : segments[i])).join("/")

	let data = await storage.getItem<any>(`mocks/${path}.json`)
	if (data === null && fallback !== path) data = await storage.getItem<any>(`mocks/${fallback}.json`)

	if (data === null) {
		console.warn(`[mock-api] no fixture for /${path} (tried mocks/${path}.json, mocks/${fallback}.json)`)
		throw createError({ statusCode: 404, statusMessage: `No fixture for /${path}` })
	}

	if (Array.isArray(data)) {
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
