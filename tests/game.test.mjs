import test from 'node:test'
import assert from 'node:assert/strict'
import { createPublication, createId, isCardValid, isMatch, shuffle, validateDraft, validateGame, createPlayerSession, calculateScore, } from '../src/game.ts'

function card(kind, title, extra = {}) {
  return { id: createId(), kind, title, description: '', image: '', emoji: '', ...extra }
}

function draftWith(mode, first, second) {
  return {
    name: `Test ${mode}`,
    pairs: [{ id: createId(), name: '', difficulty: 'facile', category: '', color: '#818cf8', mode, cards: [first, second] }],
    leaderboard: true,
    nicknamesRequired: false,
    isOpen: true,
  }
}

test('deux images constituent une paire valide', () => {
  const draft = draftWith('image-image', card('image', 'Image A', { image: 'https://example.com/a.jpg' }), card('image', 'Image B', { emoji: '🚗' }))
  assert.deepEqual(validateDraft(draft), [])
  assert.equal(validateGame(createPublication(draft, 1)), true)
})

test('deux textes constituent une paire valide', () => {
  const draft = draftWith('text-text', card('text', 'France'), card('text', 'Paris'))
  assert.deepEqual(validateDraft(draft), [])
})

test('une image associée à un texte constitue une paire valide', () => {
  const draft = draftWith('image-text', card('image', 'Lion', { image: 'https://example.com/lion.jpg' }), card('text', 'Lion'))
  assert.deepEqual(validateDraft(draft), [])
})

test('les cartes personnalisées peuvent être de types différents', () => {
  const draft = draftWith('custom-custom', card('mixed', 'Été', { image: 'https://example.com/sun.jpg' }), card('text', 'Juin', { description: 'Premier mois de l’été dans l’hémisphère nord' }))
  assert.deepEqual(validateDraft(draft), [])
})

test('la validation refuse une carte vide et un jeu sans paire', () => {
  const invalidCard = card('text', '')
  const draft = draftWith('text-text', invalidCard, card('text', 'Valide'))
  assert.ok(validateDraft(draft).some((message) => message.includes('invalide')))
  assert.ok(validateDraft({ ...draft, pairs: [] }).some((message) => message.includes('au moins une paire')))
})

test('les cartes d’une session sont des copies séparées de la publication', () => {
  const draft = draftWith('text-text', card('text', 'Alpha'), card('text', 'Bêta'))
  const publication = createPublication(draft, 1)
  const session = createPlayerSession(publication)
  session.cards[0].content.title = 'Modification locale'
  assert.notEqual(publication.pairs[0].cards[0].title, 'Modification locale')
  assert.equal(session.cards.length, 2)
})

test('seules deux cartes partageant le même identifiant de paire se correspondent', () => {
  const a = { id: 'a', pairId: 'p1', content: card('text', 'A') }
  const b = { id: 'b', pairId: 'p1', content: card('text', 'B') }
  const c = { id: 'c', pairId: 'p2', content: card('text', 'C') }
  assert.equal(isMatch(a, b), true)
  assert.equal(isMatch(a, c), false)
  assert.equal(isMatch(a, a), false)
})

test('le mélange conserve toutes les cartes', () => {
  const values = [1, 2, 3, 4, 5, 6]
  const result = shuffle(values)
  assert.deepEqual([...result].sort(), values)
  assert.notEqual(result, values)
})

test('validation du contenu image, texte et mixte', () => {
  assert.equal(isCardValid(card('image', 'Photo', { image: 'https://example.com/photo.png' })), true)
  assert.equal(isCardValid(card('text', 'Capitale')), true)
  assert.equal(isCardValid(card('mixed', 'Carte', { emoji: '🌍' })), true)
  assert.equal(isCardValid(card('image', '', {})), false)
})

test('le score récompense les paires et pénalise le temps et les coups', () => {
  assert.equal(calculateScore(4, 0, 0), 4000)
  assert.equal(calculateScore(4, 10, 20), 2800)
  assert.equal(calculateScore(1, 100, 1000), 0)
})

test('la validation du lien refuse les sources image non sûres et les identifiants de paire dupliqués', () => {
  const draft = draftWith('image-text', card('image', 'Image', { image: 'javascript:alert(1)' }), card('text', 'Texte'))
  assert.equal(validateGame(createPublication(draft, 1)), false)
  const valid = draftWith('text-text', card('text', 'A'), card('text', 'B'))
  const duplicate = createPublication({ ...valid, pairs: [valid.pairs[0], { ...valid.pairs[0] }] }, 1)
  assert.equal(validateGame(duplicate), false)
})
