import { calculateScore, createId, createPlayerSession, isCardValid, isPairValid, validateGame } from './game.ts'
import type {
  AdminDraft,
  AppData,
  AppPreferences,
  CardContent,
  Difficulty,
  GamePublication,
  MemoryPair,
  PairMode,
  PlayerSession,
  PublishedState,
  Score,
} from './types'

export const STORAGE_KEYS = {
  draft: 'memory:admin-draft:v2',
  published: 'memory:published-games:v2',
  playerIndex: 'memory:player-sessions:index:v2',
  scores: 'memory:leaderboard:v2',
  preferences: 'memory:preferences:v2',
  legacySession: 'memory-session-v1',
  legacyResults: 'memory-results-v1',
} as const

const PLAYER_SESSION_PREFIX = 'memory:player-session:v2:'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch (error) {
    console.error(`Impossible d'enregistrer ${key} dans localStorage.`, error)
    return false
  }
}

export function createEmptyCard(kind: CardContent['kind'] = 'text', title = ''): CardContent {
  return { id: createId(), kind, title, description: '', image: '', emoji: '' }
}

export function createDefaultDraft(): AdminDraft {
  return {
    name: 'Memory découverte',
    pairs: [],
    leaderboard: true,
    nicknamesRequired: false,
    isOpen: true,
  }
}

function normalizeKind(value: unknown): CardContent['kind'] {
  return value === 'image' || value === 'mixed' ? value : 'text'
}

function normalizeDifficulty(value: unknown): Difficulty {
  return value === 'facile' || value === 'difficile' ? value : 'moyen'
}

function normalizeMode(value: unknown): PairMode {
  return value === 'image-image' || value === 'text-text' || value === 'image-text' ? value : 'custom-custom'
}

function legacyCardToPair(card: Record<string, unknown>, index: number): MemoryPair | null {
  const id = typeof card.id === 'string' ? card.id : createId()
  const title = typeof card.label === 'string' ? card.label : `Paire ${index + 1}`
  const image = typeof card.image === 'string' ? card.image : ''
  const emoji = typeof card.emoji === 'string' ? card.emoji : ''
  const description = typeof card.description === 'string' ? card.description : ''
  const oldType = card.pairType
  const mode: PairMode = oldType === 'image-image' ? 'image-image'
    : oldType === 'definition-definition' ? 'text-text' : 'image-text'

  const imageCard = (): CardContent => ({ ...createEmptyCard('image', title), image, emoji })
  const textCard = (): CardContent => ({ ...createEmptyCard('text', title), description: description || title })
  const cards: [CardContent, CardContent] = mode === 'image-image'
    ? [imageCard(), imageCard()]
    : mode === 'text-text'
      ? [textCard(), textCard()]
      : [imageCard(), textCard()]

  return {
    id, name: title, difficulty: 'facile', category: '', color: '#818cf8', mode, cards,
  }
}

function migrateLegacy(): { draft: AdminDraft; published: PublishedState; scores: Score[] } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.legacySession)
    if (!raw) return null
    const old = JSON.parse(raw) as Record<string, unknown>
    const draftRaw = Array.isArray(old.draftCards) ? old.draftCards : []
    // Un ancien brouillon ne devient jamais une publication par défaut.
    const publishedRaw = Array.isArray(old.publishedCards) ? old.publishedCards : []
    const draftPairs = draftRaw.map((card, index) => legacyCardToPair(card as Record<string, unknown>, index)).filter(Boolean) as MemoryPair[]
    const publishedPairs = publishedRaw.map((card, index) => legacyCardToPair(card as Record<string, unknown>, index)).filter((pair): pair is MemoryPair => Boolean(pair) && isPairValid(pair as MemoryPair))
    const name = typeof old.name === 'string' ? old.name : 'Memory importé'
    const common = {
      name,
      leaderboard: old.leaderboard !== false,
      nicknamesRequired: old.nicknamesRequired === true,
      isOpen: old.open !== false,
    }
    const publication: GamePublication | null = publishedPairs.length ? {
      ...common,
      id: createId(),
      version: 1,
      publishedAt: new Date().toISOString(),
      pairs: publishedPairs,
    } : null
    const fallbackPairs = publication?.pairs ?? []
    const draft: AdminDraft = { ...common, pairs: draftPairs.length ? draftPairs : structuredClone(fallbackPairs) }
    const published: PublishedState = publication
      ? { versions: [publication], activeGameId: publication.id, launchedGameId: publication.isOpen ? publication.id : null }
      : { versions: [], activeGameId: null, launchedGameId: null }
    const oldScoresRaw = readJson<unknown>(STORAGE_KEYS.legacyResults, [])
    const oldScores = Array.isArray(oldScoresRaw) ? oldScoresRaw : []
    const scores: Score[] = oldScores.flatMap((entry): Score[] => {
      if (!entry || typeof entry !== 'object') return []
      const item = entry as Record<string, unknown>
      if (typeof item.id !== 'string' || typeof item.time !== 'number' || !Number.isFinite(item.time)
        || typeof item.moves !== 'number' || !Number.isFinite(item.moves)) return []
      const pairCount = typeof item.pairs === 'number' && Number.isFinite(item.pairs)
        ? item.pairs : publishedPairs.length
      return [{
        id: item.id,
        gameId: publication?.id ?? 'legacy-import',
        gameName: name,
        pseudo: typeof item.pseudo === 'string' ? item.pseudo.slice(0, 24) : 'Joueur',
        time: Math.max(0, Math.floor(item.time)),
        moves: Math.max(0, Math.floor(item.moves)),
        pairs: Math.max(0, Math.floor(pairCount)),
        score: calculateScore(pairCount, item.moves, item.time),
        date: typeof item.date === 'string' ? item.date : new Date().toISOString(),
      }]
    })
    return { draft, published, scores }
  } catch (error) {
    console.warn('Migration des anciennes données Memory impossible :', error)
    return null
  }
}

