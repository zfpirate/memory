import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDown, ArrowLeft, ArrowUp, BarChart3, Check, ChevronDown, Clock3, Copy, ExternalLink,
  Eye, Gamepad2, ImagePlus, LayoutDashboard, Link2, Medal, Plus, QrCode, RotateCcw,
  Save, Settings2, Share2, Sparkles, Trash2, Trophy, Undo2, Upload, X,
} from 'lucide-react'
import './styles.css'
import { createNewPlayerSession, getLatestVersionNumber, getLaunchedGame, getOrCreatePlayerSession, loadAppData, saveAppData, savePlayerSession } from './storage'
import { calculateScore, createId, createPublication, getCardLabel, isMatch, validateDraft } from './game'
import { createQrDataUrl, decodeGameFromLink, encodeGameForLink, MAX_DIRECT_LINK_LENGTH, MAX_QR_LINK_LENGTH } from './share'
import type { AdminDraft, AppData, CardContent, CardKind, GamePublication, MemoryPair, PairMode, PlayerSession, Score } from './types'

type Route = { type: 'admin' } | { type: 'leaderboard' } | { type: 'play'; payload: string }

function readRoute(): Route {
  const hash = window.location.hash.slice(1)
  if (hash.startsWith('play=')) return { type: 'play', payload: hash.slice(5) }
  const queryPayload = new URLSearchParams(window.location.search).get('play')
  if (queryPayload) return { type: 'play', payload: queryPayload }
  if (hash === 'leaderboard') return { type: 'leaderboard' }
  return { type: 'admin' }
}

function setRoute(route: Route): void {
  window.location.hash = route.type === 'play' ? `play=${route.payload}` : route.type
}

function App() {
  const [data, setData] = useState<AppData>(() => loadAppData())
  const [route, setRouteState] = useState<Route>(() => readRoute())
  const [sharedGame, setSharedGame] = useState<GamePublication | null>(null)
  const [playerSession, setPlayerSession] = useState<PlayerSession | null>(null)
  const [routeError, setRouteError] = useState('')
  const [routeLoading, setRouteLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const storageWarningShown = useRef(false)

  const navigate = (next: Route) => {
    setRoute(next)
    setRouteState(next)
    setRouteError('')
  }

  useEffect(() => {
    const saved = saveAppData(data)
    if (!saved && !storageWarningShown.current) {
      storageWarningShown.current = true
      setNotice('Le navigateur manque d’espace : certaines modifications ne seront pas conservées après actualisation.')
    } else if (saved) {
      storageWarningShown.current = false
    }
  }, [data])

  useEffect(() => {
    const onHashChange = () => {
      setRouteState(readRoute())
      setSharedGame(null)
      setPlayerSession(null)
      setRouteError('')
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (route.type !== 'play') return
    let cancelled = false
    setRouteLoading(true)
    setRouteError('')
    setSharedGame(null)
    setPlayerSession(null)
    decodeGameFromLink(route.payload).then((game) => {
      if (cancelled) return
      if (!game.isOpen) throw new Error('Cette partie est actuellement fermée par son administrateur.')
      setSharedGame(game)
      setPlayerSession(getOrCreatePlayerSession(game))
    }).catch((error: unknown) => {
      if (!cancelled) setRouteError(error instanceof Error ? error.message : 'Impossible de charger cette partie.')
    }).finally(() => {
      if (!cancelled) setRouteLoading(false)
    })
    return () => { cancelled = true }
  }, [route])

  useEffect(() => {
    if (!playerSession) return
    const saved = savePlayerSession(playerSession)
    if (!saved && !storageWarningShown.current) {
      storageWarningShown.current = true
      setNotice('La progression n’a pas pu être sauvegardée : le stockage du navigateur est plein.')
    } else if (saved) {
      storageWarningShown.current = false
    }
  }, [playerSession])

  const updateDraft = (updater: (draft: AdminDraft) => AdminDraft) => {
    setData((current) => ({ ...current, draft: updater(current.draft) }))
  }

  const addNotice = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3500)
  }

  const launchedGame = getLaunchedGame(data.published)

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => navigate({ type: 'admin' })} aria-label="Accueil administration">
          <span className="brand-mark"><Gamepad2 size={22} /></span><span>Memory<span className="brand-dot">.</span></span>
        </button>
        <nav className="nav-tabs" aria-label="Navigation principale">
          <button className={route.type === 'play' ? 'active' : ''} onClick={() => {
            if (launchedGame) void encodeGameForLink(launchedGame).then((payload) => navigate({ type: 'play', payload }))
            else navigate({ type: 'admin' })
          }}>
            <Gamepad2 size={17} /> Jouer
          </button>
          <button className={route.type === 'leaderboard' ? 'active' : ''} onClick={() => navigate({ type: 'leaderboard' })}>
            <Trophy size={17} /> Classement
          </button>
          <button className={route.type === 'admin' ? 'active' : ''} onClick={() => navigate({ type: 'admin' })}>
            <LayoutDashboard size={17} /> Administration
          </button>
        </nav>
        <div className="live-pill"><span /> {launchedGame ? `Version ${launchedGame.version} publiée` : 'Aucune partie lancée'}</div>
      </header>

      {notice && <div className="toast" role="status"><Check size={16} />{notice}</div>}
      <main>
        {route.type === 'admin' && <AdminView data={data} setData={setData} updateDraft={updateDraft} onNotice={addNotice} />}
        {route.type === 'leaderboard' && <Leaderboard scores={data.scores} />}
        {route.type === 'play' && (
          routeLoading ? <section className="state-page"><div className="spinner" /><h1>Chargement de la partie…</h1><p>Vérification de la configuration publiée.</p></section>
            : routeError ? <section className="state-page error-state"><div className="state-icon"><X size={32} /></div><p className="eyebrow">PARTIE INDISPONIBLE</p><h1>Impossible d'ouvrir ce Memory</h1><p>{routeError}</p><button className="btn secondary" onClick={() => navigate({ type: 'admin' })}><ArrowLeft size={16} /> Retour à l'accueil</button></section>
              : sharedGame && playerSession ? <GameView session={playerSession} setSession={setPlayerSession} scores={data.scores} setScores={(updater) => setData((current) => ({ ...current, scores: updater(current.scores) }))} onHome={() => navigate({ type: 'admin' })} />
                : null
        )}
      </main>
    </div>
  )
}

