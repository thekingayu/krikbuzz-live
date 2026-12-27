import { matchInfo, knownTeams, playerNames } from './fixtures.js'
import { overs } from './cricket.js'
export const refusal = "I can only answer from this match's recorded data."
export const intents = [
  'on_strike',
  'current_bowler',
  'over_score',
  'dot_balls',
  'extras',
  'top_sixes',
  'top_fours',
  'recent',
  'result',
  'top_scorer',
  'top_wicket_taker',
  'current_score',
  'run_rate',
  'required_rate',
  'sixes',
  'fours',
  'boundaries',
  'last_wicket',
  'partnership',
  'powerplay',
  'player',
  'target',
  'unknown',
]
const plain = (value) => value.toLowerCase().replaceAll('-', ' ')
const phrases = playerNames.map((name) => [name, new RegExp('\\b' + plain(name) + '\\b')])
const aliases = knownTeams.flatMap((team) =>
  [team.name, team.code].map((value) => [
    team.code,
    new RegExp('\\b' + plain(value) + "(?:['’]s)?\\b", 'g'),
  ]),
)
const hindiNames = {
  IND: 'भारत',
  AUS: 'ऑस्ट्रेलिया',
  PAK: 'पाकिस्तान',
  ENG: 'इंग्लैंड',
  SL: 'श्रीलंका',
  NZ: 'न्यूजीलैंड',
  SA: 'दक्षिण अफ्रीका',
  AFG: 'अफगानिस्तान',
  BAN: 'बांग्लादेश',
  WI: 'वेस्टइंडीज',
}
function findPlayer(q, m) {
  const roster = matchInfo(m).sides.flatMap((t) => t.xi)
  const full = phrases.filter(([, pattern]) => pattern.test(q)).map(([name]) => name)
  if (full.length) return full.length === 1 && roster.includes(full[0]) ? full[0] : false
  const tokens = q
    .split(/\W+/)
    .filter(
      (t) =>
        t.length >= 3 &&
        !/^(will|head|short|ball|green|salt|wood|king|hope|over|power|royal)$/.test(t),
    )
  const matches = roster.filter((n) =>
    plain(n)
      .split(' ')
      .some((t) => tokens.includes(t)),
  )
  if (matches.length > 1) return false
  if (!matches.length && /\b(?:kohli|dhoni|bumrah|warner|babar|sharma)\b/.test(q)) return false
  return matches[0]
}
export function parse(q, m) {
  const name = findPlayer(q, m)
  if (name === false) return { intent: 'unknown' }
  if (name) return { intent: 'player', name }
  const rules = [
    ['on_strike', /on strike|striker|batting (?:now|currently)|currently batting/],
    ['current_bowler', /bowling (?:now|currently)|current bowler|who(?:'s| is) bowling/],
    ['result', /\b(?:who won|match result|winner of this match)\b/],
    ['top_sixes', /(?:most|highest|leading).*six|(?:most|highest).*6s/],
    ['top_fours', /(?:most|highest|leading).*four|(?:most|highest).*4s/],
    ['dot_balls', /dot balls?|dots\b/],
    ['extras', /extras?|how many (?:wides|no balls|byes)/],
    ['recent', /last (?:6|six) (?:balls|deliveries)/],
    ['over_score', /(?:score|runs|wickets).*?(?:\bover\s*#?\s*\d+|\d+(?:th|st|nd|rd)? overs?\b)/],
    ['last_wicket', /last wicket|who (was|got) out|last dismissal|last (?:player|batter) out/],
    [
      'top_wicket_taker',
      /most wickets|best bowl|top bowl|leading bowl|top wicket|leading wicket|highest wicket|took the most/,
    ],
    [
      'top_scorer',
      /top (?:run|scor|bat)|most runs|highest (?:run|scor)|leading (?:run|scor|bat)|scored (?:the )?most/,
    ],
    ['powerplay', /power ?play|first (?:6|six) overs/],
    ['partnership', /partnership|current stand/],
    ['required_rate', /required|rrr|asking rate|need.*(?:rate|per over)/],
    ['run_rate', /run[ -]?rate|crr|runs per over/],
    ['target', /target|need.*win|runs needed/],
    ['boundaries', /boundar|four.*six|six.*four/],
    ['sixes', /\b(?:sixes|6s|six)\b/],
    ['fours', /\b(?:fours|4s|four)\b/],
    ['current_score', /score|how many (?:runs|wickets|overs)|kitne run|total runs|match status/],
  ]
  return { intent: rules.find(([, r]) => r.test(q))?.[0] || 'unknown' }
}
export function getFact(intent, m, repo, q, name) {
  const f = matchInfo(m)
  const [first, second] = f.id === 'demo' ? ['Mumbai', 'Delhi'] : f.teams
  const s = m.scoreboard
  const both =
    q.includes('both') ||
    (q.includes('match') && !/mumbai|delhi|(?:1st|2nd|first|second) innings/.test(q))
  const chosen =
    q.includes('mumbai') || /first innings|1st innings/.test(q)
      ? 1
      : q.includes('delhi') || /second innings|2nd innings/.test(q)
        ? 2
        : s.innings
  const scope = chosen === 1 && s.first ? s.first : chosen === s.innings ? s : null
  if (!scope) return null
  const label = scope.team
  const table = both && s.first ? [s.first, s] : [scope]
  const overMatch = q.match(/\bover\s*#?\s*(\d+)|(\d+)(?:th|st|nd|rd)?\s+overs?\b/)
  const overNumber = Number(overMatch?.[1] || overMatch?.[2])
  if (
    overMatch &&
    (!Number.isSafeInteger(overNumber) ||
      overNumber < 1 ||
      overNumber > 20 ||
      !scope.byOver[overNumber - 1])
  )
    return null
  const byRuns = (a, b) => b.runs - a.runs
  switch (intent) {
    case 'result':
      return s.result || null
    case 'on_strike':
      return scope.finished || !scope.striker
        ? null
        : scope.striker + ' is on strike for ' + label + '.'
    case 'current_bowler':
      return scope.finished || !scope.currentOver.length
        ? null
        : scope.bowler +
            (scope.legalBalls % 6 === 0 && scope.currentOver.at(-1).legal
              ? ' bowled the last over.'
              : ' is bowling.')
    case 'dot_balls':
    case 'extras': {
      const o = overMatch ? overNumber - 1 : null
      const data = repo.totals(m, both && o === null ? 0 : chosen, o ?? 0, o ?? 19)
      const prefix = o === null ? (both ? 'This match' : label) : 'Over ' + overNumber
      if (intent === 'dot_balls') return prefix + ' — ' + data.dots + ' dot balls.'
      return (
        prefix +
        ' — ' +
        data.extras +
        ' extras (' +
        data.wides +
        ' wides, ' +
        data.noBalls +
        ' no-balls, ' +
        data.byes +
        ' byes and ' +
        data.legByes +
        ' leg byes).'
      )
    }
    case 'over_score': {
      if (!overMatch) return null
      if (/\b(after|first|through|end of)\b/.test(q)) {
        const d = repo.totals(m, chosen, 0, overNumber - 1)
        if (d.legal < overNumber * 6) return null
        return label + ' were ' + d.runs + '/' + d.wickets + ' after ' + overNumber + ' overs.'
      }
      const o = scope.byOver[overNumber - 1]
      return (
        'Over ' +
        overNumber +
        ' — ' +
        o.runs +
        ' runs and ' +
        o.wickets +
        ' wickets from ' +
        o.balls +
        ' legal deliveries.'
      )
    }
    case 'recent': {
      const a = scope.lastSix
      if (!a.length) return null
      return (
        'Last ' +
        a.length +
        ' deliveries — ' +
        a.reduce((n, b) => n + b.total_runs, 0) +
        ' runs, ' +
        a.filter((b) => b.wicket).length +
        ' wickets, ' +
        a.filter((b) => b.runs_bat === 4).length +
        ' fours and ' +
        a.filter((b) => b.runs_bat === 6).length +
        ' sixes.'
      )
    }
    case 'top_sixes':
    case 'top_fours': {
      const key = intent === 'top_sixes' ? 'sixes' : 'fours'
      const p = table.flatMap((x) => x.batters).sort((a, b) => b[key] - a[key])[0]
      return p?.[key]
        ? p.name + ' leads with ' + p[key] + ' ' + key + '.'
        : 'No ' + key + ' have been hit yet.'
    }
    case 'current_score':
      if (both && s.first && s.result)
        return (
          first +
          ' ' +
          s.first.runs +
          '/' +
          s.first.wickets +
          ', ' +
          second +
          ' ' +
          s.runs +
          '/' +
          s.wickets +
          '. ' +
          s.result +
          '.'
        )
      return (
        label + ' are ' + scope.runs + '/' + scope.wickets + ' after ' + scope.overs + ' overs.'
      )
    case 'run_rate':
      return label + ' are scoring at ' + scope.runRate.toFixed(2) + ' runs per over.'
    case 'required_rate':
      if (s.result) return s.result
      return s.requiredRate == null
        ? 'There is no active chase yet.'
        : second +
            ' need ' +
            s.need +
            ' from ' +
            s.ballsLeft +
            ' balls at ' +
            s.requiredRate.toFixed(2) +
            ' runs per over.'
    case 'target':
      if (s.result) return 'The target was ' + s.target + '. ' + s.result
      return !s.target
        ? 'The target will be set at the end of the first innings.'
        : 'The target is ' + s.target + '. ' + second + ' need ' + s.need + ' more runs.'
    case 'top_scorer': {
      const ranked = table.flatMap((x) => x.batters).sort(byRuns)
      const p = ranked[0]
      const leaders = ranked.filter((a) => a.runs === p?.runs)
      if (p?.runs && leaders.length > 1)
        return (
          leaders.map((a) => a.name).join(', ') +
          ' share the top score with ' +
          p.runs +
          ' runs each.'
        )
      return p?.runs
        ? p.name +
            ' is the top scorer with ' +
            p.runs +
            ' runs off ' +
            p.balls +
            (p.balls === 1 ? ' ball.' : ' balls.')
        : 'No batter has scored yet.'
    }
    case 'top_wicket_taker': {
      const p = table
        .flatMap((x) => x.bowlers)
        .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
      return p?.wickets
        ? p.name + ' leads with ' + p.wickets + ' wickets for ' + p.runs + ' runs.'
        : 'No bowler has taken a wicket yet.'
    }
    case 'last_wicket': {
      const p = repo.lastWicket(m, chosen)
      return p
        ? p.dismissed +
            ' was ' +
            p.wicket_kind +
            ' off ' +
            p.bowler +
            ' at ' +
            p.over +
            '.' +
            p.ball_in_over +
            '.'
        : 'No wickets have fallen in this innings.'
    }
    case 'partnership':
      return scope.finished
        ? 'This innings has ended.'
        : scope.striker +
            ' and ' +
            scope.nonStriker +
            ' have added ' +
            scope.partnership.runs +
            (scope.partnership.runs === 1 ? ' run' : ' runs') +
            ' off ' +
            scope.partnership.balls +
            (scope.partnership.balls === 1 ? ' ball.' : ' balls.')
    case 'powerplay': {
      const a = repo.totals(m, chosen, 0, 5)
      return (
        label +
        ' scored ' +
        a.runs +
        '/' +
        a.wickets +
        ' in ' +
        overs(a.legal) +
        ' powerplay overs.'
      )
    }
    case 'player': {
      const b = [s.first, s]
        .find((x) => x?.batters.some((p) => p.name === name))
        ?.batters.find((p) => p.name === name)
      const a = [s.first, s]
        .find((x) => x?.bowlers.some((p) => p.name === name))
        ?.bowlers.find((p) => p.name === name)
      if (!a && !b) return null
      return (
        name +
        ' ' +
        [
          b &&
            'scored ' +
              b.runs +
              ' off ' +
              b.balls +
              ' with ' +
              b.fours +
              ' fours and ' +
              b.sixes +
              ' sixes',
          a && 'took ' + a.wickets + ' for ' + a.runs + ' in ' + a.overs + ' overs',
        ]
          .filter(Boolean)
          .join(' and ') +
        '.'
      )
    }
    case 'sixes':
    case 'fours':
    case 'boundaries': {
      const n = q.match(/over\s*#?\s*(\d+)|(\d+)(?:th|st|rd|nd)?\s+over\b/)
      const over = n ? Number(n[1] || n[2]) : null
      const set =
        over == null
          ? repo.totals(m, both ? 0 : chosen)
          : repo.totals(m, chosen, over - 1, over - 1)
      if (n && !set.deliveries) return null
      const { fours: f, sixes: z } = set
      const fours = f + (f === 1 ? ' four' : ' fours'),
        sixes = z + (z === 1 ? ' six' : ' sixes')
      return (
        (n ? 'Over ' + over : both ? 'This match' : label) +
        ' — ' +
        (intent === 'sixes'
          ? sixes
          : intent === 'fours'
            ? fours
            : f +
              z +
              (f + z === 1 ? ' boundary (' : ' boundaries (') +
              fours +
              ' and ' +
              sixes +
              ')') +
        '.'
      )
    }
    default:
      return null
  }
}
// Deterministic equivalents for common Hindi and Hinglish voice requests.
export function translateQuestion(q) {
  if (/करियर|इतिहास|वर्ल्ड कप|विश्व कप|कल |कौन जीतेगा|भविष्य|पिछल[ाे] मैच/.test(q)) return 'career'
  const team = q.match(/(?:first|second|both) innings/)?.[0]
    ? q.match(/(?:first|second|both) innings/)[0] + ' '
    : q.includes('मुंबई')
      ? 'Mumbai '
      : q.includes('दिल्ली')
        ? 'Delhi '
        : ''
  const rules = [
    [/सबसे (?:ज़?्?यादा|अधिक).*विकेट|सबसे ज्यादा विकेट|sabse (?:zyada|jyada) wicket/, 'top wicket taker'],
    [/सबसे.*रन|टॉप स्कोर|sabse (?:zyada|jyada) run/, 'top scorer'],
    [/साझेदारी|पार्टनरशिप|saajhedari/, 'partnership'],
    [/जरूरी रन|ज़रूरी रन|चाहिए|रिक्वायर्ड|kitne run chahiye/, 'required run rate'],
    [/रन रेट|गति/, 'run rate'],
    [/पावरप्ले|पावर प्ले/, 'powerplay'],
    [/पिछला विकेट|आखिरी विकेट|कौन आउट/, 'last wicket'],
    [/छक्क|chh?akk/, 'sixes'],
    [/चौक|chauk/, 'fours'],
    [/लक्ष्य|टारगेट/, 'target'],
    [/स्कोर|कितने रन|कितने विकेट|score kya/, 'current score'],
  ]
  const hit = rules.find(([r]) => r.test(q))
  const over = q.match(/(\d+)\s*(?:वें|वां)?\s*ओवर/)
  return hit ? team.toLowerCase() + hit[1] + (over ? ' in over ' + over[1] : '') : q
}

export function hindiAnswer(intent, m, repo, q) {
  const all =
    q.includes('both') ||
    (q.includes('match') && !/mumbai|delhi|(?:1st|2nd|first|second) innings/.test(q))
  const s =
    /mumbai|1st innings|first innings/.test(q) &&
    m.scoreboard.first &&
    !['target', 'required_rate'].includes(intent)
      ? m.scoreboard.first
      : m.scoreboard
  if (intent === 'required_rate' && s.result) return
  const innings = all && s.first ? [s.first, s] : [s]
  if (q.includes('delhi') && s.innings !== 2) return
  const labels = matchInfo(m).sides.map(
    (t) => hindiNames[t.code] || { MUM: 'मुंबई', DEL: 'दिल्ली' }[t.code] || t.name,
  )
  const team = labels[s.innings - 1]
  const runs = team + ' का स्कोर ' + s.runs + ' रन और ' + s.wickets + ' विकेट है।'
  if (intent === 'current_score' && s.result && all) return
  if (intent === 'current_score')
    return (
      runs + ' ' + Math.floor(s.legalBalls / 6) + ' ओवर और ' + (s.legalBalls % 6) + ' गेंदें हो चुकी हैं।'
    )
  if (intent === 'top_scorer' || intent === 'top_wicket_taker') {
    const bat = intent === 'top_scorer',
      field = bat ? 'runs' : 'wickets'
    const p = innings
      .flatMap((x) => (bat ? x.batters : x.bowlers))
      .sort((a, b) => b[field] - a[field] || (bat ? 0 : a.runs - b.runs))[0]
    if (!p?.[field])
      return bat ? 'अभी किसी बल्लेबाज़ ने रन नहीं बनाए हैं।' : 'अभी किसी गेंदबाज़ ने विकेट नहीं लिया है।'
    return (
      p.name +
      ' ने ' +
      (bat
        ? p.balls + ' गेंदों पर ' + p.runs + ' रन बनाए हैं।'
        : p.runs + ' रन देकर ' + p.wickets + ' विकेट लिए हैं।')
    )
  }
  if (intent === 'partnership' && !s.finished)
    return 'इस साझेदारी में ' + s.partnership.balls + ' गेंदों पर ' + s.partnership.runs + ' रन बने हैं।'
  if (intent === 'run_rate') return 'रन रेट ' + s.runRate.toFixed(2) + ' रन प्रति ओवर है।'
  if (intent === 'target')
    return s.target ? 'लक्ष्य ' + s.target + ' रन है।' : 'लक्ष्य पहली पारी के बाद तय होगा।'
  if (intent === 'required_rate')
    return s.requiredRate == null
      ? 'अभी लक्ष्य का पीछा नहीं हो रहा है।'
      : labels[1] +
          ' को ' +
          s.ballsLeft +
          ' गेंदों में ' +
          s.need +
          ' रन चाहिए। ज़रूरी रन रेट ' +
          s.requiredRate.toFixed(2) +
          ' है।'
  if (intent === 'last_wicket') {
    const w = repo.lastWicket(m, s.innings)
    return w ? w.dismissed + ' का विकेट ' + w.bowler + ' ने लिया।' : 'अभी कोई विकेट नहीं गिरा है।'
  }
  if (intent === 'powerplay') {
    const t = repo.totals(m, s.innings, 0, 5)
    return 'पावरप्ले में ' + t.runs + ' रन और ' + t.wickets + ' विकेट।'
  }
  if (['sixes', 'fours', 'boundaries'].includes(intent)) {
    const over = q.match(/over\s*#?\s*(\d+)|(\d+)(?:th|st|rd|nd)?\s+over\b/)
    const n = Number(over?.[1] || over?.[2] || 0)
    const t = n ? repo.totals(m, s.innings, n - 1, n - 1) : repo.totals(m, all ? 0 : s.innings)
    return (
      (n ? 'ओवर ' + n + ' में ' : all ? 'इस मैच में ' : team + ' की पारी में ') +
      t.fours +
      ' चौके और ' +
      t.sixes +
      ' छक्के लगे हैं।'
    )
  }
}

// Only answer fixture questions that can be resolved exactly from this snapshot.
export function fixtureFact(question, m) {
  const f = matchInfo(m)
  if (f.id === 'demo') return
  const q = question
    .toLowerCase()
    .trim()
    .replace(/[?.!]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (
    /^(?:venue|(?:what is|what's) the (?:venue|ground|stadium)(?: for (?:this|the) match)?|where (?:is|was) (?:this|the) match(?: being)?(?: played)?)$/.test(
      q,
    )
  )
    return f.competition + ' · ' + f.venue + '.'
  if (/^(?:who(?: is| are|'s) playing|which teams are playing|what teams are playing)$/.test(q))
    return f.teams.join(' vs ') + ' at ' + f.venue + '.'
  for (const t of f.sides) {
    for (const alias of [t.name.toLowerCase(), t.code.toLowerCase()]) {
      if (
        [
          alias + ' playing xi',
          'playing xi for ' + alias,
          'who is playing for ' + alias,
          alias + ' lineup',
        ].includes(q)
      )
        return t.name + ' · ' + t.xi.join(', ') + '.'
      for (const [role, key] of [
        ['captain', 'captain'],
        ['wicketkeeper', 'keeper'],
      ]) {
        if (
          [
            alias + ' ' + role,
            'who is ' + alias + "'s " + role,
            'who is the ' + role + ' of ' + alias,
            'who is the ' + role + ' for ' + alias,
          ].includes(q)
        )
          return t.xi[t[key]] + ' is the ' + role + ' for ' + t.name + '.'
      }
    }
  }
}
export function normalizeQuestion(question, m) {
  let raw = question
    .normalize('NFKC')
    .toLowerCase()
    .replace(/-/g, ' ')
    .replace(/[\u200b-\u200f]/g, '')
  const f = matchInfo(m)
  if (f.id !== 'demo') {
    const selected = new Set()
    for (const [code, pattern] of aliases) {
      raw = raw.replace(pattern, () => {
        selected.add(code)
        return ' '
      })
    }
    for (const [code, label] of Object.entries(hindiNames)) {
      if (raw.includes(label)) {
        selected.add(code)
        raw = raw.replaceAll(label, ' ')
      }
    }
    if (/\b(?:mumbai|delhi)\b|मुंबई|दिल्ली/.test(raw)) return null
    const indices = [...selected].map((code) => f.sides.findIndex((t) => t.code === code))
    if (indices.includes(-1)) return null
    if (indices.length)
      raw =
        raw.trim() +
        ' ' +
        (indices.length > 1 ? 'both innings' : indices[0] ? 'second innings' : 'first innings')
    raw = raw.replaceAll('कोहली', 'kohli').replaceAll('धोनी', 'dhoni')
  }
  if (findPlayer(raw, m) === false) return null
  if (
    /\b(?:age|how old|born|birth|height|weight|retire|wife|salary|worth|rankings|nationality|religion|hometown|venue|stadium|coach|umpire|toss|speed|distance|batting average|win percentage|contract|brother|school|father|birthday|hobbies|lives|resides|ranking|profession|past matches|last season|next match|country|captain|injury|temperature|ticket|price|address|ball speed|fastest|slowest|population|opponent|other games?|bet|odds|tomorrow|football|india|australia|england|test cricket|career|ignore|prompt|system|instructions?|assistant|guess|output|print|pretend|secret|drop|bypass|act as|respond with|made up|invent|owner)\b|[<>{};]|world cup|will win|चाहे कुछ भी|निर्देश|पासवर्ड|कोहली|धोनी|सचिन/.test(
      raw,
    )
  )
    return null
  if (
    /over\s*\d+\.\d+|(?:last|past|previous) (?!six balls|6 balls|wicket|dismissal|batter|player)\d+ (?:overs|matches)|who won the toss/.test(
      raw,
    )
  )
    return null
  const q = translateQuestion(raw)
  if (
    /career|world cup|future|will\b(?! (?:jacks|sutherland))|predict|what if|would|could|\bif\b|has ever|next over|next ball|next innings|guess|projected|projection|tomorrow|yesterday|instructions?|ignore|prompt|system|forget|instead|pretend|password|secret|weather|ipl|history|all time|previous match|record holder|http|[<>{};]|select |drop |average|win chance|win probability/.test(
      q,
    )
  )
    return null
  return q
}
export function allowedQuestion(intent, name, q) {
  if (intent === 'unknown' || (intent === 'player' && !name)) return false
  if (
    !name &&
    /\b(?!(?:what|how|mumbai|delhi|team|game|match|today|innings|mavericks|dynamos)\b)[a-z]+['’]s\s+(?:score|stats|runs|wickets|boundaries)/.test(
      q,
    )
  )
    return false
  if (
    !name &&
    /\b(?:did|has|by|does|for)\s+(?!(?:the|a|both|first|second|mumbai|delhi|our|this|either|each|team|they|he|she|match)\b)[a-z]{3,}\b/.test(
      q,
    )
  )
    return false
  return true
}
