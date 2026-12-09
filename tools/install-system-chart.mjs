import { createHash } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const source = 'public-system-chart'
const output = 'dist/system-chart'
const manifestBytes = await readFile(join(source, 'release.json'))
const manifest = JSON.parse(manifestBytes)
const approved = /^(?:index\.html|app\.js|style\.css|data\/index\.json|data\/papers\/[0-9]+\.json|results\/(?:index\.html|[A-Za-z0-9_-]+\.(?:png|svg|json)))$/
const privateText = /(?:\/home\/|\/tmp\/|127\.0\.0\.1|localhost|drive\.google\.com\/file\/d\/|"(?:quote|excerpt|receipt|source_spans|original_pdf|source_pdf_file_id)"\s*:)/i
const credentials = /(?:-----BEGIN .*PRIVATE KEY-----|(?:github_pat_|gh[pousr]_|sk-)[A-Za-z0-9_-]{20,})/
const files = new Map()
let bytes = 0

async function readTree(relative = '') {
  for (const entry of (await readdir(join(source, relative))).sort()) {
    const path = relative ? relative + '/' + entry : entry
    const full = join(source, path)
    const info = await lstat(full)
    if (info.isSymbolicLink()) throw Error('Chart release contains a link')
    if (info.isDirectory()) {
      if (!['data', 'data/papers', 'results'].includes(path)) throw Error('Chart release contains an unexpected directory')
      await readTree(path)
      continue
    }
    if (path === 'release.json') continue
    if (!info.isFile() || !approved.test(path) || !Object.hasOwn(manifest.files, path)) {
      throw Error('Unexpected public Chart file')
    }
    const expected = manifest.files[path]
    if (info.size > 24 * 1024 * 1024 || info.size !== expected.size) throw Error('Invalid Chart file size')
    const data = await readFile(full)
    bytes += data.length
    if (bytes > 80 * 1024 * 1024 || files.size > 3000) throw Error('Chart release exceeds the asset budget')
    if (createHash('sha256').update(data).digest('hex') !== expected.sha256) throw Error('Chart release hash mismatch')
    if (!path.endsWith('.png') && (privateText.test(data.toString()) || credentials.test(data.toString()))) {
      throw Error('Restricted content detected in public Chart')
    }
    files.set(path, data)
  }
}

if (!/^[0-9a-f]{64}$/.test(manifest.checkpoint) || !manifest.files) throw Error('Invalid Chart release manifest')
await readTree()
if (files.size !== Object.keys(manifest.files).length || !files.has('index.html') || !files.has('data/index.json')) {
  throw Error('Incomplete public Chart release')
}
const graph = JSON.parse(files.get('data/index.json'))
if (graph.corpus_preview.checkpoint_sha256 !== manifest.checkpoint ||
    graph.corpus_preview.chart_papers !== graph.sources.length ||
    graph.corpus_preview.chart_relations !== graph.edges.length ||
    graph.edges.some((edge) => edge.status !== 'provisional')) throw Error('Chart index and release scope differ')
for (const source of graph.sources) {
  const shard = files.get(`data/papers/${source.paper_id}.json`)
  if (!shard) throw Error('Missing public source partition')
  const paper = JSON.parse(shard)
  if (paper.source !== source.id || paper.checkpoint !== manifest.checkpoint) throw Error('Wrong public source partition')
}
await mkdir(output)
for (const [path, data] of files) {
  const parent = path.slice(0, path.lastIndexOf('/'))
  if (parent) await mkdir(join(output, parent), { recursive: true })
  await writeFile(join(output, path), data, { flag: 'wx' })
}
await writeFile(join(output, 'release.json'), manifestBytes, { flag: 'wx' })
console.log(`Verified public System Chart: ${graph.sources.length} papers, ${graph.edges.length} provisional relations, ${bytes} bytes`)
