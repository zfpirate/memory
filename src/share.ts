import { validateGame } from './game.ts'
import type { GamePublication } from './types'
import QRCode from 'qrcode'

export const MAX_QR_LINK_LENGTH = 2800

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

export async function encodeGameForLink(game: GamePublication): Promise<string> {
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
  if (format === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('Ce navigateur ne prend pas en charge les liens de jeu compressés.')
    const bytesBuffer = new Uint8Array(bytes).buffer
    const stream = new Blob([bytesBuffer]).stream().pipeThrough(new DecompressionStream('gzip'))
    raw = new Uint8Array(await new Response(stream).arrayBuffer())
  } else if (format !== 'j') {
    throw new Error('Format de lien inconnu.')
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(raw))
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
