type Row = [number, string, number | null, number, number, number] // height, time, proposer_id, block_time, bytes, tx_count
type RawIndex = { from: number; to: number; rows: Row[]; proposers: Record<string, any>; template: any }
type BlocksIndex = RawIndex & {
	asc: Row[]
	offsets: number[]
	txPrefix: number[]
	fromMs: number
	toMs: number
	avgMs: number
	period: number
}
export type Clock = { idx: BlocksIndex; now: number; k: number; pos: number; headAsc: number }

let cache: BlocksIndex | null = null

export const getBlocksIndex = async (): Promise<BlocksIndex> => {
	if (cache) return cache

	const raw = await useStorage("assets:server").getItem<RawIndex>("mocks/_blocks_index.json")
	if (!raw) throw createError({ statusCode: 500, statusMessage: "mocks/_blocks_index.json not found" })

	const asc = [...raw.rows].reverse()
	const fromMs = Date.parse(asc[0][1])
	const toMs = Date.parse(asc[asc.length - 1][1])
	const avgMs = (toMs - fromMs) / (asc.length - 1)
	let sum = 0

	cache = {
		...raw,
		asc,
		offsets: asc.map((r) => Date.parse(r[1]) - fromMs),
		txPrefix: asc.map((r) => (sum += r[5])),
		fromMs,
		toMs,
		avgMs,
		period: toMs - fromMs + avgMs,
	}

	return cache
}

export const getClock = async (now = Date.now()): Promise<Clock> => {
	const idx = await getBlocksIndex()
	const k = Math.floor((now - idx.fromMs) / idx.period)
	const pos = now - idx.fromMs - k * idx.period

	let lo = 0
	let hi = idx.offsets.length - 1
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1
		if (idx.offsets[mid] <= pos) lo = mid
		else hi = mid - 1
	}

	return { idx, now, k, pos, headAsc: lo }
}

export const mapTime = (t: number, c: Clock) => {
	const { idx } = c
	if (t >= idx.fromMs && t < idx.fromMs + idx.period) {
		return t + (t - idx.fromMs <= c.pos ? c.k : c.k - 1) * idx.period
	}

	return t + Math.min(c.k - 1, Math.floor((c.now - t) / idx.period)) * idx.period
}

const fakeHash = (height: number, salt = "") => {
	let x = height >>> 0
	for (const ch of salt) x = Math.imul(x ^ ch.charCodeAt(0), 16777619) >>> 0
	x = (x ^ 0x9e3779b9) >>> 0 || 1
	let out = ""
	for (let i = 0; i < 8; i++) {
		x ^= x << 13; x ^= x >>> 17; x ^= x << 5; x >>>= 0
		out += x.toString(16).padStart(8, "0")
	}

	return out.toUpperCase()
}

const synthesize = (row: Row, idx: BlocksIndex) => {
	const [height, time, proposerId, blockTime, bytes, txCount] = row
	const t = idx.template

	return {
		...t,
		id: height + (t.id - t.height),
		height,
		time,
		hash: fakeHash(height),
		parent_hash: fakeHash(height - 1),
		last_commit_hash: fakeHash(height, "commit"),
		app_hash: fakeHash(height, "app"),
		action_types: [],
		proposer: idx.proposers[String(proposerId)] ?? t.proposer,
		stats: { ...t.stats, tx_count: txCount, block_time: blockTime, bytes_in_block: bytes },
	}
}

const blockFromRow = async (row: Row, idx: BlocksIndex) =>
	(row[5] > 0 && (await useStorage("assets:server").getItem<any>(`mocks/block/${row[0]}.json`))) || synthesize(row, idx)

export const getMockBlock = async (height: number) => {
	const idx = await getBlocksIndex()
	if (!Number.isInteger(height) || height < 1 || height > idx.to) return null

	const row = idx.rows[idx.to - height]
	if (row && row[0] === height) return blockFromRow(row, idx)

	const stored = await useStorage("assets:server").getItem(`mocks/block/${height}.json`)
	if (stored) return stored

	const time = new Date(idx.toMs - (idx.to - height) * idx.avgMs).toISOString()
	const proposerIds = Object.keys(idx.proposers)
	const proposerId = Number(proposerIds[height % proposerIds.length])

	return synthesize([height, time, proposerId, Math.round(idx.avgMs), idx.template.stats.bytes_in_block, 0], idx)
}

export const listMockBlocks = async (query: Record<string, any>, c: Clock) => {
	const { idx } = c
	const n = idx.asc.length
	const at = (p: number) => idx.asc[(((c.headAsc - p) % n) + n) % n] // p = 0 — самый свежий
	const desc = query.sort !== "asc"
	const offset = Number(query.offset) || 0
	const limit = Number(query.limit) || 10

	const rows: Row[] = []
	for (let p = offset; p < Math.min(n, offset + limit); p++) rows.push(at(desc ? p : n - 1 - p))

	return Promise.all(rows.map((r) => blockFromRow(r, idx)))
}

export const getMockHead = async (c: Clock, base: any) => {
	const { idx } = c
	const row = idx.asc[c.headAsc]
	const block = await blockFromRow(row, idx)
	const txPerCycle = idx.txPrefix[idx.txPrefix.length - 1]

	return {
		...(base || {}),
		last_height: row[0],
		hash: String(block.hash).toLowerCase(),
		last_time: row[1], // сдвинется общим mapTime, как и всё остальное
		total_tx: (base?.total_tx || 0) + c.k * txPerCycle + idx.txPrefix[c.headAsc],
		synced: true,
	}
}
