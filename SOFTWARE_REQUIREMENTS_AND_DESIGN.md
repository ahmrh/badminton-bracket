# Badminton Session Manager

## 1. Purpose

Create a local-first badminton session application that makes it fast to:

- register players and courts;
- assign fair singles or doubles matches;
- record scores and update ratings;
- manage sit-outs and late players;
- review results and standings; and
- recover a session after a refresh or accidental close.

The replacement should preserve the core experience of the existing project: one active session, no account required, and browser-only data. It should improve correctness, accessibility, data durability, match transparency, and testability.

## 2. Product Goals

1. A new session can be set up and first matches assigned in under 30 seconds.
2. Match assignment is fair and deterministic from a visible queue.
3. Every score-changing action can be corrected safely.
4. Refreshing or closing the browser does not lose active matches or results.
5. Desktop and mobile layouts are usable without horizontal scrolling.
6. Core workflows work by keyboard and with screen readers.
7. The application works offline after it has been loaded.

## 3. Terminology

- **Session**: one event or play period, containing players, courts, matches, and results.
- **Player**: a person enrolled in the session.
- **Court**: a physical playing area that can run one active match.
- **Match**: a singles or doubles pairing on a court with two teams and an optional result.
- **Queue**: active players not currently assigned to a match, ordered by play fairness.
- **Rating**: a session-specific skill estimate starting at 1000.
- **Result**: the immutable, auditable record produced when a score is submitted.

## 4. Functional Requirements

### FR-1: Session setup

The user can enter one player name per line.

- whitespace around a name is trimmed;
- names are unique, case-insensitively within a session;
- empty lines are ignored;
- at least 2 players are required for singles;
- at least 4 players are required for doubles;
- if singles and doubles are mixed across courts, at least 2 players are required, but assignment must fit each court;
- the player count, court count, and default match format are validated before starting;
- court count is an integer from 1 through 8;
- a confirmation is shown before replacing an existing session.

### FR-2: Session lifecycle

The application supports exactly these states:

- `not_started`: setup screen;
- `active`: one or more courts and active/idle players;
- `ended`: optional confirmed final summary;
- `locked`: no mutations after a session is explicitly closed.

The user can:

- start a session;
- pause and resume automatic match assignment;
- end a session only after confirmation;
- export a completed or active session;
- create a new session.

Ending a session must require a separate confirmation when results exist.

### FR-3: Player management

The player model includes:

- stable unique ID;
- display name;
- active/sitting-out status;
- rating;
- games, wins, losses;
- points for and against;
- current and best winning streak;
- last match sequence number;
- partner counts;
- opponent counts;
- optional preferred display format;
- session join sequence.

The user can:

- add a late player by name;
- reject duplicate names;
- calculate an initial rating from the active-session average;
- give a new player the lowest game count among active players;
- mark a player as active or sitting out;
- edit a display name when it remains unique;
- remove a player only if they have no active match and no results.

### FR-4: Automatic queue assignment

Players on active matches are excluded from assignment.

The queue is ordered by:

1. active status;
2. ascending games played;
3. longest time since last played;
4. stable join or tie-breaker ID.

When courts are filled:

- court format and occupied capacity determine available slots;
- no active player is assigned to more than one match;
- courts are filled in court order;
- if one court cannot fit, assignment continues to smaller or subsequent compatible courts;
- no match is silently changed after a court is reassigned.

Manual filling is available when automatic filling is disabled.

### FR-5: Match balancing

For a doubles match, evaluate all 3 partitions of 4 ordered players and select the minimum-cost partition:

$$
\text{cost} = |\text{MMR}_A-\text{MMR}_B|
+ 60N_{partner}
+ 15N_{opponent}
$$

Where:

- $N_{partner}$ is repeated partnership count across both teams;
- $N_{opponent}$ is repeated opponent count across the pairings.

For singles, pair similar ratings. Repeated opponent matchups receive a penalty. The original queue priority decides who enters the pool before skill matching is applied.

All matchmaking functions must be pure and accept explicit player, history, and court inputs.

### FR-6: Court formats

Each court has an independent singles or doubles format.

- changing format while a match is active applies to the next match, not the active match;
- a free court changes format immediately;
- if automatic filling is enabled, changing an empty court fills it when possible;
- format changes are not allowed to alter an active match.

### FR-7: Score submission

The user enters integer scores greater than or equal to zero for both teams.