function validateDraftData(value: unknown): AdminDraft | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Partial<AdminDraft>
  if (typeof source.name !== 'string' || !Array.isArray(source.pairs)) return null
  const pairs = source.pairs.filter((pair): pair is MemoryPair => {
    if (!pair || typeof pair !== 'object') return false
    const candidate = pair as MemoryPair
    return typeof candidate.id === 'string' && Array.isArray(candidate.cards) && candidate.cards.length === 2
      && candidate.cards.every((card) => card && typeof card === 'object' && typeof card.title === 'string')
  }).map((pair) => ({
    ...pair,
    name: typeof pair.name === 'string' ? pair.name : '',
    difficulty: normalizeDifficulty(pair.difficulty),
    category: typeof pair.category === 'string' ? pair.category : '',
    color: typeof pair.color === 'string' ? pair.color : '#818cf8',
    mode: normalizeMode(pair.mode),
    cards: pair.cards.map((card) => ({
      id: typeof card.id === 'string' ? card.id : createId(),
      kind: normalizeKind(card.kind),
      title: typeof card.title === 'string' ? card.title : '',
      description: typeof card.description === 'string' ? card.description : '',
      image: typeof card.image === 'string' ? card.image : '',
      emoji: typeof card.emoji === 'string' ? card.emoji : '',
    })) as [CardContent, CardContent],
  }))
  return {
    name: source.name,
    pairs,
    leaderboard: source.leaderboard !== false,
    nicknamesRequired: source.nicknamesRequired === true,
    isOpen: source.isOpen !== false,
  }
}

function validatePublishedState(value: unknown): PublishedState | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Partial<PublishedState>
  if (!Array.isArray(source.versions)) return null
  const versions = source.versions.filter(validateGame).map((game) => structuredClone(game))
  const activeGameId = typeof source.activeGameId === 'string' && versions.some((game) => game.id === source.activeGameId)
    ? source.activeGameId : versions.at(-1)?.id ?? null
  const launchedGameId = typeof source.launchedGameId === 'string' && versions.some((game) => game.id === source.launchedGameId)
    ? source.launchedGameId : null
  return { versions, activeGameId, launchedGameId }
}

export function loadAppData(): AppData {
  const migrated = migrateLegacy()
  const defaultDraft = createDefaultDraft()
  const draft = validateDraftData(readJson<unknown>(STORAGE_KEYS.draft, null))
    ?? (migrated ? validateDraftData(migrated.draft) : null) ?? defaultDraft
  const migratedPublished = migrated ? validatePublishedState(migrated.published) : null
  const published = validatePublishedState(readJson<unknown>(STORAGE_KEYS.published, null))
    ?? migratedPublished ?? { versions: [], activeGameId: null, launchedGameId: null }
  const scoresRaw = readJson<unknown>(STORAGE_KEYS.scores, null) ?? migrated?.scores ?? []
  const scores: Score[] = Array.isArray(scoresRaw) ? scoresRaw.flatMap((score): Score[] => {
    if (!score || typeof score !== 'object') return []
    const item = score as Partial<Score>
    if (typeof item.id !== 'string' || typeof item.gameId !== 'string' || typeof item.time !== 'number'
      || !Number.isFinite(item.time) || typeof item.moves !== 'number' || !Number.isFinite(item.moves)
      || typeof item.pseudo !== 'string' || typeof item.date !== 'string') return []
    const pairs = typeof item.pairs === 'number' && Number.isFinite(item.pairs) ? item.pairs : 0
    const scoreValue = typeof item.score === 'number' && Number.isFinite(item.score)
      ? item.score : calculateScore(pairs, item.moves, item.time)
    return [{ ...item, pairs, score: scoreValue } as Score]
  }) : []
  const preferencesRaw = readJson<Partial<AppPreferences>>(STORAGE_KEYS.preferences, {})
  const preferences = { soundEnabled: preferencesRaw.soundEnabled !== false }
  const data = { draft, published, scores, preferences }
  writeJson(STORAGE_KEYS.draft, draft)
  writeJson(STORAGE_KEYS.published, published)
  writeJson(STORAGE_KEYS.scores, scores)
  writeJson(STORAGE_KEYS.preferences, preferences)
  return data
}

