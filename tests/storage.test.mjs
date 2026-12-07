import test from 'node:test'
import assert from 'node:assert/strict'

class MemoryStorage {
  data = new Map()
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null }
  setItem(key, value) { this.data.set(String(key), String(value)) }
  removeItem(key) { this.data.delete(key) }
  clear() { this.data.clear() }
}

const local = new MemoryStorage()
globalThis.localStorage = local
globalThis.sessionStorage = new MemoryStorage()

const storage = await import('../src/storage.ts')
const game = await import('../src/game.ts')

function seedPublishedGame() {
  const makeCard = (title) => ({ id: game.createId(), kind: 'text', title, description: '', image: '', emoji: '' })
  const draft = {
    name: 'Test localStorage',
    pairs: [
      { id: game.createId(), name: '', difficulty: 'facile', category: '', color: '#818cf8', mode: 'text-text', cards: [makeCard('A'), makeCard('B')] },
      { id: game.createId(), name: '', difficulty: 'moyen', category: '', color: '#818cf8', mode: 'text-text', cards: [makeCard('C'), makeCard('D')] },
    ],
    leaderboard: true,
    nicknamesRequired: false,
    isOpen: true,
  }
  return game.createPublication(draft, 1)
}

test('les anciennes données localStorage sont migrées sans perdre le contenu utile', () => {
  local.clear()
  local.setItem('memory-session-v1', JSON.stringify({
    id: 'legacy', name: 'Ancien Memory', open: true, leaderboard: true, nicknamesRequired: false,
    draftCards: [{ id: 'old-1', emoji: '🐈', label: 'Chat', description: 'Animal domestique', pairType: 'image-definition' }],
    publishedCards: [{ id: 'old-1', emoji: '🐈', label: 'Chat', description: 'Animal domestique', pairType: 'image-definition' }],
  }))
  local.setItem('memory-results-v1', JSON.stringify([{ id: 'score-old', sessionId: 'legacy', pseudo: 'Sam', time: 25, moves: 8, pairs: 1, date: '2026-01-01T10:00:00.000Z' }]))
  const migrated = storage.loadAppData()
  assert.equal(migrated.draft.name, 'Ancien Memory')
  assert.equal(migrated.draft.pairs[0].cards[0].emoji, '🐈')
  assert.equal(migrated.published.versions.length, 1)
  assert.equal(migrated.scores[0].pseudo, 'Sam')
  assert.ok(local.getItem(storage.STORAGE_KEYS.draft))
  assert.ok(local.getItem(storage.STORAGE_KEYS.published))
})

test('une actualisation restaure la progression et deux onglets obtiennent des sessions distinctes', () => {
  local.clear()
  const publication = seedPublishedGame()
  globalThis.sessionStorage = new MemoryStorage()
  const first = storage.getOrCreatePlayerSession(publication)
  first.moves = 2
  first.seconds = 17
  const completedPair = first.cards.filter((card) => card.pairId === publication.pairs[0].id)
  first.matchedIds = completedPair.map((card) => card.id)
  first.flippedIds = [first.cards[2].id]
  storage.savePlayerSession(first)

  const restored = storage.getOrCreatePlayerSession(publication)
  assert.equal(restored.id, first.id)
  assert.equal(restored.moves, 2)
  assert.equal(restored.seconds, 17)
  assert.equal(restored.matchedIds.length, 2)
  assert.deepEqual(restored.flippedIds, [])

  globalThis.sessionStorage = new MemoryStorage()
  const second = storage.getOrCreatePlayerSession(publication)
  assert.notEqual(second.id, first.id)
  second.cards[0].content.title = 'Modification du second joueur'
  assert.notEqual(restored.cards[0].content.title, 'Modification du second joueur')
  assert.notEqual(publication.pairs[0].cards[0].title, 'Modification du second joueur')
})

test('rejouer crée un nouvel identifiant de session pour conserver plusieurs scores', () => {
  local.clear()
  globalThis.sessionStorage = new MemoryStorage()
  const publication = seedPublishedGame()
  const first = storage.getOrCreatePlayerSession(publication)
  const restarted = storage.createNewPlayerSession(publication, 'Alex')
  assert.notEqual(first.id, restarted.id)
  assert.equal(restarted.pseudo, 'Alex')
  assert.equal(storage.getOrCreatePlayerSession(publication).id, restarted.id)
})

test('un premier démarrage conserve un brouillon mais ne crée aucune publication implicite', () => {
  local.clear()
  const initial = storage.loadAppData()
  assert.equal(initial.draft.pairs.length, 0)
  assert.equal(initial.published.versions.length, 0)
  assert.equal(initial.published.activeGameId, null)
  assert.equal(initial.published.launchedGameId, null)
})


test('la migration d’un ancien brouillon seul ne crée pas de publication fictive', () => {
  local.clear()
  local.setItem('memory-session-v1', JSON.stringify({
    id: 'legacy-draft-only', name: 'Brouillon à terminer', open: true,
    draftCards: [{ id: 'draft-only', emoji: '🌍', label: 'Terre', description: 'Planète', pairType: 'image-definition' }],
  }))
  const migrated = storage.loadAppData()
  assert.equal(migrated.draft.name, 'Brouillon à terminer')
  assert.equal(migrated.draft.pairs.length, 1)
  assert.equal(migrated.published.versions.length, 0)
  assert.equal(migrated.published.launchedGameId, null)
})

test('une session corrompue avec des cartes dupliquées est refusée', () => {
  local.clear()
  globalThis.sessionStorage = new MemoryStorage()
  const publication = seedPublishedGame()
  const session = storage.getOrCreatePlayerSession(publication)
  session.cards[1].id = session.cards[0].id
  local.setItem(`memory:player-session:v2:${session.id}`, JSON.stringify(session))
  assert.equal(storage.loadPlayerSession(session.id), null)
})