- equal scores are rejected;
- a tie-break-style game result is not inferred from a value;
- negative, fractional, missing, and non-numeric values are rejected;
- score submission requires the match to be active;
- the current match status is shown near the score inputs;
- successful submission creates one result and closes the match atomically;
- if a court is auto-filling, its next match is generated after the result is committed.

### FR-8: Rating calculation

The rating system is Elo-style and session-scoped.

For teams A and B:

- team average MMR is the average of all participating players;
- winner surprise is $1-\text{expectedWin}$;
- margin is $(winnerPoints-loserPoints)/\max(winnerPoints,1)$;
- rating change is

$$
\Delta = \max(1, \operatorname{round}(32(1-\text{expectedWin})(1+\text{margin})))
$$

- all winners receive $+\Delta$ and all losers receive $-\Delta$;
- the result is one rating update shared across participants;
- rating updates are calculated once and applied atomically;
- participants, teams, scores, margin, and rating delta are retained in the result.

The implementation must expose this calculation as a pure function and test it independently.

### FR-9: Undo and corrections

The application provides a recent-result undo action with explicit confirmation.

Undo must:

- reverse player wins, losses, streaks, game counts, points, ratings, partner/opponent counts, and last-played state;
- remove the result and its match record;
- return the affected match participants to the court queue state as appropriate;
- support multiple independent undo operations in reverse chronological order;
- not expose an undo for a result that has already been removed or superseded.

A result editing or correction workflow may be implemented by undo followed by resubmission. It must not silently overwrite historical state.

### FR-10: Match cancellation

Cancelling an active match:

- requires one confirmation for a match that has started;
- makes the match record cancelled without changing player statistics;
- returns all participants to the queue;
- optionally triggers auto-filling;
- records a cancellation event for audit purposes.

### FR-11: Leaderboard

The leaderboard is sorted by:

1. rating descending;
2. wins descending;
3. stable player ID.

It displays:

- rank;
- name;
- rating tier and raw rating;
- win-loss record;
- games played;
- points difference;
- streak;
- active/idle/on-court status;
- sit-out action.

A sorting control may expose rating, win count, or points difference.

### FR-12: Session history

The result history is readable in a separate view and contains:

- court number;
- match sequence number;
- Team A and Team B;
- submitted and winning scores;
- rating delta;
- result timestamp;
- undo availability;
- cancellation state.

The active session exports to JSON. Importing is optional and must validate the entire data shape before replacing state.

## 5. Non-Functional Requirements

### NFR-1: Local-first operation

- the application is usable on browsers with localStorage disabled, with an in-memory warning;
- persistence is debounced and transactional;
- corrupt or unsupported saved data is never silently accepted;
- data schema includes a major version;
- storage failures are surfaced to the user;
- session data is never sent to a server.

### NFR-2: PWA behavior

- the application is installable as a PWA;
- static assets are cached for offline startup;
- dynamic session data remains browser-local;
- there is a clear reload/update flow for app deployments.

### NFR-3: Accessibility

- semantic HTML is used for forms, tables, navigation, and status regions;
- touch targets are at least 44px on mobile;
- all icon actions have accessible names;
- keyboard focus has a visible indicator;
- score validation and storage warnings use live regions;
- the UI honors `prefers-reduced-motion`;
- text contrast meets WCAG AA.

### NFR-4: Responsive behavior

- one-column layout at narrow widths;
- courts and queue remain the primary mobile views;
- leaderboard is viewable without duplicated horizontal layout;
- no horizontal overflow at 320px width;
- dense tables become rank cards below 640px.

### NFR-5: Reliability

- domain actions run without Vue component coupling;
- mutations are atomic in pure state transitions;
- invalid actions return typed results rather than silently failing;
- no random animation state affects match assignment;
- unexpected data conflicts are reported rather than duplicated.

### NFR-6: Testability

The project includes unit tests for matchmaking, rating updates, queue ordering, undo, persistence migration, and invalid score handling. Components have focused interaction tests for setup, score submission, sit-out, and late-player flows.

## 6. Recommended Technology

- Vue 3 with Composition API;
- TypeScript;
- Vite;
- Pinia or a small typed state-management module;
- Vitest and Vue Test Utils/Testing Library;
- Tailwind CSS or a deliberate CSS token system;
- a PWA plugin or equivalent service worker;
- no backend for the MVP.

TypeScript is strongly preferred because this application has multiple state shapes and many invariant-sensitive domain operations.

## 7. Domain Model