export function saveAppData(data: AppData): boolean {
  const results = [
    writeJson(STORAGE_KEYS.draft, data.draft),
    writeJson(STORAGE_KEYS.published, data.published),
    writeJson(STORAGE_KEYS.scores, data.scores),
    writeJson(STORAGE_KEYS.preferences, data.preferences),
  ]
  return results.every(Boolean)
}

export function findGameById(state: PublishedState, id: string): GamePublication | undefined {
  return state.versions.find((game) => game.id === id)
}

export function loadPlayerSession(id: string): PlayerSession | null {
  const candidate = readJson<unknown>(`${PLAYER_SESSION_PREFIX}${id}`, null)
  if (!candidate || typeof candidate !== 'object') return null
  const session = candidate as PlayerSession
  if (session.id !== id || !validateGame(session.game) || session.gameId !== session.game.id || !Array.isArray(session.cards)) return null
  const validPairIds = new Set(session.game.pairs.map((pair) => pair.id))
  const cards = session.cards.filter((card) => card && typeof card.id === 'string' && typeof card.pairId === 'string'
    && validPairIds.has(card.pairId) && isCardValid(card.content))
  if (cards.length !== session.cards.length || cards.length !== session.game.pairs.length * 2) return null
  const cardIds = new Set(cards.map((card) => card.id))
  if (cardIds.size !== cards.length) return null
  const pairCounts = new Map<string, number>()
  for (const card of cards) pairCounts.set(card.pairId, (pairCounts.get(card.pairId) ?? 0) + 1)
  if ([...validPairIds].some((pairId) => pairCounts.get(pairId) !== 2)) return null

  const storedMatched = new Set(Array.isArray(session.matchedIds)
    ? session.matchedIds.filter((value): value is string => typeof value === 'string' && cardIds.has(value))
    : [])
  // Répare une sauvegarde partielle en ne conservant que les paires entièrement trouvées.
  const matchedIds = cards.flatMap((card) => {
    const pairCards = cards.filter((candidateCard) => candidateCard.pairId === card.pairId)
    const completePair = pairCards.length === 2 && pairCards.every((candidateCard) => storedMatched.has(candidateCard.id))
    return completePair ? [card.id] : []
  })
  const moves = typeof session.moves === 'number' && Number.isFinite(session.moves) && session.moves >= 0
    ? Math.floor(session.moves) : 0
  const seconds = typeof session.seconds === 'number' && Number.isFinite(session.seconds) && session.seconds >= 0
    ? Math.floor(session.seconds) : 0
  const isFinished = matchedIds.length === cards.length
  const requestedStatus = session.status === 'playing' || session.status === 'finished' ? session.status : 'ready'
  const status = isFinished ? 'finished' : requestedStatus === 'finished' ? (moves > 0 ? 'playing' : 'ready') : requestedStatus
  return {
    ...session,
    cards,
    flippedIds: [],
    matchedIds,
    moves,
    seconds,
    status,
    pseudo: typeof session.pseudo === 'string' ? session.pseudo.slice(0, 24) : '',
  }
}

export function savePlayerSession(session: PlayerSession): boolean {
  return writeJson(`${PLAYER_SESSION_PREFIX}${session.id}`, { ...session, updatedAt: new Date().toISOString() })
}

export function createNewPlayerSession(game: GamePublication, pseudo = ''): PlayerSession {
  const session = createPlayerSession(game, pseudo)
  try { sessionStorage.setItem(`memory:active-player-session:${game.id}`, session.id) } catch { /* le jeu reste jouable sans sessionStorage */ }
  savePlayerSession(session)
  const savedIds = readJson<unknown>(STORAGE_KEYS.playerIndex, [])
  const ids = Array.isArray(savedIds) ? savedIds.filter((item): item is string => typeof item === 'string') : []
  writeJson(STORAGE_KEYS.playerIndex, [...new Set([...ids, session.id])].slice(-100))
  return session
}

export function getOrCreatePlayerSession(game: GamePublication): PlayerSession {
  const tabKey = `memory:active-player-session:${game.id}`
  let id = ''
  try { id = sessionStorage.getItem(tabKey) ?? '' } catch { /* sessionStorage peut être désactivé */ }
  if (id) {
    const existing = loadPlayerSession(id)
    if (existing && existing.gameId === game.id) return existing
  }
  return createNewPlayerSession(game)
}

export function getLatestVersionNumber(state: PublishedState): number {
  return state.versions.reduce((max, game) => Math.max(max, game.version), 0)
}

export function getLaunchedGame(state: PublishedState): GamePublication | undefined {
  return state.launchedGameId ? findGameById(state, state.launchedGameId) : undefined
}
