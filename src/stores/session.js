import { computed, reactive, watch } from 'vue'
import { buildMatches, queueOrder } from '../lib/matchmaking'
import { START_MMR, mmrDelta } from '../lib/mmr'

export const SESSION_KEY = 'badminton-session:v2'
export const LEGACY_KEY = 'badminton-bracket:v1'

const state = reactive({
  schemaVersion: 2,
  status: 'not_started',
  started: false,
  format: 'doubles',
  autoFill: true,
  players: [],
  courts: [],
  history: [],
  activity: [],
  counter: 0,
  nextId: 1,
  matchSeq: 0,
  createdAt: null,
  updatedAt: null,
})

function deepClone(value) {
  return JSON.parse(JSON.stringify(value))
}

function migrateLegacy(saved) {
  if (!saved?.started || !Array.isArray(saved.players) || !Array.isArray(saved.courts)) return null
  const migrated = deepClone(saved)
  migrated.matchSeq = migrated.matchSeq || 0
  migrated.courts = migrated.courts.map(court => {
    if (!court.match) return { id: court.id, format: court.format || saved.format || 'doubles', match: null }
    migrated.matchSeq++
    const matchId = court.match.id || migrated.matchSeq
    return {
      id: court.id,
      format: court.format || saved.format || 'doubles',
      match: {
        id: matchId,
        sequence: court.match.id || migrated.matchSeq,
        format: court.match.format || court.format || 'doubles',
        teamA: court.match.teamA || [],
        teamB: court.match.teamB || [],
        status: 'active',
      },
    }
  })
  migrated.history = (migrated.history || []).map((entry, index) => ({
    id: `migrated-result-${index + 1}`,
    matchId: null,
    courtId: null,
    teamA: entry.teamA || [],
    teamB: entry.teamB || [],
    sa: entry.sa,
    sb: entry.sb,
    delta: entry.delta,
    recordedAt: null,
    undoAvailable: false,
    snapshot: null,
  }))
  migrated.schemaVersion = 2
  migrated.status = 'active'
  migrated.started = true
  migrated.activity = migrated.activity || []
  migrated.createdAt = migrated.createdAt || new Date().toISOString()
  migrated.updatedAt = new Date().toISOString()
  return migrated
}

function load() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (raw) {
      const saved = JSON.parse(raw)
      if (saved?.schemaVersion === 2 && saved.session?.started) {
        Object.assign(state, saved.session)
        return
      }
    }

    const legacyRaw = localStorage.getItem(LEGACY_KEY)
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw)
      const migrated = migrateLegacy(legacy.state)
      if (migrated) Object.assign(state, migrated)
    }
  } catch {
    // Keep the app usable in memory when storage is blocked or corrupted.
  }
}

function save() {
  try {
    if (!state.started) {
      localStorage.removeItem(SESSION_KEY)
      return
    }
    state.updatedAt = new Date().toISOString()
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      schemaVersion: 2,
      session: deepClone(state),
      savedAt: state.updatedAt,
    }))
  } catch {
    // Persistence errors are also exposed through the storage warning component state.
  }
}

load()
watch(state, save, { deep: true })

const byId = id => state.players.find(player => player.id === id)
const onCourt = computed(() => new Set(
  state.courts.flatMap(court => court.match
    ? [...court.match.teamA, ...court.match.teamB]
    : [])))
const queue = computed(() => queueOrder(state.players, onCourt.value))
const standings = computed(() => [...state.players].sort((a, b) =>
  b.mmr - a.mmr || b.wins - a.wins || b.pf - b.pa - (a.pf - a.pa) || a.id - b.id))

const newPlayer = (name, games = 0, mmr = START_MMR) => ({
  id: state.nextId++,
  name,
  mmr,
  games,
  wins: 0,
  losses: 0,
  pf: 0,
  pa: 0,
  last: 0,
  streak: 0,
  bestStreak: 0,
  lastPlayed: state.counter,
  active: true,
  partners: {},
  opponents: {},
  tie: state.nextId * 1000 + Math.random(),
})

function appendActivity(type, details = {}) {
  state.activity.unshift({
    id: `event-${Date.now()}-${state.activity.length + 1}`,
    type,
    timestamp: new Date().toISOString(),
    details,
  })
}

function fillCourts() {
  if (!state.started) return
  const free = state.courts.filter(court => !court.match)
  buildMatches(state.players, onCourt.value, free).forEach(({ court, teamA, teamB }) => {
    court.match = {
      id: ++state.matchSeq,
      sequence: state.matchSeq,
      courtId: court.id,
      teamA,
      teamB,
      format: court.format,
      status: 'active',
      createdAt: new Date().toISOString(),
    }
  })
}

function start(names, format, courtCount) {
  const normalized = [...new Set(names.map(name => name.trim()).filter(Boolean).map(name => name.toLowerCase()))]
    .map(key => names.find(name => name.trim().toLowerCase() === key)?.trim())
  if (courtCount < 1 || courtCount > 8) return false
  const minimum = format === 'doubles' ? 4 : 2
  if (normalized.length < minimum) return false

  const now = new Date().toISOString()
  Object.assign(state, {
    schemaVersion: 2,
    status: 'active',
    started: true,
    format,
    autoFill: true,
    players: [],
    courts: Array.from({ length: courtCount }, (_, index) => ({
      id: index + 1,
      label: `Court ${index + 1}`,
      format,
      match: null,
    })),
    history: [],
    activity: [],
    counter: 0,
    nextId: 1,
    matchSeq: 0,
    createdAt: now,
    updatedAt: now,
  })
  normalized.forEach(name => state.players.push(newPlayer(name)))
  appendActivity('session_started', { format, courtCount, playerCount: normalized.length })
  fillCourts()
  return true
}