function GameView({ session, setSession, scores, setScores, onHome }: {
  session: PlayerSession
  setSession: React.Dispatch<React.SetStateAction<PlayerSession | null>>
  scores: Score[]
  setScores: (updater: (scores: Score[]) => Score[]) => void
  onHome: () => void
}) {
  const lock = useRef(false)
  const [showResult, setShowResult] = useState(session.status === 'finished')
  const [scoreSaved, setScoreSaved] = useState(() => scores.some((score) => score.id === `score-${session.id}`))
  const [pseudoInput, setPseudoInput] = useState(session.pseudo)
  const [showHelp, setShowHelp] = useState(false)

  useEffect(() => {
    if (session.status !== 'playing') return
    const timer = window.setInterval(() => {
      setSession((current) => current ? { ...current, seconds: current.seconds + 1, updatedAt: new Date().toISOString() } : current)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [session.status, setSession])

  useEffect(() => {
    if (session.status === 'finished') setShowResult(true)
  }, [session.status])

  const matchedPairCount = session.matchedIds.length / 2
  const totalPairs = session.game.pairs.length
  const timeLabel = `${String(Math.floor(session.seconds / 60)).padStart(2, '0')}:${String(session.seconds % 60).padStart(2, '0')}`

  const flip = (cardId: string) => {
    if (lock.current || session.status === 'finished' || session.matchedIds.includes(cardId) || session.flippedIds.includes(cardId)) return
    if (session.flippedIds.length >= 2) return
    const card = session.cards.find((item) => item.id === cardId)
    if (!card) return
    const nextFlipped = [...session.flippedIds, cardId]
    const nextStatus = session.status === 'ready' ? 'playing' : session.status
    if (nextFlipped.length === 1) {
      setSession((current) => current ? { ...current, flippedIds: nextFlipped, status: nextStatus, updatedAt: new Date().toISOString() } : current)
      return
    }

    lock.current = true
    const first = session.cards.find((item) => item.id === nextFlipped[0])
    if (!first) { lock.current = false; return }
    const isFound = isMatch(first, card)
    if (isFound) {
      const matchedIds = [...session.matchedIds, ...nextFlipped]
      const finished = matchedIds.length === session.cards.length
      setSession((current) => current ? {
        ...current,
        flippedIds: [],
        matchedIds,
        moves: current.moves + 1,
        status: finished ? 'finished' : nextStatus,
        updatedAt: new Date().toISOString(),
      } : current)
      lock.current = false
    } else {
      setSession((current) => current ? {
        ...current,
        flippedIds: nextFlipped,
        moves: current.moves + 1,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      } : current)
      window.setTimeout(() => {
        setSession((current) => current ? { ...current, flippedIds: [], updatedAt: new Date().toISOString() } : current)
        lock.current = false
      }, 850)
    }
  }

  const restart = () => {
    const nextSession = createNewPlayerSession(session.game, pseudoInput.trim() || session.pseudo)
    setSession(nextSession)
    lock.current = false
    setShowResult(false)
    setScoreSaved(false)
  }

  const saveScore = () => {
    const pseudo = pseudoInput.trim() || `Joueur ${scores.length + 1}`
    if (session.game.nicknamesRequired && !pseudoInput.trim()) {
      window.alert('Le pseudo est obligatoire pour enregistrer le résultat.')
      return
    }
    if (!scoreSaved && session.game.leaderboard) {
      const score: Score = {
        id: `score-${session.id}`,
        gameId: session.game.id,
        gameName: session.game.name,
        pseudo,
        time: session.seconds,
        moves: session.moves,
        pairs: totalPairs,
        score: calculateScore(totalPairs, session.moves, session.seconds),
        date: new Date().toISOString(),
      }
      setScores((current) => [...current.filter((item) => item.id !== score.id), score])
      setScoreSaved(true)
    }
    setSession((current) => current ? { ...current, pseudo, updatedAt: new Date().toISOString() } : current)
    setShowResult(false)
  }

  if (!session.game.isOpen) return <section className="state-page"><div className="state-icon"><PauseIcon /></div><h1>Cette partie est fermée</h1><p>Demande à l'administrateur de publier une version ouverte.</p><button className="btn secondary" onClick={onHome}>Retour</button></section>

  return (
    <section className="player-page">
      <div className="player-toolbar">
        <button className="text-button" onClick={onHome}><ArrowLeft size={17} /> Accueil</button>
        <div className="game-version">Version {session.game.version} · {session.game.name}</div>
        <button className="text-button" onClick={() => setShowHelp((value) => !value)}><Eye size={17} /> Règles</button>
      </div>
      {showHelp && <div className="help-panel">Retourne deux cartes. Une paire correcte reste visible. Une mauvaise combinaison se retourne automatiquement. Chaque tentative de deux cartes compte pour un coup. Score = 1000 par paire − 100 par coup − 10 par seconde écoulée, sans descendre sous 0.</div>}
      <div className="game-layout">
        <div className="game-head">
          <div><p className="eyebrow">À TOI DE JOUER</p><h1>{session.game.name}</h1><p className="game-subtitle">Retrouve les {totalPairs} paires pour terminer la partie.</p></div>
          <div className="game-stats">
            <div><Clock3 size={18} /><span>Temps</span><strong>{timeLabel}</strong></div>
            <div><RotateCcw size={18} /><span>Coups</span><strong>{session.moves}</strong></div>
            <div><Check size={18} /><span>Paires</span><strong>{matchedPairCount}/{totalPairs}</strong></div>
            <div><Trophy size={18} /><span>Score</span><strong>{calculateScore(totalPairs, session.moves, session.seconds)}</strong></div>
          </div>
        </div>
        <div className="progress-track"><span style={{ width: `${totalPairs ? (matchedPairCount / totalPairs) * 100 : 0}%` }} /></div>
        <div className={`board board-count-${Math.min(session.cards.length, 20)}`}>
          {session.cards.map((card) => {
            const visible = session.flippedIds.includes(card.id) || session.matchedIds.includes(card.id)
            const matched = session.matchedIds.includes(card.id)
            return (
              <button key={card.id} className={`memory-card ${visible ? 'flipped' : ''} ${matched ? 'matched' : ''}`} onClick={() => flip(card.id)} disabled={matched || session.status === 'finished'} aria-label={visible ? getCardLabel(card.content) : 'Retourner une carte'}>
                <div className="card-inner">
                  <div className="card-back"><span>?</span></div>
                  <div className="card-front"><CardFace card={card.content} /><small>{card.content.title}</small></div>
                </div>
              </button>
            )
          })}
        </div>
        <div className="player-actions"><button className="btn secondary" onClick={restart}><RotateCcw size={16} /> Recommencer</button><span>{session.status === 'ready' ? 'La partie commence à ton premier clic.' : session.status === 'finished' ? 'Toutes les paires sont trouvées !' : 'Continue, tu es sur la bonne voie.'}</span></div>
      </div>
      {showResult && <div className="modal-backdrop"><div className="success-modal"><div className="trophy-bubble"><Trophy size={42} /></div><p className="eyebrow">PARTIE TERMINÉE</p><h2>Bien joué ! 🎉</h2><p className="success-copy">Tu as retrouvé toutes les paires.</p><p className="score-formula">Score = {totalPairs} × 1000 − {session.moves} × 100 − {session.seconds} × 10, plancher à 0.</p><div className="result-row"><div><span>Temps</span><strong>{timeLabel}</strong></div><div><span>Coups</span><strong>{session.moves}</strong></div><div><span>Paires</span><strong>{totalPairs}</strong></div><div><span>Score</span><strong>{calculateScore(totalPairs, session.moves, session.seconds)}</strong></div></div>
        {session.game.nicknamesRequired && <label className="field"><span>Ton pseudo</span><input value={pseudoInput} onChange={(event) => setPseudoInput(event.target.value)} placeholder="Ex. Alex" maxLength={24} /></label>}
        {!session.game.nicknamesRequired && <label className="field"><span>Pseudo <small>(facultatif)</small></span><input value={pseudoInput} onChange={(event) => setPseudoInput(event.target.value)} placeholder="Ex. Alex" maxLength={24} /></label>}
        <div className="modal-actions"><button className="btn secondary" onClick={restart}>Rejouer</button><button className="btn primary" onClick={saveScore}>{session.game.leaderboard ? (scoreSaved ? 'Terminer' : 'Enregistrer mon score') : 'Terminer'}</button></div>
      </div></div>}
    </section>
  )
}

function PauseIcon() { return <span className="pause-symbol">Ⅱ</span> }

function CardFace({ card }: { card: CardContent }) {
  const [imageError, setImageError] = useState(false)
  useEffect(() => setImageError(false), [card.image])
  const showImage = Boolean(card.image) && !imageError
  return <div className={`card-content card-content-${card.kind}`}>
    {showImage && <img className="card-image" src={card.image} alt={card.title} onError={() => setImageError(true)} />}
    {!showImage && card.emoji && <span className="card-emoji">{card.emoji}</span>}
    {card.kind !== 'image' && <><strong>{card.title}</strong>{card.description && <span className="card-description">{card.description}</span>}</>}
    {card.kind === 'image' && !showImage && !card.emoji && <span className="image-unavailable">Image indisponible</span>}
  </div>
}

function AdminView({ data, setData, updateDraft, onNotice }: {
  data: AppData
  setData: React.Dispatch<React.SetStateAction<AppData>>
  updateDraft: (updater: (draft: AdminDraft) => AdminDraft) => void
  onNotice: (message: string) => void
}) {
  const [tab, setTab] = useState<'overview' | 'content' | 'share'>('overview')
  const [undoDraft, setUndoDraft] = useState<AdminDraft | null>(null)
  const [validationErrors, setValidationErrors] = useState<string[]>([])
  const [shareUrl, setShareUrl] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [shareBusy, setShareBusy] = useState(false)
  const [shareMessage, setShareMessage] = useState('')
  const activeGame = data.published.versions.find((game) => game.id === data.published.activeGameId) ?? null
  const launchedGame = getLaunchedGame(data.published)
  const scores = data.scores
  const dirty = !activeGame || JSON.stringify(stripPublication(activeGame)) !== JSON.stringify(data.draft)
  const update = (updater: (draft: AdminDraft) => AdminDraft) => {
    setUndoDraft(structuredClone(data.draft))
    updateDraft(updater)
  }

  const publish = () => {
    const errors = validateDraft(data.draft)
    setValidationErrors(errors)
    if (errors.length) {
      setTab('content')
      return
    }
    const publication = createPublication(data.draft, getLatestVersionNumber(data.published) + 1)
    setData((current) => ({
      ...current,
      published: {
        versions: [...current.published.versions, publication],
        activeGameId: publication.id,
        launchedGameId: null,
      },
    }))
    setShareUrl('')
    setQrDataUrl('')
    setShareMessage('Nouvelle version publiée. Tu peux maintenant la lancer et partager son lien.')
    setTab('share')
    onNotice(`Version ${publication.version} publiée.`)
  }

  const launch = () => {
    if (!activeGame) {
      setShareMessage('Publie d’abord une configuration valide.')
      return
    }
    if (!activeGame.isOpen) {
      setShareMessage('Cette publication est fermée. Active l’accès aux joueurs dans le brouillon puis republie.')
      return
    }
    setData((current) => ({ ...current, published: { ...current.published, launchedGameId: activeGame.id } }))
    setShareMessage('La version publiée est lancée. Le lien ci-dessous contient sa configuration exacte.')
    void createShareLink(activeGame)
  }

  const createShareLink = async (game: GamePublication) => {
    setShareBusy(true)
    setQrDataUrl('')
    setShareMessage('Préparation du lien de partage…')
    try {
      const payload = await encodeGameForLink(game)
      const url = `${window.location.origin}${window.location.pathname}#play=${payload}`
      if (url.length > MAX_DIRECT_LINK_LENGTH) {
        setShareUrl(url)
        setShareMessage(`Lien trop volumineux (${url.length} caractères). Utilise uniquement des URL d’images HTTPS et moins de texte.`)
        setShareBusy(false)
        return
      }
      setShareUrl(url)
      if (url.length <= MAX_QR_LINK_LENGTH) {
        try {
          setQrDataUrl(await createQrDataUrl(url))
          setShareMessage('Lien prêt : il ouvre directement une session indépendante avec cette version du jeu.')
        } catch (error) {
          setShareMessage(error instanceof Error ? error.message : 'Impossible de créer le QR code.')
        }
      } else {
        setShareMessage(`Lien prêt, mais trop long pour un QR fiable (${url.length} caractères). Utilise des URL d’images HTTPS ou moins de contenu.`)
      }
    } catch (error) {
      setShareMessage(error instanceof Error ? error.message : 'Impossible de préparer le lien.')
    } finally {
      setShareBusy(false)
    }
  }

  useEffect(() => {
    if (tab === 'share' && launchedGame && !shareUrl && !shareBusy) void createShareLink(launchedGame)
  }, [tab, launchedGame?.id, shareUrl, shareBusy])

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      onNotice(`${label} copié.`)
    } catch {
      onNotice('Copie impossible dans ce navigateur. Sélectionne le lien manuellement.')
    }
  }

  const openOwnGame = () => {
    if (launchedGame && shareUrl) window.open(shareUrl, '_blank', 'noopener,noreferrer')
    else setShareMessage('Lance une version publiée et attends la génération du lien avant de l’ouvrir.')
  }

  const setActiveVersion = (id: string) => {
    setData((current) => ({ ...current, published: { ...current.published, activeGameId: id, launchedGameId: current.published.launchedGameId === id ? id : null } }))
    setShareUrl('')
    setQrDataUrl('')
  }

  return (
    <section className="admin-layout">
      <aside className="admin-sidebar">
        <div className="admin-profile"><span className="profile-avatar">A</span><div><strong>Administrateur</strong><small>Mode gestion</small></div></div>
        <button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}><BarChart3 size={18} /> Vue d'ensemble</button>
        <button className={tab === 'content' ? 'active' : ''} onClick={() => setTab('content')}><Settings2 size={18} /> Contenu du jeu</button>
        <button className={tab === 'share' ? 'active' : ''} onClick={() => setTab('share')}><Share2 size={18} /> Publication & partage</button>
      </aside>
      <div className="admin-content">
        {tab === 'overview' && <>
          <div className="page-heading"><div><p className="eyebrow">TABLEAU DE BORD</p><h1>Vue d'ensemble</h1><p className="muted">Le brouillon et les versions publiées sont conservés séparément.</p></div><span className="draft-badge">{dirty ? 'Brouillon modifié' : 'Brouillon synchronisé'}</span></div>
          <div className="metric-grid"><Metric icon={<Gamepad2 />} label="Parties enregistrées" value={scores.length} /><Metric icon={<Clock3 />} label="Temps moyen" value={scores.length ? `${Math.round(scores.reduce((sum, score) => sum + score.time, 0) / scores.length / 60)} min` : '—'} /><Metric icon={<Trophy />} label="Score moyen" value={scores.length ? Math.round(scores.reduce((sum, score) => sum + score.score, 0) / scores.length) : '—'} /></div>
          <div className="overview-grid">
            <div className="admin-card overview-main"><div className="card-heading"><div><p className="eyebrow">DERNIÈRES PARTIES</p><h2>Activité récente</h2></div></div>
              {scores.length === 0 ? <div className="small-empty">Aucun score enregistré sur cet appareil.</div> : scores.slice(-6).reverse().map((score) => <div className="activity-row" key={score.id}><span className="avatar">{score.pseudo.charAt(0).toUpperCase()}</span><strong>{score.pseudo}</strong><span>{score.moves} coups</span><strong>{formatTime(score.time)}</strong></div>)}
            </div>
            <div className="admin-card current-version-card"><p className="eyebrow">PUBLICATION ACTIVE</p><h2>{activeGame?.name ?? 'Aucune publication'}</h2><div className="version-number">{activeGame ? `Version ${activeGame.version}` : '—'}</div><p>{activeGame ? `${activeGame.pairs.length} paires · publiée le ${formatDate(activeGame.publishedAt)}` : 'Crée puis publie ton premier Memory.'}</p><button className="btn primary" onClick={() => setTab('share')}>{launchedGame ? 'Voir le partage' : 'Configurer le lancement'} <ArrowLeft className="icon-right" size={16} /></button></div>
          </div>
          <div className="admin-card version-history"><div className="card-heading"><div><p className="eyebrow">HISTORIQUE</p><h2>Versions publiées</h2></div></div>
            {data.published.versions.slice().reverse().map((game) => <div className="version-row" key={game.id}><div><strong>{game.name}</strong><span>Version {game.version} · {game.pairs.length} paires · {formatDate(game.publishedAt)}</span></div><button className="btn tiny secondary" onClick={() => setActiveVersion(game.id)}>{game.id === activeGame?.id ? 'Sélectionnée' : 'Sélectionner'}</button></div>)}
          </div>
        </>}

        {tab === 'content' && <>
          <div className="page-heading"><div><p className="eyebrow">ÉDITION</p><h1>Contenu du Memory</h1><p className="muted">Chaque paire contient deux cartes configurables séparément.</p></div><span className="draft-badge">Brouillon</span></div>
          <div className="admin-card editor-settings">
            <label className="field"><span>Nom du jeu</span><input value={data.draft.name} maxLength={60} onChange={(event) => update((draft) => ({ ...draft, name: event.target.value }))} placeholder="Ex. Capitales du monde" /></label>
            <div className="setting-toggles"><Toggle label="Autoriser les joueurs" checked={data.draft.isOpen} onChange={() => update((draft) => ({ ...draft, isOpen: !draft.isOpen }))} /><Toggle label="Activer le classement" checked={data.draft.leaderboard} onChange={() => update((draft) => ({ ...draft, leaderboard: !draft.leaderboard }))} /><Toggle label="Pseudo obligatoire" checked={data.draft.nicknamesRequired} onChange={() => update((draft) => ({ ...draft, nicknamesRequired: !draft.nicknamesRequired }))} /></div>
          </div>
          <div className="pairs-toolbar"><div><p className="eyebrow">CONSTRUCTION DU JEU</p><h2>{data.draft.pairs.length} paire{data.draft.pairs.length > 1 ? 's' : ''}</h2></div><div className="toolbar-actions"><button className="btn secondary" onClick={() => { if (undoDraft) { updateDraft(() => undoDraft); setUndoDraft(null); onNotice('Dernière modification annulée.') } }} disabled={!undoDraft}><Undo2 size={16} /> Annuler</button><button className="btn primary" onClick={() => update((draft) => ({ ...draft, pairs: [...draft.pairs, createPair()] }))}><Plus size={16} /> Ajouter une paire</button></div></div>
          {validationErrors.length > 0 && <div className="validation-box"><strong>Publication impossible :</strong><ul>{validationErrors.map((error) => <li key={error}>{error}</li>)}</ul><button className="icon-button" onClick={() => setValidationErrors([])} aria-label="Fermer"><X size={16} /></button></div>}
          {data.draft.pairs.length === 0 && <div className="empty-editor"><Sparkles size={26} /><h3>Ton Memory commence ici</h3><p>Ajoute une paire puis personnalise chacune des deux cartes.</p><button className="btn primary" onClick={() => update((draft) => ({ ...draft, pairs: [createPair()] }))}><Plus size={16} /> Créer ma première paire</button></div>}
          <div className="pair-list">
            {data.draft.pairs.map((pair, index) => <PairEditor key={pair.id} pair={pair} index={index} count={data.draft.pairs.length} onChange={(nextPair) => update((draft) => ({ ...draft, pairs: draft.pairs.map((item) => item.id === pair.id ? nextPair : item) }))} onDelete={() => update((draft) => ({ ...draft, pairs: draft.pairs.filter((item) => item.id !== pair.id) }))} onDuplicate={() => update((draft) => ({ ...draft, pairs: [...draft.pairs.slice(0, index + 1), { ...structuredClone(pair), id: createId(), name: `${pair.name || `Paire ${index + 1}`} (copie)`, cards: pair.cards.map((card) => ({ ...structuredClone(card), id: createId() })) as [CardContent, CardContent] }, ...draft.pairs.slice(index + 1)] }))} onMove={(direction) => update((draft) => ({ ...draft, pairs: movePair(draft.pairs, index, direction) }))} />)}
          </div>
          <div className="publish-footer"><span>{dirty ? 'Des modifications ne sont pas encore publiées.' : `Version publiée : ${activeGame ? `v${activeGame.version}` : 'aucune'}`}</span><button className="btn primary" onClick={publish}><Save size={16} /> Valider et publier</button></div>
        </>}

        {tab === 'share' && <>
          <div className="page-heading"><div><p className="eyebrow">LANCEMENT</p><h1>Publication & partage</h1><p className="muted">Le lien embarque une copie figée de la version sélectionnée.</p></div></div>
          <div className="share-layout">
            <div className="admin-card launch-card"><div className="launch-status"><span className={`status-dot ${launchedGame?.id === activeGame?.id ? 'status-live' : ''}`} /><strong>{launchedGame?.id === activeGame?.id ? 'Cette version est lancée' : 'Cette version n’est pas lancée'}</strong></div>
              {activeGame ? <><h2>{activeGame.name}</h2><p>Version {activeGame.version} · {activeGame.pairs.length} paires · {activeGame.isOpen ? 'Accès joueurs autorisé' : 'Accès joueurs fermé'}</p><div className="launch-details"><span><Check size={15} /> Brouillon séparé</span><span><Check size={15} /> Session joueur indépendante</span><span><Check size={15} /> Configuration incluse dans le lien</span></div>
                {dirty && <div className="inline-warning">Le brouillon a changé depuis cette publication. Republie-le pour partager les modifications.</div>}
                <div className="lobby-actions"><button className="btn primary" onClick={launch} disabled={shareBusy || !activeGame.isOpen}><Gamepad2 size={16} /> Lancer cette version</button><button className="btn secondary" onClick={openOwnGame} disabled={!launchedGame || !shareUrl || shareBusy}><ExternalLink size={16} /> Ouvrir ma partie</button></div>
              </> : <div className="empty-state compact-empty"><Gamepad2 size={30} /><h3>Aucune version publiée</h3><p>Construis ton jeu puis publie-le avant de le lancer.</p><button className="btn primary" onClick={() => setTab('content')}>Créer le jeu</button></div>}
            </div>
            <div className="admin-card share-card"><div className="share-title"><QrCode size={22} /><div><h2>Inviter les joueurs</h2><p>Le même lien ouvre une nouvelle partie indépendante sur chaque appareil.</p></div></div>
              {shareBusy && <p className="share-feedback">Génération du lien…</p>}
              {shareMessage && <p className="share-feedback">{shareMessage}</p>}
              {shareUrl ? <>
                {qrDataUrl ? <div className="qr"><img src={qrDataUrl} alt="QR code du lien de la partie" /></div> : <div className="qr-too-large"><QrCode size={34} /><strong>{shareBusy ? 'Génération du QR code…' : 'Lien trop long pour un QR fiable'}</strong><span>{shareBusy ? 'Préparation locale du QR code.' : 'Utilise des images hébergées par URL HTTPS ou réduis le nombre de paires.'}</span></div>}
                <label className="share-link"><Link2 size={16} /><input readOnly value={shareUrl} aria-label="Lien des joueurs" /><button onClick={() => void copy(shareUrl, 'Lien joueur')}><Copy size={15} /> Copier</button></label>
                <button className="text-button share-open-link" onClick={() => window.open(shareUrl, '_blank', 'noopener,noreferrer')}><ExternalLink size={15} /> Tester le lien dans un nouvel onglet</button>
              </> : <div className="share-placeholder"><QrCode size={40} /><p>Lance une version publiée pour générer le QR code et le lien joueur.</p></div>}
            </div>
          </div>
          <div className="admin-card prototype-note"><strong>À savoir sur le prototype</strong><p>Le lien transporte la configuration publiée pour fonctionner sur un autre téléphone. Chaque appareil conserve son propre score et sa propre progression dans son stockage local. Les classements ne sont donc pas partagés entre appareils.</p></div>
        </>}
      </div>
    </section>
  )
}

