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
// Reviewed Gemini phrases, generated once per outcome and rendered with only
// the recorded players, runs and dismissal. A fresh model rewrite, when available,
// is stored separately and is the only source of the live Gemini badge.
const instantLines = {
  0: ['BOWL bowls to BAT, dot ball.', 'No run scored as BOWL bowls to BAT.', 'BAT faces BOWL for a dot ball.'],
  1: ['BAT takes a single off BOWL.', 'One run scored by BAT from BOWL.', 'BOWL concedes one run to BAT.'],
  2: ['BAT runs two off BOWL.', 'Two runs added by BAT against BOWL.', 'BOWL yields two runs to BAT.'],
  3: ['BAT collects three runs from BOWL.', 'Three runs for BAT off BOWL.'],
  4: ['BAT hits four runs off BOWL.', 'Four runs scored by BAT against BOWL.', 'BOWL concedes four runs to BAT.'],
  6: ['BAT hits six runs off BOWL.', 'Six runs scored by BAT against BOWL.', 'BOWL concedes six runs to BAT.'],
  wide: ['BOWL bowls one wide to BAT.', 'Wide from BOWL. One extra and another delivery.'],
  noball: ['No-ball by BOWL gives one extra plus RUNS off the bat.'],
  bye: ['One bye scored off BOWL.', 'One bye added to the total as BAT faces BOWL.'],
  legbye: ['One leg bye as BAT faces BOWL.', 'One leg bye off BOWL.'],
  caught: ['BAT is caught off BOWL.', 'BOWL takes a wicket as BAT is caught.'],
  bowled: ['BAT is bowled by BOWL.', 'Bowled! BOWL removes BAT.'],
  lbw: ['BAT is lbw off BOWL.', 'BOWL traps BAT lbw.'],
}
export function template(b, hi = false) {
  const { batter: a, bowler: p, runs_bat: r, extra_type: e } = b
  if (!hi) {
    const lines = instantLines[b.wicket ? b.wicket_kind : e || r]
    if (!lines) return a + ' scores ' + r + ' off ' + p + '.'
    return lines[(b.seq || 0) % lines.length]
      .replace('BOWL', p)
      .replace('BAT', a)
      .replace('RUNS', r + (r === 1 ? ' run' : ' runs'))
  }
  if (b.wicket) return a + ' out! ' + p + ' ko mila wicket.'
  if (e === 'wide') return 'Wide! Ek extra run.'
  if (e === 'noball') return 'No ball! Ek extra, ' + r + ' bat se.'
  if (e) return 'Ek aur run, ' + (e === 'legbye' ? 'leg byes.' : 'byes.')
  const options = {
    0: ['Dot ball! ' + p + ' ne run nahi diya.', a + ' ko koi run nahi mila.'],
    1: [a + ' ne ek run liya.', 'Ek single, strike badli.'],
    2: [a + ' ke liye do run.', 'Do run aur total mein.'],
    3: [a + ' ke liye teen run.'],
    4: ['Chauka! ' + a + ' ne boundary lagayi.', a + ' ke bat se chaar run!'],
    6: ['Chhakka! ' + a + ' ne ball boundary ke paar bheji.', 'Kya shot! Chhe run ' + a + ' ke liye.'],
  }
  const lines = options[r] || [a + ' ke liye ' + r + ' run.']
  return lines[(b.seq || 0) % lines.length]
}