```text
Session
├── id
├── status: not_started | active | ended
├── createdAt
├── updatedAt
├── settings
│   ├── defaultFormat
│   ├── courtCount
│   ├── autoFill
│   └── ratingConfig
├── players[]
├── courts[]
├── matches[]
└── results[]

Player
├── id
├── name
├── active
├── rating
├── games, wins, losses
├── pointsFor, pointsAgainst
├── streak, bestStreak
├── lastPlayedAtSequence
└── relationshipCounts

Court
├── id
├── label
├── format
└── activeMatchId?

Match
├── id
├── sequence
├── courtId
├── format
├── teamA: PlayerId[]
├── teamB: PlayerId[]
├── status: pending | active | completed | cancelled
├── createdAt
└── startedAt?

Result
├── id
├── matchId
├── courtId
├── teamA
├── teamB
├── scoreA
├── scoreB
├── ratingDelta
├── ratingBefore
├── ratingAfter
├── recordedAt
└── undoAvailable

ActivityEvent
├── id
├── sessionId
├── type
├── actorless? (local device action)
├── timestamp
└── details
```

## 8. State Transition Design

### Starting a session

```text
validate setup
  -> create session
  -> initialize players
  -> initialize courts
  -> generate matches for available courts
  -> persist snapshot
```

### Submitting a result

```text
validate match and score
  -> calculate rating delta
  -> snapshot affected players
  -> create immutable result
  -> update match status to completed
  -> clear court active match
  -> update players and relationship counts
  -> append activity event
  -> persist snapshot
  -> optionally fill free courts
```

The result and all player updates must be committed from one state-transition function. Components must not calculate ratings or mutate player objects directly.

### Undoing a result

```text
validate undo availability
  -> restore player snapshot from result
  -> mark result undo unavailable or remove it
  -> mark match completed and undone
  -> append activity event
  -> optionally remove/replace newly generated matches
  -> persist snapshot
```

Undo must be last-action or targeted with conflict detection. The safer MVP is a chronological undo stack: an entry can only be undone if no dependent action has made it unsafe.

### Cancelling a match

```text
validate active match
  -> mark match cancelled
  -> clear court active match
  -> append activity event
  -> optionally fill free courts
```

## 9. Architecture

```text
src/
├── app/
│   ├── routes or AppShell.vue
│   └── theme.ts
├── domain/
│   ├── session.ts
│   ├── player.ts
│   ├── court.ts
│   ├── match.ts
│   ├── matchmaking.ts
│   ├── rating.ts
│   ├── queue.ts
│   └── undo.ts
├── application/
│   ├── sessionStore.ts
│   └── useSessionActions.ts
├── infrastructure/
│   ├── storage.ts
│   ├── migrations.ts
│   └── exportImport.ts
├── components/
│   ├── setup/
│   ├── court/
│   ├── queue/
│   ├── leaderboard/
│   └── history/
└── tests/
    ├── domain/
    ├── integration/
    └── fixtures/
```

### Dependency boundaries

- domain functions never import Vue or browser APIs;
- application actions coordinate domain transitions and persistence;
- components emit intents and render state;
- storage is the only code allowed to read or write localStorage;
- animation and decorative behavior live in presentation components and never affect data decisions.

## 10. UI Structure

### Setup view

- session title, optional;
- player textarea;
- player count and validation feedback;
- default format segmented control;
- court count stepper;
- court format preview;
- start session action.

### Session view

- persistent header: session name/status and app menu;
- primary court board;
- queue and sit-out panel;
- mobile tab or bottom navigation for Courts, Players, History;
- desktop courts and ranking/queue side-by-side.

### Match card

- court label and format;
- Team A and Team B names;
- player rating/rank in secondary text;
- score entry;
- clear winner and error states;
- save/cancel actions;
- format control for the next match only.

### Leaderboard

- responsive table/card presentation;
- raw rating plus tier label;
- status and sit-out controls;
- late-player form;
- optional search and sort controls.

### History view

- reverse chronological results;
- score, teams, timestamp, and rating delta;
- undo action;
- cancelled matches separately;
- export action.

## 11. Persistence and Data Safety

Use a versioned key such as:

```text
badminton-session:v2
```

Stored object:

```ts
interface StoredSession {
  schemaVersion: 2;
  session: Session;
  savedAt: string;
}
```

Storage requirements:

- every accepted mutation updates `updatedAt`;
- writes use `JSON.stringify` from one immutable snapshot;
- an atomic swap is performed in memory before persistence;
- load failures show a recovery action rather than silently resetting;
- unsupported schema versions are never coerced into valid-looking sessions;
- known schema migrations are isolated and tested;
- export includes schema version and `exportedAt` metadata.