function stripPublication(game: GamePublication): AdminDraft {
  const { id: _id, version: _version, publishedAt: _publishedAt, ...draft } = game
  return draft
}

function createPair(): MemoryPair {
  return {
    id: createId(), name: '', difficulty: 'moyen', category: '', color: '#818cf8', mode: 'custom-custom',
    cards: [emptyCard('text'), emptyCard('text')],
  }
}

function emptyCard(kind: CardKind): CardContent {
  return { id: createId(), kind, title: '', description: '', image: '', emoji: '' }
}

function movePair(pairs: MemoryPair[], index: number, direction: -1 | 1): MemoryPair[] {
  const next = [...pairs]
  const target = index + direction
  if (target < 0 || target >= next.length) return pairs
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

function applyPairMode(pair: MemoryPair, mode: PairMode): MemoryPair {
  if (mode === 'custom-custom') return { ...pair, mode }
  const kinds: [CardKind, CardKind] = mode === 'image-image' ? ['image', 'image'] : mode === 'text-text' ? ['text', 'text'] : ['image', 'text']
  return {
    ...pair,
    mode,
    cards: pair.cards.map((card, index) => ({ ...card, kind: kinds[index] })) as [CardContent, CardContent],
  }
}

function PairEditor({ pair, index, count, onChange, onDelete, onDuplicate, onMove }: {
  pair: MemoryPair
  index: number
  count: number
  onChange: (pair: MemoryPair) => void
  onDelete: () => void
  onDuplicate: () => void
  onMove: (direction: -1 | 1) => void
}) {
  const [expanded, setExpanded] = useState(true)
  const [imageErrors, setImageErrors] = useState<Record<number, string>>({})
  const updateCard = (cardIndex: 0 | 1, updater: (card: CardContent) => CardContent) => {
    onChange({ ...pair, cards: pair.cards.map((card, index) => index === cardIndex ? updater(card) : card) as [CardContent, CardContent] })
  }

  return (
    <article className="pair-editor">
      <div className="pair-editor-header"><button className="pair-collapse" onClick={() => setExpanded((value) => !value)}><span className="pair-number">{String(index + 1).padStart(2, '0')}</span><span><strong>{pair.name.trim() || `Paire ${index + 1}`}</strong><small>{pair.cards.map((card) => card.title || card.kind).join(' ↔ ')}</small></span><ChevronDown className={expanded ? 'chevron-open' : ''} size={18} /></button>
        <div className="pair-toolbar"><button className="icon-button" onClick={() => onMove(-1)} disabled={index === 0} title="Monter" aria-label="Monter"><ArrowUp size={16} /></button><button className="icon-button" onClick={() => onMove(1)} disabled={index === count - 1} title="Descendre" aria-label="Descendre"><ArrowDown size={16} /></button><button className="icon-button" onClick={onDuplicate} title="Dupliquer" aria-label="Dupliquer"><Copy size={16} /></button><button className="icon-button danger-icon" onClick={onDelete} title="Supprimer" aria-label="Supprimer"><Trash2 size={16} /></button></div>
      </div>
      {expanded && <div className="pair-editor-body">
        <div className="pair-meta-grid"><label className="field"><span>Nom / identifiant (facultatif)</span><input value={pair.name} maxLength={48} onChange={(event) => onChange({ ...pair, name: event.target.value })} placeholder="Ex. Capitale de la France" /></label><label className="field"><span>Type de paire</span><select value={pair.mode} onChange={(event) => onChange(applyPairMode(pair, event.target.value as PairMode))}><option value="image-image">Image / Image</option><option value="text-text">Texte / Texte</option><option value="image-text">Image / Texte</option><option value="custom-custom">Personnalisé / Personnalisé</option></select></label><label className="field"><span>Difficulté</span><select value={pair.difficulty} onChange={(event) => onChange({ ...pair, difficulty: event.target.value as MemoryPair['difficulty'] })}><option value="facile">Facile</option><option value="moyen">Moyenne</option><option value="difficile">Difficile</option></select></label><label className="field"><span>Catégorie (facultative)</span><input value={pair.category} maxLength={30} onChange={(event) => onChange({ ...pair, category: event.target.value })} placeholder="Ex. Géographie" /></label><label className="field"><span>Couleur</span><input type="color" value={pair.color} onChange={(event) => onChange({ ...pair, color: event.target.value })} /></label></div>
        <div className="cards-editor-grid">{pair.cards.map((card, cardIndex) => <CardEditor key={card.id} card={card} number={cardIndex + 1} error={imageErrors[cardIndex]} onChange={(next) => updateCard(cardIndex as 0 | 1, () => next)} onError={(message) => setImageErrors((current) => ({ ...current, [cardIndex]: message }))} />)}</div>
      </div>}
    </article>
  )
}

function CardEditor({ card, number, error, onChange, onError }: {
  card: CardContent
  number: number
  error?: string
  onChange: (card: CardContent) => void
  onError: (message: string) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const preview = card.image || ''
  const [previewError, setPreviewError] = useState(false)
  const [urlDraft, setUrlDraft] = useState(card.image.startsWith('http') ? card.image : '')
  useEffect(() => setPreviewError(false), [preview])
  useEffect(() => setUrlDraft(card.image.startsWith('http') ? card.image : ''), [card.image])
  const changeKind = (kind: CardKind) => onChange({ ...card, kind })

  const upload = async (file?: File) => {
    if (!file) return
    onError('')
    if (!file.type.startsWith('image/')) { onError('Le fichier doit être une image.'); return }
    if (file.size > 8 * 1024 * 1024) { onError('Image trop lourde (8 Mo maximum avant compression).'); return }
    try {
      const dataUrl = await resizeImage(file)
      onChange({ ...card, image: dataUrl })
    } catch (uploadError) {
      onError(uploadError instanceof Error ? uploadError.message : 'Impossible de traiter cette image.')
    }
  }

  const editImageUrl = (value: string) => {
    setUrlDraft(value)
    onError('')
    if (!value.trim()) { onChange({ ...card, image: '' }); return }
    if (card.image !== value.trim()) onChange({ ...card, image: '' })
  }

  const validateImageUrl = async () => {
    const value = urlDraft.trim()
    if (!value) return
    let url: URL
    try {
      url = new URL(value)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error()
    } catch {
      onChange({ ...card, image: '' })
      onError('Utilise une URL HTTP ou HTTPS valide.')
      return
    }
    try {
      await new Promise<void>((resolve, reject) => {
        const probe = new Image()
        probe.onload = () => probe.naturalWidth > 0 && probe.naturalHeight > 0 ? resolve() : reject(new Error('Image vide'))
        probe.onerror = () => reject(new Error('Image introuvable'))
        probe.src = url.href
      })
      onChange({ ...card, image: url.href })
      onError('')
    } catch {
      onChange({ ...card, image: '' })
      onError('Cette URL ne renvoie pas une image accessible.')
    }
  }

  return <div className="card-editor-panel">
    <div className="card-editor-title"><span>CARTE {number}</span><select aria-label={`Type de la carte ${number}`} value={card.kind} onChange={(event) => changeKind(event.target.value as CardKind)}><option value="image">Image</option><option value="text">Texte</option><option value="mixed">Image + texte</option></select></div>
    {(card.kind === 'image' || card.kind === 'mixed') && <>
      <div className="image-preview-area">
        {preview && !previewError ? <img src={preview} alt={`Aperçu carte ${number}`} onError={() => setPreviewError(true)} /> : card.emoji ? <span className="preview-emoji">{card.emoji}</span> : <div className="preview-empty"><ImagePlus size={25} /><span>Aucune image</span></div>}
      </div>
      <div className="image-actions"><button className="mini-button" onClick={() => fileInput.current?.click()}><Upload size={14} /> Téléverser</button><input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(event) => { void upload(event.target.files?.[0]); event.currentTarget.value = '' }} /><button className="mini-button" onClick={() => { onChange({ ...card, image: '' }); setPreviewError(false) }} disabled={!card.image}><Trash2 size={14} /> Supprimer</button></div>
      <label className="field"><span>URL de l'image</span><input value={urlDraft} onChange={(event) => editImageUrl(event.target.value)} onBlur={() => { void validateImageUrl() }} placeholder="https://…" /></label>
      <label className="field"><span>Emoji de remplacement (facultatif)</span><input value={card.emoji} maxLength={8} onChange={(event) => onChange({ ...card, emoji: event.target.value })} placeholder="🗺️" /></label>
    </>}
    {(card.kind === 'text' || card.kind === 'mixed') && <>
      <label className="field"><span>Titre</span><input value={card.title} maxLength={70} onChange={(event) => onChange({ ...card, title: event.target.value })} placeholder="Ex. Paris" /></label>
      <label className="field"><span>Description</span><textarea rows={2} maxLength={180} value={card.description} onChange={(event) => onChange({ ...card, description: event.target.value })} placeholder="Une courte information…" /></label>
    </>}
    {card.kind === 'image' && <label className="field"><span>Texte alternatif / nom</span><input value={card.title} maxLength={70} onChange={(event) => onChange({ ...card, title: event.target.value })} placeholder="Ex. Drapeau français" /></label>}
    {error && <p className="field-error">{error}</p>}
    <div className="card-mini-preview"><span>Aperçu</span><div>{card.image && !previewError ? <img src={card.image} alt="" onError={() => setPreviewError(true)} /> : card.emoji && (card.kind !== 'text') ? <b>{card.emoji}</b> : null}<strong>{card.title || (card.kind === 'image' ? 'Carte image' : 'Carte texte')}</strong>{card.description && <small>{card.description}</small>}</div></div>
  </div>
}

async function resizeImage(file: File): Promise<string> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Cette image ne peut pas être décodée. Essaie un PNG, JPEG ou WebP valide.')
  }
  try {
    const maxDimension = 320
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Le navigateur ne permet pas de traiter cette image.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    let quality = 0.62
    let blob: Blob | null = null
    for (let attempt = 0; attempt < 5; attempt += 1) {
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (blob && blob.size <= 120 * 1024) break
      quality -= 0.1
    }
    if (!blob) throw new Error('La compression de l’image a échoué.')
    if (blob.size > 250 * 1024) throw new Error('Cette image reste trop lourde après compression.')
    return await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Lecture de l’image impossible.'))
      reader.onerror = () => reject(new Error('Lecture de l’image impossible.'))
      reader.readAsDataURL(blob)
    })
  } finally {
    bitmap.close()
  }
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return <button type="button" className="toggle-row" onClick={onChange} aria-pressed={checked}><span>{label}</span><span className={`toggle ${checked ? 'on' : ''}`}><i /></span></button>
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return <div className="metric-card"><div className="metric-icon">{icon}</div><span>{label}</span><strong>{value}</strong></div>
}

