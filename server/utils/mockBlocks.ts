type Row = [number, string, number | null, number, number, number]
type BlocksIndex = { from: number; to: number; rows: Row[]; proposers: Record<string, any>; template: any }

let cache: BlocksIndex | null = null

export const getBlocksIndex = async () => {
	if (!cache) cache = await useStorage("assets:server").getItem<BlocksIndex>("mocks/_blocks_index.json")
	return cache!
}

const fakeHash = (height: number, salt = "") => {
	let x = height >>> 0
	for (const c of salt) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0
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
	(row[5] > 0 && (await useStorage("assets:server").getItem(`mocks/block/${row[0]}.json`))) || synthesize(row, idx)

export const getMockBlock = async (height: number) => {
	const idx = await getBlocksIndex()
	if (!Number.isInteger(height) || height < 1 || height > idx.to) return null

	const row = idx.rows[idx.to - height]
	if (row && row[0] === height) return blockFromRow(row, idx)
    
    const stored = await useStorage("assets:server").getItem(`mocks/block/${height}.json`)
	if (stored) return stored
    
	const newest = idx.rows[0]
	const oldest = idx.rows[idx.rows.length - 1]
	const avgMs = (Date.parse(newest[1]) - Date.parse(oldest[1])) / (idx.rows.length - 1)
	const time = new Date(Date.parse(newest[1]) - (idx.to - height) * avgMs).toISOString()

	const proposerIds = Object.keys(idx.proposers)
	const proposerId = Number(proposerIds[height % proposerIds.length])

	return synthesize([height, time, proposerId, Math.round(avgMs), idx.template.stats.bytes_in_block, 0], idx)
}

export const listMockBlocks = async (query: Record<string, any>) => {
	const idx = await getBlocksIndex()
	const rows = query.sort === "asc" ? [...idx.rows].reverse() : idx.rows
	const offset = Number(query.offset) || 0
	const limit = Number(query.limit) || 10
	return Promise.all(rows.slice(offset, offset + limit).map((r) => blockFromRow(r, idx)))
}
