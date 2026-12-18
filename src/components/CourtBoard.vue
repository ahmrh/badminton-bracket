<script setup>
import { useSession } from '../stores/session'
import MatchCard from './MatchCard.vue'
import PlayerQueue from './PlayerQueue.vue'

defineProps({ view: { type: String, default: 'courts' } })
const session = useSession()
const { state, queue } = session

function undo() {
  if (!confirm('Undo the latest saved result and restore its player ratings?')) return
  session.undoLatestResult()
}

function exportSession() {
  const blob = new Blob([JSON.stringify({
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    session: state,
  }, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `badminton-session-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  URL.revokeObjectURL(link.href)
}
</script>

<template>
  <section class="court-column">
    <template v-if="view === 'courts'">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Live play</p>
          <h2>Courts <span>{{ state.courts.length }}</span></h2>
        </div>
        <label class="toggle">
          <input type="checkbox" :checked="state.autoFill" @change="session.toggleAutoFill" />
          <span>Auto-fill</span>
        </label>
      </div>

      <div class="court-list">
        <MatchCard v-for="court in state.courts" :key="court.id" :court="court" />
      </div>

      <button v-if="!state.autoFill" class="button button-secondary fill-button" @click="session.fillCourts()">
        Fill open courts
      </button>

      <PlayerQueue />

      <div v-if="state.history.length" class="recent-results">
        <div class="recent-heading">
          <h3>Recent results</h3>
          <span>{{ state.history.length }} total</span>
        </div>
        <article v-for="result in state.history.slice(0, 4)" :key="result.id" class="recent-row">
          <span>{{ result.teamA.join(' & ') }}</span>
          <strong>{{ result.sa }}-{{ result.sb }}</strong>
          <span>{{ result.teamB.join(' & ') }}</span>
        </article>
      </div>
    </template>

    <template v-else>
      <div class="section-heading">
        <div>
          <p class="eyebrow">Session log</p>
          <h2>Match history</h2>
        </div>
        <button class="button button-secondary" @click="exportSession">Export JSON</button>
      </div>

      <div v-if="state.history.length" class="history-list">
        <article v-for="result in state.history" :key="result.id" class="history-row"
          :class="{ undone: !result.undoAvailable }">
          <div class="history-teams">
            <span>{{ result.teamA.join(' & ') }}</span>
            <strong>{{ result.sa }}-{{ result.sb }}</strong>
            <span>{{ result.teamB.join(' & ') }}</span>
          </div>
          <div class="history-meta">
            <span>Court {{ result.courtId || '—' }}</span>
            <span>Match {{ result.sequence || '—' }}</span>
            <span :class="result.delta > 0 ? 'positive' : ''">Rating {{ result.delta > 0 ? '+' : '' }}{{ result.delta }}</span>
          </div>
          <button v-if="result === state.history[0] && result.undoAvailable" class="text-button" @click="undo">Undo</button>
          <span v-else-if="!result.undoAvailable" class="undone-label">Undone</span>
        </article>
      </div>
      <div v-else class="empty-state">
        <strong>No results yet</strong>
        <p>Completed court scores will appear here.</p>
      </div>
    </template>
  </section>
</template>