function Leaderboard({ scores }: { scores: Score[] }) {
  const rows = useMemo(() => [...scores].sort((a, b) => b.score - a.score || a.time - b.time || a.moves - b.moves).slice(0, 50), [scores])
  return <section className="content-page"><div className="page-heading"><div><p className="eyebrow">CLASSEMENT LOCAL</p><h1>Les meilleurs joueurs</h1><p className="muted">Les résultats enregistrés sur cet appareil uniquement.</p></div><Medal size={38} /></div>
    {rows.length === 0 ? <div className="empty-state"><Trophy size={38} /><h2>Aucun score pour le moment</h2><p>Termine une partie pour apparaître ici.</p></div> : <div className="leaderboard-card"><div className="leader-head"><span>Rang</span><span>Joueur / jeu</span><span>Score</span><span>Temps</span></div>{rows.map((row, index) => <div className={`leader-row ${index < 3 ? 'podium' : ''}`} key={row.id}><strong className="rank">{index + 1}</strong><div className="player"><span className="avatar">{row.pseudo.charAt(0).toUpperCase()}</span><div><strong>{row.pseudo}</strong><small>{row.gameName} · {formatDate(row.date)}</small></div></div><strong>{row.score}</strong><strong>{formatTime(row.time)}</strong></div>)}</div>}
  </section>
}

function formatTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date inconnue' : date.toLocaleDateString('fr-FR')
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
