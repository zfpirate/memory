export type CardKind = 'image' | 'text' | 'mixed'
export type PairMode = 'image-image' | 'text-text' | 'image-text' | 'custom-custom'
export type Difficulty = 'facile' | 'moyen' | 'difficile'

export interface CardContent {
  id: string
  kind: CardKind
  title: string
  description: string
  image: string
  emoji: string
}

export interface MemoryPair {
  id: string
  name: string
  difficulty: Difficulty
  category: string
  color: string
  mode: PairMode
  cards: [CardContent, CardContent]
}

export interface AdminDraft {
  name: string
  pairs: MemoryPair[]
  leaderboard: boolean
  nicknamesRequired: boolean
  isOpen: boolean
}

export interface GamePublication extends AdminDraft {
  id: string
  version: number
  publishedAt: string
}

export interface PublishedState {
  versions: GamePublication[]
  activeGameId: string | null
  launchedGameId: string | null
}

export interface PlayedCard {
  id: string
  pairId: string
  content: CardContent
}

export type PlayerGameStatus = 'ready' | 'playing' | 'finished'

export interface PlayerSession {
  id: string
  gameId: string
  game: GamePublication
  cards: PlayedCard[]
  flippedIds: string[]
  matchedIds: string[]
  moves: number
  seconds: number
  status: PlayerGameStatus
  pseudo: string
  createdAt: string
  updatedAt: string
}

export interface Score {
  id: string
  gameId: string
  gameName: string
  pseudo: string
  time: number
  moves: number
  pairs: number
  score: number
  date: string
}

export interface AppPreferences {
  soundEnabled: boolean
}

export interface AppData {
  draft: AdminDraft
  published: PublishedState
  scores: Score[]
  preferences: AppPreferences
}
