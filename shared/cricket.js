export const teams = ['Mumbai Mavericks', 'Delhi Dynamos']
export const squads = [
  [
    'Aarav Sharma',
    'Ishaan Patel',
    'Rohan Desai',
    'Vikram Joshi',
    'Neel Kulkarni',
    'Aditya Rao',
    'Harsh Jain',
    'Kabir Singh',
    'Nikhil Shah',
    'Sahil Khan',
    'Yash Dubey',
  ],
  [
    'Arjun Mehra',
    'Krish Gupta',
    'Aryan Kapoor',
    'Dhruv Verma',
    'Dev Malhotra',
    'Manav Sethi',
    'Ravi Yadav',
    'Vivek Bhat',
    'Karan Rana',
    'Aman Ali',
    'Varun Kumar',
  ],
]
export const buckets = ['0-5', '6-10', '11+']
export const overs = (n) => Math.floor(n / 6) + '.' + (n % 6)
export const bucket = (n) => buckets[n < 6 ? 0 : n <= 10 ? 1 : 2]
export const points = (guess, n) =>
  [10, 3, 0][Math.abs(buckets.indexOf(guess) - buckets.indexOf(bucket(n)))]
export const mark = (b) =>
  b.wicket
    ? 'W'
    : { wide: 'Wd', noball: 'Nb', legbye: 'Lb', bye: 'B' }[b.extra_type] || String(b.runs_bat)
export const overLabel = (b) => b.over + '.' + b.ball_in_over
export function nextOver(s) {
  if (s.finished) return s.innings === 1 ? { innings: 2, over: 0 } : null
  // Even an illegal opening ball closes this over for picks.
  const over = (s.currentOver.at(-1)?.over ?? -1) + 1
  return over < 20 ? { innings: s.innings, over } : s.innings === 1 ? { innings: 2, over: 0 } : null
}
export function template(b, hi = false) {
  const { batter: a, bowler: p, runs_bat: r, extra_type: e } = b
  if (b.wicket)
    return hi
      ? a + ' out! ' + p + ' ko mila wicket.'
      : a + ' is ' + b.wicket_kind + '! A breakthrough for ' + p + '.'
  if (e === 'wide')
    return hi ? 'Wide! Ek extra run.' : 'Wide from ' + p + '. An extra run and another delivery.'
  if (e === 'noball')
    return (
      (hi ? 'No ball! Ek extra, ' : 'No-ball! One extra, ') + r + (hi ? ' bat se.' : ' off the bat.')
    )
  if (e) return (hi ? 'Ek aur run, ' : 'One run in ') + (e === 'legbye' ? 'leg byes.' : 'byes.')
  const options = hi
    ? {
        0: ['Dot ball! ' + p + ' ne run nahi diya.', a + ' ko koi run nahi mila.'],
        1: [a + ' ne ek run liya.', 'Ek single, strike badli.'],
        2: [a + ' ke liye do run.', 'Do run aur total mein.'],
        4: ['Chauka! ' + a + ' ne boundary lagayi.', a + ' ke bat se chaar run!'],
        6: [
          'Chhakka! ' + a + ' ne ball boundary ke paar bheji.',
          'Kya shot! Chhe run ' + a + ' ke liye.',
        ],
      }
    : {
        0: [
          p + ' keeps ' + a + ' quiet. No run.',
          'A dot ball for ' + p + '.',
          a + ' gets nothing from this delivery.',
        ],
        1: [a + ' takes a single.', 'One more for ' + a + '.', a + ' adds a run to the total.'],
        2: ['Two runs for ' + a + '.', a + ' collects a couple.'],
        4: [
          'Four! ' + a + ' finds the boundary.',
          a + ' picks up four off ' + p + '.',
          'A boundary for ' + a + '! Four runs.',
        ],
        6: [
          'Six! ' + a + ' clears the ropes.',
          a + ' sends it over the boundary for six!',
          'Six runs off the bat of ' + a + '.',
        ],
      }
  const lines = options[r] || [a + ' adds ' + r + '.']
  return lines[b.seq % lines.length]
}
