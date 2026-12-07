import test from 'node:test'
import assert from 'node:assert/strict'
import { createId, createPublication } from '../src/game.ts'
import { decodeGameFromLink, encodeGameForLink } from '../src/share.ts'

function makeGame() {
  const card = (kind, title, extras = {}) => ({ id: createId(), kind, title, description: '', image: '', emoji: '', ...extras })
  const draft = {
    name: 'Capitales',
    pairs: [{
      id: createId(), name: 'France', difficulty: 'facile', category: 'Géographie', color: '#818cf8', mode: 'image-text',
      cards: [card('image', 'France', { emoji: '🇫🇷' }), card('text', 'Paris', { description: 'Capitale de la France' })],
    }],
    leaderboard: true,
    nicknamesRequired: false,
    isOpen: true,
  }
  return createPublication(draft, 3)
}

test('un lien de partage permet de reconstruire exactement la version publiée', async () => {
  const game = makeGame()
  const payload = await encodeGameForLink(game)
  const decoded = await decodeGameFromLink(payload)
  assert.deepEqual(decoded, game)
})

test('les configurations contenant de longues descriptions peuvent être compressées', async () => {
  const game = makeGame()
  game.pairs[0].cards[1].description = 'Description pédagogique '.repeat(400)
  const payload = await encodeGameForLink(game)
  assert.ok(payload.startsWith('q.') || payload.startsWith('m.') || payload.startsWith('z.') || payload.startsWith('j.'))
  const decoded = await decodeGameFromLink(payload)
  assert.equal(decoded.pairs[0].cards[1].description, game.pairs[0].cards[1].description)
  if (typeof CompressionStream !== 'undefined') assert.ok(payload.length < JSON.stringify(game).length)
})

test('un lien tronqué ou une publication invalide est refusé', async () => {
  await assert.rejects(() => decodeGameFromLink('not-a-valid-payload'))
  await assert.rejects(() => decodeGameFromLink('j.' + btoa('{"id":"x","pairs":[]}').replace(/=/g, '')))
})
