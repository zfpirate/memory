import type { AdminDraft, CardContent, GamePublication, MemoryPair, PlayedCard, PlayerSession } from './types'

export function createId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function shuffle<T>(values: readonly T[]): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function createPlayerSession(game: GamePublication, pseudo = ''): PlayerSession {
  const cards: PlayedCard[] = game.pairs.flatMap((pair) => pair.cards.map((content) => ({
    id: createId(),
    pairId: pair.id,
    content: structuredClone(content),
  })))

  return {
    id: createId(),
    gameId: game.id,
    game: structuredClone(game),
    cards: shuffle(cards),
    flippedIds: [],
    matchedIds: [],
    moves: 0,
    seconds: 0,
    status: 'ready',
    pseudo,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

export function isPairValid(pair: MemoryPair): boolean {
  if (!pair || typeof pair !== 'object' || !Array.isArray(pair.cards) || pair.cards.length !== 2) return false
  if (typeof pair.id !== 'string' || typeof pair.name !== 'string' || typeof pair.category !== 'string'
    || typeof pair.color !== 'string' || !['facile', 'moyen', 'difficile'].includes(pair.difficulty)
    || !['image-image', 'text-text', 'image-text', 'custom-custom'].includes(pair.mode)) return false
  return pair.cards.every((card) => isCardValid(card))
}

export function isSafeImageSource(source: string): boolean {
  if (!source) return true
  if (source.startsWith('data:')) return /^data:image\/(png|jpeg|webp|gif);base64,/i.test(source)
  try {
    const url = new URL(source)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export function isCardValid(card: CardContent): boolean {
  if (!card || typeof card !== 'object') return false
  if (typeof card.id !== 'string' || typeof card.title !== 'string' || typeof card.description !== 'string'
    || typeof card.image !== 'string' || typeof card.emoji !== 'string') return false
  if (card.kind !== 'image' && card.kind !== 'text' && card.kind !== 'mixed') return false
  const title = card.title
  const description = card.description
  const image = card.image
  const emoji = card.emoji
  const hasText = Boolean(title.trim() || description.trim())
  const hasImage = Boolean(image.trim() || emoji.trim())
  if (image.trim() && !isSafeImageSource(image)) return false
  if (card.kind === 'image') return hasImage
  if (card.kind === 'text') return hasText
  return hasImage || hasText
}

export function validateGame(game: unknown): game is GamePublication {
  if (!game || typeof game !== 'object') return false
  const candidate = game as Partial<GamePublication>
  return typeof candidate.id === 'string'
    && candidate.id.length > 0
    && typeof candidate.name === 'string'
    && candidate.name.trim().length > 0
    && Number.isInteger(candidate.version) && Number(candidate.version) > 0
    && typeof candidate.publishedAt === 'string'
    && typeof candidate.leaderboard === 'boolean'
    && typeof candidate.nicknamesRequired === 'boolean'
    && typeof candidate.isOpen === 'boolean'
    && Array.isArray(candidate.pairs)
    && candidate.pairs.length > 0
    && (() => {
      const pairIds = new Set<string>()
      return candidate.pairs!.every((pair) => {
        if (!pair || typeof pair !== 'object' || !isPairValid(pair as MemoryPair)) return false
        const id = (pair as MemoryPair).id
        if (pairIds.has(id)) return false
        pairIds.add(id)
        return true
      })
    })()
}

export function validateDraft(draft: AdminDraft): string[] {
  const errors: string[] = []
  if (!draft.name.trim()) errors.push('Le nom du jeu est obligatoire.')
  if (draft.pairs.length === 0) errors.push('Ajoute au moins une paire avant de publier.')
  const seenPairIds = new Set<string>()
  draft.pairs.forEach((pair, index) => {
    if (!isPairValid(pair)) errors.push(`La paire ${index + 1} contient une carte vide ou invalide.`)
    if (pair && seenPairIds.has(pair.id)) errors.push(`La paire ${index + 1} possède un identifiant dupliqué.`)
    if (pair) seenPairIds.add(pair.id)
  })
  return errors
}

export function createPublication(draft: AdminDraft, version: number): GamePublication {
  return {
    ...structuredClone(draft),
    id: createId(),
    version,
    publishedAt: new Date().toISOString(),
  }
}

export function calculateScore(pairCount: number, moves: number, seconds: number): number {
  const base = Math.max(0, pairCount) * 1000
  return Math.max(0, Math.round(base - Math.max(0, moves) * 100 - Math.max(0, seconds) * 10))
}

export function isMatch(first: PlayedCard, second: PlayedCard): boolean {
  return first.pairId === second.pairId && first.id !== second.id
}

export function getCardLabel(card: CardContent): string {
  return card.title.trim() || card.description.trim() || 'Carte mémoire'
}