function setCourtFormat(courtId, format) {
  const court = state.courts.find(item => item.id === courtId)
  if (!court || !['singles', 'doubles'].includes(format)) return false
  court.format = format
  if (!court.match && state.autoFill) fillCourts()
  return true
}

function toggleAutoFill() {
  state.autoFill = !state.autoFill
  if (state.autoFill) fillCourts()
}

function submitScore(courtId, scoreA, scoreB) {
  const court = state.courts.find(item => item.id === courtId)
  const match = court?.match
  if (!match || ![scoreA, scoreB].every(score => Number.isInteger(score) && score >= 0) || scoreA === scoreB) {
    return false
  }

  const teamAWon = scoreA > scoreB
  const winningIds = teamAWon ? match.teamA : match.teamB
  const losingIds = teamAWon ? match.teamB : match.teamA
  const winningPoints = teamAWon ? scoreA : scoreB
  const losingPoints = teamAWon ? scoreB : scoreA
  const teamAverage = ids => ids.reduce((total, id) => total + byId(id).mmr, 0) / ids.length
  const delta = mmrDelta(teamAverage(winningIds), teamAverage(losingIds), winningPoints, losingPoints)
  const affectedSnapshot = deepClone(Object.fromEntries(
    [...winningIds, ...losingIds].map(id => [id, deepClone(byId(id))])))

  state.counter++
  const applyTeam = (ids, foes, sign, pointsFor, pointsAgainst) => ids.forEach(id => {
    const player = byId(id)
    player.mmr += sign * delta
    player.last = sign * delta
    player.games++
    player.pf += pointsFor
    player.pa += pointsAgainst
    player.lastPlayed = state.counter
    if (sign > 0) {
      player.wins++
      player.streak++
      player.bestStreak = Math.max(player.bestStreak, player.streak)
    } else {
      player.losses++
      player.streak = 0
    }
    ids.filter(otherId => otherId !== id).forEach(otherId => {
      player.partners[otherId] = (player.partners[otherId] ?? 0) + 1
    })
    foes.forEach(otherId => {
      player.opponents[otherId] = (player.opponents[otherId] ?? 0) + 1
    })
  })

  applyTeam(winningIds, losingIds, 1, winningPoints, losingPoints)
  applyTeam(losingIds, winningIds, -1, losingPoints, winningPoints)

  const names = ids => ids.map(id => byId(id).name)
  state.history.unshift({
    id: `result-${Date.now()}-${state.matchSeq}`,
    matchId: match.id,
    sequence: match.sequence,
    courtId: court.id,
    teamA: names(match.teamA),
    teamB: names(match.teamB),
    teamAIds: [...match.teamA],
    teamBIds: [...match.teamB],
    sa: scoreA,
    sb: scoreB,
    delta,
    recordedAt: new Date().toISOString(),
    undoAvailable: true,
    snapshot: affectedSnapshot,
  })
  match.status = 'completed'
  court.match = null
  appendActivity('result_recorded', { courtId: court.id, scoreA, scoreB, delta })
  if (state.autoFill) fillCourts()
  return true
}

function undoLatestResult() {
  const latest = state.history[0]
  const result = latest?.undoAvailable ? latest : null
  if (!result?.snapshot) return false

  Object.entries(result.snapshot).forEach(([id, snapshot]) => {
    const player = byId(Number(id))
    if (player) Object.assign(player, deepClone(snapshot))
  })
  result.undoAvailable = false
  result.undoneAt = new Date().toISOString()
  appendActivity('result_undone', { resultId: result.id })

  if (state.autoFill) {
    const latestSequence = state.history.find(entry => entry.undoAvailable)?.sequence
    if (latestSequence === undefined || result.sequence === latestSequence) fillCourts()
  }
  return true
}

function cancelMatch(courtId) {
  const court = state.courts.find(item => item.id === courtId)
  if (!court?.match) return false
  court.match.status = 'cancelled'
  court.match.cancelledAt = new Date().toISOString()
  appendActivity('match_cancelled', { courtId, matchId: court.match.id })
  court.match = null
  if (state.autoFill) fillCourts()
  return true
}

function toggleSitOut(id) {
  const player = byId(id)
  if (!player) return false
  player.active = !player.active
  if (player.active && !onCourt.value.has(id) && state.autoFill) fillCourts()
  return true
}

function addPlayer(raw) {
  const name = raw.trim()
  if (!name || state.players.some(player => player.name.toLowerCase() === name.toLowerCase())) return false
  const active = state.players.filter(player => player.active)
  const average = state.players.length
    ? Math.round(state.players.reduce((total, player) => total + player.mmr, 0) / state.players.length)
    : START_MMR
  state.players.push(newPlayer(name,
    active.length ? Math.min(...active.map(player => player.games)) : 0,
    average))
  if (state.autoFill) fillCourts()
  return true
}

function reset() {
  Object.assign(state, {
    status: 'not_started',
    started: false,
    format: 'doubles',
    autoFill: true,
    players: [],
    courts: [],
    history: [],
    activity: [],
    counter: 0,
    nextId: 1,
    matchSeq: 0,
    createdAt: null,
    updatedAt: null,
  })
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    // State still resets in memory.
  }
}

export const useSession = () => ({
  state,
  queue,
  onCourt,
  standings,
  byId,
  start,
  fillCourts,
  submitScore,
  undoLatestResult,
  cancelMatch,
  toggleSitOut,
  toggleAutoFill,
  setCourtFormat,
  addPlayer,
  reset,
})