## 12. User-Facing Error Handling

Examples:

- not enough players for the configured format;
- duplicate player name;
- tie score;
- missing score;
- match is no longer active;
- player is already on court;
- storage unavailable;
- saved data is unreadable or unsupported;
- undo target is no longer the latest reversible action.

Messages should explain the failed action and, if possible, the next valid action. Validation errors should not remove entered values unexpectedly.

## 13. Acceptance Criteria

### AC-1: Setup

- Given a setup with 4 unique names and 1 doubles court, starting creates 1 active doubles match and 2 idle queue players.
- Given duplicate names, only one player is created and the UI identifies the duplicate.
- Given fewer than 2 singles or 4 doubles players, Start Session is disabled.

### AC-2: Fair queue

- After 3 games, player game counts are used before random tie-breakers.
- A player never appears in two active matches.
- A sit-out remains excluded until reactivated.
- A player on an active match finishing normally returns with one game counted and participates in later queue ordering.

### AC-3: Score and rating

- Submitting 21-19 updates the winner and loser by the calculated $\Delta$.
- Both players on a doubles team receive identical $\Delta$.
- The sum of all rating deltas is zero for a doubles or singles match.
- A 21-21 submission is rejected.
- A result submission creates exactly one result and clears exactly one court match.

### AC-4: Undo

- Undo restores all player fields and relationship counts changed by a result.
- Undo removes the result from the active history.
- Undo twice restores the state before both results in reverse chronological order.

### AC-5: Persistence

- Refreshing during an active match restores the match and both scores as entered.
- Refreshing after 5 results restores standings and history.
- Clearing site data starts a clean setup state.

### AC-6: Responsive/accessibility

- At 320px, setup and score entry have no horizontal overflow.
- Keyboard navigation reaches every court, player, and history action.
- Reduced-motion mode disables reel and spin animations.
- Status changes are announced by live regions.

## 14. Test Matrix

| Area | Unit | Integration |
|---|---|---|
| Setup | name normalization and court validation | create first session and fill courts |
| Queue | game/wait order and stable ties | late join and sit-out behavior |
| Matchmaking | singles/doubles capacity and repeated pair penalties | mixed court formats |
| Rating | Elo and margin calculations | submit 1-v-1 and 2-v-2 |
| Undo | reverse player snapshot | undo history and refill |
| Cancellation | status-only transition | cancel and refill |
| Persistence | serialize/migrate/reject data | refresh active session |
| UI | accessible labels and validation | setup, score, queue, leaderboard |

## 15. MVP Scope

### Included

- session setup;
- singles/doubles courts;
- automatic and manual filling;
- queue and sit-out controls;
- rating and leaderboard;
- score submission;
- cancellation;
- recent-result undo;
- local persistence;
- responsive desktop/mobile UI;
- PWA/offline shell;
- JSON export.

### Explicitly deferred

- accounts or server synchronization;
- multiple simultaneous sessions;
- club-wide cross-session ratings;
- tournament brackets and elimination stages;
- public links or remote match judging;
- payment or attendance tracking;
- imported historical rating calculations;
- real-time collaboration.

## 16. Migration from the Existing App

The existing app can serve as the behavior reference, but the rebuild should not copy the storage module or component mutation patterns verbatim.

Migration priorities:

1. preserve session-local rating start value of 1000;
2. preserve queue fairness by games and last-played sequence;
3. preserve partner/opponent penalties and Elo-style rating math;
4. preserve singles/doubles court formats;
5. add explicit match and result identities;
6. add schema versioning and undo;
7. replace direct component-to-store mutations with typed session actions;
8. support import/export only after the v2 schema is finalized.

Existing v1 localStorage data may be migrated if it has the shape:

```text
badminton-bracket:v1
```

Migration should:

- validate every player, court, match, and history entry;
- create unique match IDs for active matches;
- create result IDs and timestamps when timestamps are missing, or mark them as migrated;
- keep the original v1 key unchanged until migration succeeds;
- allow the user to choose whether to migrate or start a clean session;
- preserve v1 values in a backup key after a successful migration.

## 17. Definition of Done

The redesigned software is complete when:

- setup and court assignment work for singles, doubles, and mixed courts;
- all mutations pass domain invariants;
- no component calculates match balance or applies player statistics directly;
- active sessions survive refresh and deploy without backend support;
- undo and cancellation are covered by tests;
- mobile and keyboard flows pass review;
- production build and test suite pass in CI;
- one migration fixture from the current v1 storage format is validated.
