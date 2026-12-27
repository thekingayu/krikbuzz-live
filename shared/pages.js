// Direct URLs are rendered as independent HTML documents by Vite.
export const pages = {
  live: 'Live scores',
  matches: 'Fixtures & results',
  analytics: 'Match analytics',
  players: 'Player comparison',
  history: 'Match history',
  feed: 'Ball by ball',
  predict: 'Predictions',
  chat: 'Fan chat',
  ask: 'Ask the match',
  board: 'Leaderboard',
  admin: 'Admin dashboard',
}
export const titleFor = (page) => pages[page] + ' · Krikbuzz Live'
