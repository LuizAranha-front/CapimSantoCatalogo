import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createAuthComposition,
  createLazyRepositoryLoader,
} from '../../src/composition/createAuthComposition.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

test('env ausente não oferece loader nem carrega composição concreta', () => {
  const composition = createAuthComposition({})

  assert.equal(composition.authAvailable, false)
  assert.equal(composition.repository, null)
  assert.equal(composition.repositoryLoader, null)
  assert.equal(composition.configError.code, 'AUTH_NOT_CONFIGURED')
})

test('env válido prepara loader sem criar repository imediatamente', () => {
  const composition = createAuthComposition({
    VITE_SUPABASE_URL: 'https://example.test',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'public-test-key',
  })

  assert.equal(composition.authAvailable, true)
  assert.equal(composition.repository, null)
  assert.equal(typeof composition.repositoryLoader.load, 'function')
  assert.equal(typeof composition.repositoryLoader.subscribe, 'function')
})

test('loader lazy cria repository uma única vez', async () => {
  let loads = 0
  const repository = { id: 'repository' }
  const loader = createLazyRepositoryLoader(async () => {
    loads += 1
    return repository
  })

  const [first, second] = await Promise.all([loader.load(), loader.load()])
  assert.equal(first, repository)
  assert.equal(second, repository)
  assert.equal(loads, 1)
})

test('erro de dynamic import é publicado uma vez e permanece fail-closed', async () => {
  let loads = 0
  let receivedError = null
  const loader = createLazyRepositoryLoader(async () => {
    loads += 1
    throw new Error('synthetic chunk failure')
  })

  await new Promise((resolve) => {
    loader.subscribe({
      onReady() {
        assert.fail('Repository não deveria ser publicado.')
      },
      onError(error) {
        receivedError = error
        resolve()
      },
    })
  })

  await assert.rejects(loader.load(), /synthetic chunk failure/)
  assert.equal(receivedError.message, 'synthetic chunk failure')
  assert.equal(loads, 1)
})

test('cleanup antes da resolução impede publicação', async () => {
  const pending = deferred()
  const loader = createLazyRepositoryLoader(() => pending.promise)
  let publications = 0
  const cleanup = loader.subscribe({
    onReady() {
      publications += 1
    },
    onError() {
      publications += 1
    },
  })

  cleanup()
  pending.resolve({ id: 'repository' })
  await pending.promise
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(publications, 0)
})

test('sequência StrictMode reutiliza load e publica somente no lifecycle ativo', async () => {
  const pending = deferred()
  let loads = 0
  const repository = { id: 'repository' }
  const loader = createLazyRepositoryLoader(() => {
    loads += 1
    return pending.promise
  })
  let firstLifecyclePublications = 0
  let secondLifecyclePublications = 0

  const stopFirst = loader.subscribe({
    onReady() {
      firstLifecyclePublications += 1
    },
    onError() {},
  })
  stopFirst()
  loader.subscribe({
    onReady(value) {
      assert.equal(value, repository)
      secondLifecyclePublications += 1
    },
    onError() {},
  })

  pending.resolve(repository)
  await pending.promise
  await new Promise((resolve) => setTimeout(resolve, 0))

  assert.equal(loads, 1)
  assert.equal(firstLifecyclePublications, 0)
  assert.equal(secondLifecyclePublications, 1)
})
