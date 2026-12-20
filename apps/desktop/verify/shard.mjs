export function parseShard(text) {
  const match = /^(\d+)\/(\d+)$/.exec(text);
  const index = match ? Number(match[1]) : 0;
  const total = match ? Number(match[2]) : 0;
  if (total < 1 || index < 1 || index > total) {
    throw new Error(`--shard takes <index>/<total> with 1 <= index <= total, like --shard=1/2. Got: ${JSON.stringify(text)}`);
  }
  return { index, total };
}

export function shardOf(names, { index, total }) {
  const start = Math.floor(((index - 1) * names.length) / total);
  const end = Math.floor((index * names.length) / total);
  return names.slice(start, end);
}
