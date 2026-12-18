<script setup>
import { computed, ref } from 'vue'
import { useSession } from '../stores/session'

const session = useSession()
const text = ref('')
const format = ref('doubles')
const courtCount = ref(1)

const names = computed(() => [...new Map(
  text.value.split('\n').map(name => name.trim()).filter(Boolean).map(name => [name.toLowerCase(), name])
).values()])
const minimum = computed(() => format.value === 'doubles' ? 4 : 2)
const valid = computed(() => names.value.length >= minimum.value)

function start() {
  session.start(names.value, format.value, Math.max(1, Math.min(8, Number(courtCount.value) || 1)))
}
</script>

<template>
  <section class="setup-layout">
    <div class="setup-heading">
      <p class="eyebrow">New session</p>
      <h1>Set the line-up.</h1>
      <p>Enter the players, choose a format, and the courts will fill themselves.</p>
    </div>

    <div class="setup-panel">
      <div class="field">
        <div class="field-heading">
          <label for="players">Players</label>
          <span>{{ names.length }} {{ names.length === 1 ? 'player' : 'players' }}</span>
        </div>
        <textarea id="players" v-model="text" rows="9"
          placeholder="Alex&#10;Bailey&#10;Casey&#10;Drew&#10;Jamie&#10;Morgan"></textarea>
        <p class="field-help" :class="{ error: !valid }">
          {{ valid ? 'Names ready for a fair draw.' : `Add at least ${minimum} players to start.` }}
        </p>
      </div>

      <fieldset class="field">
        <legend>Default match format</legend>
        <div class="segmented-control">
          <button type="button" :class="{ active: format === 'singles' }" :aria-pressed="format === 'singles'"
            @click="format = 'singles'">
            <strong>Singles</strong><small>1 vs 1</small>
          </button>
          <button type="button" :class="{ active: format === 'doubles' }" :aria-pressed="format === 'doubles'"
            @click="format = 'doubles'">
            <strong>Doubles</strong><small>2 vs 2</small>
          </button>
        </div>
      </fieldset>

      <div class="court-count-field">
        <div>
          <label for="courts">Courts available</label>
          <p>Maximum 8 courts</p>
        </div>
        <input id="courts" v-model="courtCount" type="number" min="1" max="8" inputmode="numeric" />
      </div>

      <button class="button button-primary start-button" :disabled="!valid" @click="start">
        Start session
        <span aria-hidden="true">→</span>
      </button>
    </div>
  </section>
</template>
