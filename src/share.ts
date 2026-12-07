import { validateGame } from './game.ts'
import type { CardContent, GamePublication, MemoryPair } from './types'
import QRCode from 'qrcode'

export const MAX_QR_LINK_LENGTH = 2800
export const MAX_DIRECT_LINK_LENGTH = 65000

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - base64.length % 4) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

type CompactCard = [string, CardContent['kind'], string, string, string, string]
type CompactPair = [string, string, MemoryPair['difficulty'], string, string, MemoryPair['mode'], CompactCard, CompactCard]
type CompactGame = [
  string,
  string,
  number,
  string,
  boolean,
  boolean,
  boolean,
  CompactPair[],
]

function compactGame(game: GamePublication): CompactGame {
  return [
    game.id,
    game.name,
    game.version,
    game.publishedAt,
    game.leaderboard,
    game.nicknamesRequired,
    game.isOpen,
    game.pairs.map((pair) => [
      pair.id,
      pair.name,
      pair.difficulty,
      pair.category,
      pair.color,
      pair.mode,
      [pair.cards[0].id, pair.cards[0].kind, pair.cards[0].title, pair.cards[0].description, pair.cards[0].image, pair.cards[0].emoji],
      [pair.cards[1].id, pair.cards[1].kind, pair.cards[1].title, pair.cards[1].description, pair.cards[1].image, pair.cards[1].emoji],
    ]),
  ]
}

function expandCompactGame(value: unknown): unknown {
  if (!Array.isArray(value) || value.length !== 8) return null
  const [id, name, version, publishedAt, leaderboard, nicknamesRequired, isOpen, pairs] = value
  if (!Array.isArray(pairs)) return null
  return {
    id,
    name,
    version,
    publishedAt,
    leaderboard,
    nicknamesRequired,
    isOpen,
    pairs: pairs.map((pair: unknown) => {
      if (!Array.isArray(pair) || pair.length !== 8) return null
      const [pairId, pairName, difficulty, category, color, mode, first, second] = pair
      const expandCard = (card: unknown): unknown => {
        if (!Array.isArray(card) || card.length !== 6) return null
        const [cardId, kind, title, description, image, emoji] = card
        return { id: cardId, kind, title, description, image, emoji }
      }
      return {
        id: pairId,
        name: pairName,
        difficulty,
        category,
        color,
        mode,
        cards: [expandCard(first), expandCard(second)],
      }
    }),
  }
}

export async function encodeGameForLink(game: GamePublication): Promise<string> {
  const compact = new TextEncoder().encode(JSON.stringify(compactGame(game)))
  if (typeof CompressionStream !== 'undefined') {
    try {
      const compactBuffer = new Uint8Array(compact).buffer
      const stream = new Blob([compactBuffer]).stream().pipeThrough(new CompressionStream('gzip'))
      const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
      if (compressed.length < compact.length) return `q.${toBase64Url(compressed)}`
    } catch (error) {
      console.warn('Compression de la configuration indisponible :', error)
    }
  }
  if (compact.length < new TextEncoder().encode(JSON.stringify(game)).length) return `m.${toBase64Url(compact)}`
  const raw = new TextEncoder().encode(JSON.stringify(game))
  if (typeof CompressionStream !== 'undefined') {
    try {
      const rawBuffer = new Uint8Array(raw).buffer
      const stream = new Blob([rawBuffer]).stream().pipeThrough(new CompressionStream('gzip'))
      const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
      if (compressed.length < raw.length) return `z.${toBase64Url(compressed)}`
    } catch (error) {
      console.warn('Compression de la configuration indisponible :', error)
    }
  }
  return `j.${toBase64Url(raw)}`
}

export async function decodeGameFromLink(payload: string): Promise<GamePublication> {
  const separator = payload.indexOf('.')
  if (separator < 1) throw new Error('Le lien ne contient pas de configuration de jeu reconnue.')
  const format = payload.slice(0, separator)
  const bytes = fromBase64Url(payload.slice(separator + 1))
  let raw = bytes
  let compact = false
  if (format === 'm') {
    compact = true
  } else if (format === 'q') {
    compact = true
  }
  if (format === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('Ce navigateur ne prend pas en charge les liens de jeu compressés.')
    const bytesBuffer = new Uint8Array(bytes).buffer
    const stream = new Blob([bytesBuffer]).stream().pipeThrough(new DecompressionStream('gzip'))
    raw = new Uint8Array(await new Response(stream).arrayBuffer())
  } else if (format === 'q') {
    if (typeof DecompressionStream === 'undefined') throw new Error('Ce navigateur ne prend pas en charge les liens de jeu compressés.')
    const bytesBuffer = new Uint8Array(bytes).buffer
    const stream = new Blob([bytesBuffer]).stream().pipeThrough(new DecompressionStream('gzip'))
    raw = new Uint8Array(await new Response(stream).arrayBuffer())
  } else if (format !== 'j' && format !== 'm') {
    throw new Error('Format de lien inconnu.')
  }
  let parsed: unknown = JSON.parse(new TextDecoder().decode(raw))
  if (compact) {
    parsed = expandCompactGame(parsed)
  }
  if (!validateGame(parsed)) throw new Error('La configuration publiée est incomplète ou invalide.')
  return parsed
}

export async function createQrDataUrl(value: string): Promise<string> {
  if (value.length > MAX_QR_LINK_LENGTH) {
    throw new Error('Le lien est trop long pour être encodé dans un QR code fiable.')
  }
  return QRCode.toDataURL(value, {
    errorCorrectionLevel: 'L',
    margin: 2,
    width: 320,
  })
}
