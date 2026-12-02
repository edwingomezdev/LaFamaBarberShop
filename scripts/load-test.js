// Prueba de lectura controlada: genera tráfico HTTP sin crear ni modificar citas.
// Por seguridad solo acepta localhost; para un entorno de pruebas remoto se exige --allow-remote.
const { performance } = require('node:perf_hooks')

const args = process.argv.slice(2)
const allowRemote = args.includes('--allow-remote')
const getArg = (name, fallback) => {
  const value = args.find((arg) => arg.startsWith(`${name}=`))
  return value ? value.slice(name.length + 1) : fallback
}
const base = new URL(getArg('--base', process.env.LOAD_TEST_BASE_URL || 'http://localhost:3000'))
const concurrency = Math.min(50, Math.max(1, Number(getArg('--concurrency', process.env.LOAD_TEST_CONCURRENCY || 5))))
const durationSeconds = Math.min(120, Math.max(1, Number(getArg('--seconds', process.env.LOAD_TEST_SECONDS || 20))))
const paths = (process.env.LOAD_TEST_PATHS || '/api/servicios,/api/barberos,/api/imagenes/carrusel')
  .split(',').map((path) => path.trim()).filter(Boolean)

if (!['http:', 'https:'].includes(base.protocol)) throw new Error('La URL base debe usar HTTP o HTTPS.')
if (!allowRemote && !['localhost', '127.0.0.1', '::1'].includes(base.hostname)) {
  throw new Error('La prueba solo permite localhost. Usa un entorno de staging aislado y agrega --allow-remote para habilitarlo.')
}
if (!Number.isFinite(concurrency) || !Number.isFinite(durationSeconds) || paths.length === 0) {
  throw new Error('Parámetros inválidos; revisa concurrencia, duración y rutas.')
}

const samples = []
let completed = 0
let failed = 0
let active = true
let requestIndex = 0
let fatalNetworkError = ''
const errorKinds = new Map()
const stopAt = Date.now() + durationSeconds * 1000

const worker = async () => {
  while (active && Date.now() < stopAt) {
    const path = paths[requestIndex++ % paths.length]
    const started = performance.now()
    try {
      const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(10000) })
      await response.arrayBuffer()
      if (!response.ok) {
        failed += 1
        errorKinds.set(`HTTP ${response.status}`, (errorKinds.get(`HTTP ${response.status}`) || 0) + 1)
      }
    } catch (error) {
      failed += 1
      const causeCode = error?.cause?.code || error?.name || 'network error'
      errorKinds.set(causeCode, (errorKinds.get(causeCode) || 0) + 1)
      if (['ECONNREFUSED', 'EACCES', 'ENETUNREACH', 'ENOTFOUND'].includes(causeCode)) {
        fatalNetworkError ||= `${causeCode}: ${error.cause?.message || error.message}`
        active = false
      }
    } finally {
      samples.push(performance.now() - started)
      completed += 1
    }
  }
}

const main = async () => {
  const ticker = setTimeout(() => { active = false }, durationSeconds * 1000)
  console.log(`GET-only load check → ${base.origin} | workers=${concurrency} | duration=${durationSeconds}s`)
  console.log(`Paths: ${paths.join(', ')}`)
  await Promise.all(Array.from({ length: concurrency }, worker))
  clearTimeout(ticker)
  const sorted = samples.sort((a, b) => a - b)
  const percentile = (p) => sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]) : 0
  console.log(`Requests: ${completed}; non-2xx/network errors: ${failed}`)
  if (errorKinds.size) console.log(`Error breakdown: ${[...errorKinds].map(([name, count]) => `${name}=${count}`).join(', ')}`)
  if (fatalNetworkError) console.log(`Stopped early because the target could not be reached: ${fatalNetworkError}`)
  console.log(`Latency ms: p50=${percentile(.50)} p95=${percentile(.95)} max=${Math.round(sorted.at(-1) || 0)}`)
  console.log(`Approx. throughput: ${(completed / durationSeconds).toFixed(1)} req/s`)
  if (failed) process.exitCode = 1
}

main().catch((error) => { console.error(error.message); process.exitCode = 1 })
