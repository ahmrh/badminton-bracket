<script setup>
import { ref, watchEffect } from 'vue'
import { useSession } from './stores/session'
import SetupPanel from './components/SetupPanel.vue'
import CourtBoard from './components/CourtBoard.vue'
import Leaderboard from './components/Leaderboard.vue'

const { state, reset } = useSession()
const tab = ref('courts')
const storageAvailable = ref(true)
try {
  localStorage.setItem('badminton-storage-check', '1')
  localStorage.removeItem('badminton-storage-check')
} catch {
  storageAvailable.value = false
}
const THEME_KEY = 'badminton-bracket:theme'
const readTheme = () => {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark' }
  catch { return 'dark' }
}
const theme = ref(readTheme())

watchEffect(() => {
  document.documentElement.dataset.theme = theme.value
  try { localStorage.setItem(THEME_KEY, theme.value) } catch { /* ignore */ }
})

const tabs = [
  ['courts', 'Courts'],
  ['players', 'Players'],
  ['history', 'History'],
]

function endSession() {
  const message = state.history.length
    ? 'End this session and clear all players, ratings, and results? Export first if you need a copy.'
    : 'Start a new session? This clears the saved session.'
  if (confirm(message)) reset()
}
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <a class="brand" href="#" aria-label="Badminton Session Manager home">
        <span class="brand-mark" aria-hidden="true">B</span>
        <span>
          <strong>Badminton</strong>
          <small>Session manager</small>
        </span>
      </a>

      <div class="topbar-actions">
        <span v-if="state.started" class="session-status"><i></i> Session live</span>
        <button class="icon-button" :aria-label="`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`"
          @click="theme = theme === 'dark' ? 'light' : 'dark'">
          {{ theme === 'dark' ? 'Light' : 'Dark' }}
        </button>
        <button v-if="state.started" class="button button-danger" @click="endSession">End session</button>
      </div>
    </header>

    <main>
      <p v-if="!storageAvailable" class="storage-warning" role="status">Browser storage is unavailable. This session will work only until the page closes.</p>
      <SetupPanel v-if="!state.started" />

      <template v-else>
        <nav class="mobile-tabs" aria-label="Session sections">
          <button v-for="[key, label] in tabs" :key="key"
            :class="{ active: tab === key }" :aria-pressed="tab === key" @click="tab = key">
            {{ label }}
          </button>
        </nav>

        <div class="session-grid">
            <div :class="tab === 'courts' || tab === 'history' ? 'mobile-active' : 'mobile-hidden'">
            <CourtBoard :view="tab === 'history' ? 'history' : 'courts'" />
          </div>
          <aside :class="tab === 'players' ? 'mobile-active' : 'mobile-hidden'">
            <Leaderboard />
          </aside>
        </div>
      </template>
    </main>
  </div>
</template>
