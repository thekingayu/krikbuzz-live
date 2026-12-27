import { teams, squads } from './cricket.js'

// Historical squad pools, representative XIs. See docs/squads.md for sources.
// Each row is in batting order with five bowling options in the final five slots.
const clubs = {}
function side(code, name, color, ground, names, captain, keeper) {
  const xi = Array.isArray(names) ? names : names.split('|')
  clubs[code] = { code, name, color, ground, xi, captain, keeper }
}
side('MUM', teams[0], '#1679d9', 'Wankhede Stadium, Mumbai', squads[0], 0, 3)
side('DEL', teams[1], '#de611a', 'Arun Jaitley Stadium, Delhi', squads[1], 0, 3)

side(
  'IND',
  'India',
  '#0868cc',
  'Wankhede Stadium, Mumbai',
  'Rohit Sharma|Virat Kohli|Rishabh Pant|Suryakumar Yadav|Shivam Dube|Hardik Pandya|Ravindra Jadeja|Axar Patel|Kuldeep Yadav|Arshdeep Singh|Jasprit Bumrah',
  0,
  2,
)
side(
  'AUS',
  'Australia',
  '#edb404',
  'Melbourne Cricket Ground, Melbourne',
  'David Warner|Travis Head|Mitchell Marsh|Glenn Maxwell|Marcus Stoinis|Matthew Wade|Ashton Agar|Pat Cummins|Adam Zampa|Mitchell Starc|Josh Hazlewood',
  2,
  5,
)
side(
  'PAK',
  'Pakistan',
  '#007750',
  'Gaddafi Stadium, Lahore',
  'Mohammad Rizwan|Babar Azam|Usman Khan|Fakhar Zaman|Iftikhar Ahmed|Shadab Khan|Imad Wasim|Shaheen Shah Afridi|Naseem Shah|Haris Rauf|Mohammad Amir',
  1,
  0,
)
side(
  'ENG',
  'England',
  '#bb1741',
  "Lord's, London",
  'Phil Salt|Jos Buttler|Will Jacks|Jonny Bairstow|Harry Brook|Liam Livingstone|Moeen Ali|Sam Curran|Adil Rashid|Mark Wood|Jofra Archer',
  1,
  1,
)
side(
  'NZ',
  'New Zealand',
  '#394757',
  'Eden Park, Auckland',
  'Finn Allen|Devon Conway|Kane Williamson|Daryl Mitchell|Glenn Phillips|Mark Chapman|James Neesham|Mitchell Santner|Ish Sodhi|Lockie Ferguson|Trent Boult',
  2,
  1,
)
side(
  'SA',
  'South Africa',
  '#006c58',
  'Newlands, Cape Town',
  'Quinton de Kock|Reeza Hendricks|Aiden Markram|Tristan Stubbs|Heinrich Klaasen|David Miller|Marco Jansen|Keshav Maharaj|Tabraiz Shamsi|Kagiso Rabada|Anrich Nortje',
  2,
  0,
)
side(
  'SL',
  'Sri Lanka',
  '#1845a7',
  'R. Premadasa Stadium, Colombo',
  'Pathum Nissanka|Kusal Mendis|Kamindu Mendis|Sadeera Samarawickrama|Charith Asalanka|Angelo Mathews|Wanindu Hasaranga|Maheesh Theekshana|Matheesha Pathirana|Nuwan Thushara|Dilshan Madushanka',
  6,
  1,
)
side(
  'BAN',
  'Bangladesh',
  '#067955',
  'Sher-e-Bangla Stadium, Dhaka',
  'Tanzid Hasan|Litton Das|Najmul Hossain Shanto|Towhid Hridoy|Shakib Al Hasan|Mahmudullah|Mahedi Hasan|Rishad Hossain|Taskin Ahmed|Tanzim Hasan Sakib|Mustafizur Rahman',
  2,
  1,
)
side(
  'AFG',
  'Afghanistan',
  '#1558ae',
  'Sharjah Cricket Stadium, Sharjah',
  'Rahmanullah Gurbaz|Ibrahim Zadran|Gulbadin Naib|Azmatullah Omarzai|Najibullah Zadran|Mohammad Nabi|Karim Janat|Rashid Khan|Noor Ahmad|Naveen-ul-Haq|Fazalhaq Farooqi',
  7,
  0,
)
side(
  'WI',
  'West Indies',
  '#831e41',
  'Kensington Oval, Bridgetown',
  'Brandon King|Johnson Charles|Nicholas Pooran|Roston Chase|Rovman Powell|Sherfane Rutherford|Andre Russell|Romario Shepherd|Akeal Hosein|Gudakesh Motie|Alzarri Joseph',
  4,
  2,
)

side(
  'CSK',
  'Chennai Super Kings',
  '#daa300',
  'MA Chidambaram Stadium, Chennai',
  'Ruturaj Gaikwad|Rachin Ravindra|Ajinkya Rahane|Daryl Mitchell|Shivam Dube|MS Dhoni|Ravindra Jadeja|Shardul Thakur|Deepak Chahar|Tushar Deshpande|Matheesha Pathirana',
  0,
  5,
)
side(
  'MI',
  'Mumbai Indians',
  '#115dbe',
  'Wankhede Stadium, Mumbai',
  'Rohit Sharma|Ishan Kishan|Suryakumar Yadav|Tilak Varma|Hardik Pandya|Tim David|Mohammad Nabi|Piyush Chawla|Gerald Coetzee|Akash Madhwal|Jasprit Bumrah',
  4,
  1,
)
side(
  'RCB',
  'Royal Challengers Bengaluru',
  '#be2138',
  'M. Chinnaswamy Stadium, Bengaluru',
  'Virat Kohli|Faf du Plessis|Rajat Patidar|Glenn Maxwell|Cameron Green|Dinesh Karthik|Karn Sharma|Swapnil Singh|Yash Dayal|Lockie Ferguson|Mohammed Siraj',
  1,
  5,
)
side(
  'KKR',
  'Kolkata Knight Riders',
  '#6439a8',
  'Eden Gardens, Kolkata',
  'Rahmanullah Gurbaz|Sunil Narine|Venkatesh Iyer|Shreyas Iyer|Rinku Singh|Ramandeep Singh|Andre Russell|Mitchell Starc|Harshit Rana|Vaibhav Arora|Varun Chakaravarthy',
  3,
  0,
)
side(
  'GT',
  'Gujarat Titans',
  '#17607a',
  'Narendra Modi Stadium, Ahmedabad',
  'Wriddhiman Saha|Shubman Gill|Sai Sudharsan|Vijay Shankar|David Miller|Shahrukh Khan|Rahul Tewatia|Rashid Khan|Noor Ahmad|Umesh Yadav|Mohit Sharma',
  1,
  0,
)
side(
  'DC',
  'Delhi Capitals',
  '#1958ba',
  'Arun Jaitley Stadium, Delhi',
  'Prithvi Shaw|David Warner|Mitchell Marsh|Rishabh Pant|Tristan Stubbs|Abishek Porel|Axar Patel|Kuldeep Yadav|Anrich Nortje|Khaleel Ahmed|Mukesh Kumar',
  3,
  3,
)
side(
  'LSG',
  'Lucknow Super Giants',
  '#167ab5',
  'Ekana Cricket Stadium, Lucknow',
  'KL Rahul|Quinton de Kock|Devdutt Padikkal|Marcus Stoinis|Nicholas Pooran|Ayush Badoni|Krunal Pandya|Ravi Bishnoi|Yash Thakur|Mohsin Khan|Mayank Yadav',
  0,
  0,
)
side(
  'PBKS',
  'Punjab Kings',
  '#ce2539',
  'Maharaja Yadavindra Singh Stadium, Mullanpur',
  'Shikhar Dhawan|Prabhsimran Singh|Liam Livingstone|Shashank Singh|Jitesh Sharma|Ashutosh Sharma|Sam Curran|Harpreet Brar|Harshal Patel|Kagiso Rabada|Arshdeep Singh',
  0,
  4,
)
side(
  'RR',
  'Rajasthan Royals',
  '#c22880',
  'Sawai Mansingh Stadium, Jaipur',
  'Yashasvi Jaiswal|Jos Buttler|Sanju Samson|Riyan Parag|Dhruv Jurel|Shimron Hetmyer|Ravichandran Ashwin|Trent Boult|Yuzvendra Chahal|Sandeep Sharma|Avesh Khan',
  2,
  2,
)
side(
  'SRH',
  'Sunrisers Hyderabad',
  '#d35418',
  'Rajiv Gandhi International Stadium, Hyderabad',
  'Travis Head|Abhishek Sharma|Rahul Tripathi|Heinrich Klaasen|Nitish Kumar Reddy|Abdul Samad|Shahbaz Ahmed|Pat Cummins|Bhuvneshwar Kumar|Mayank Markande|T Natarajan',
  7,
  3,
)

side(
  'SIX',
  'Sydney Sixers',
  '#cd1f87',
  'Sydney Cricket Ground, Sydney',
  'Josh Philippe|James Vince|Steve Smith|Moises Henriques|Jordan Silk|Jack Edwards|Hayden Kerr|Sean Abbott|Ben Dwarshuis|Todd Murphy|Jackson Bird',
  3,
  0,
)
side(
  'THU',
  'Sydney Thunder',
  '#579315',
  'Sydney Showground Stadium, Sydney',
  'David Warner|Cameron Bancroft|Sam Konstas|Ollie Davies|Sam Billings|Sherfane Rutherford|Daniel Sams|Chris Green|Nathan McAndrew|Tanveer Sangha|Lockie Ferguson',
  0,
  4,
)
side(
  'STA',
  'Melbourne Stars',
  '#008658',
  'Melbourne Cricket Ground, Melbourne',
  'Ben Duckett|Sam Harper|Marcus Stoinis|Glenn Maxwell|Hilton Cartwright|Beau Webster|Tom Curran|Usama Mir|Joel Paris|Peter Siddle|Mark Steketee',
  2,
  1,
)
side(
  'REN',
  'Melbourne Renegades',
  '#c62833',
  'Marvel Stadium, Melbourne',
  "Josh Brown|Jake Fraser-McGurk|Tim Seifert|Jacob Bethell|Laurie Evans|Mackenzie Harvey|Will Sutherland|Tom Rogers|Adam Zampa|Fergus O'Neill|Kane Richardson",
  6,
  2,
)
side(
  'HEA',
  'Brisbane Heat',
  '#00899e',
  'The Gabba, Brisbane',
  'Usman Khawaja|Colin Munro|Nathan McSweeney|Marnus Labuschagne|Max Bryant|Jimmy Peirson|Michael Neser|Xavier Bartlett|Matthew Kuhnemann|Mitchell Swepson|Spencer Johnson',
  0,
  5,
)
side(
  'HUR',
  'Hobart Hurricanes',
  '#7841a9',
  'Bellerive Oval, Hobart',
  'Mitchell Owen|Caleb Jewell|Shai Hope|Ben McDermott|Matthew Wade|Tim David|Nikhil Chaudhary|Chris Jordan|Nathan Ellis|Riley Meredith|Billy Stanlake',
  8,
  4,
)
side(
  'STR',
  'Adelaide Strikers',
  '#127ab8',
  'Adelaide Oval, Adelaide',
  "Matthew Short|Chris Lynn|Travis Head|D'Arcy Short|Alex Carey|Alex Ross|Jamie Overton|Cameron Boyce|Lloyd Pope|Henry Thornton|Brendan Doggett",
  0,
  4,
)
side(
  'SCO',
  'Perth Scorchers',
  '#d35516',
  'Perth Stadium, Perth',
  'Finn Allen|Aaron Hardie|Josh Inglis|Mitchell Marsh|Ashton Turner|Nick Hobson|Cooper Connolly|Ashton Agar|Jhye Richardson|Andrew Tye|Jason Behrendorff',
  4,
  2,
)

export const competitions = {
  demo: { label: 'Classic', title: 'Krikbuzz Classic', codes: ['MUM', 'DEL'] },
  'world-cup': {
    label: 'World Cup',
    title: 'T20 World Cup',
    codes: ['IND', 'AUS', 'ENG', 'SA', 'SL', 'BAN', 'WI', 'NZ', 'AFG', 'PAK'],
    grounds: [
      'Kensington Oval, Bridgetown',
      'Daren Sammy Stadium, Gros Islet',
      'Brian Lara Stadium, Tarouba',
      'Grand Prairie Stadium, Dallas',
      'Providence Stadium, Guyana',
      'Sir Vivian Richards Stadium, North Sound',
    ],
  },
  ipl: {
    label: 'IPL',
    title: 'Indian Premier League',
    codes: ['CSK', 'MI', 'RCB', 'KKR', 'GT', 'DC', 'LSG', 'PBKS', 'RR', 'SRH'],
  },
  bbl: {
    label: 'BBL',
    title: 'Big Bash League',
    codes: ['SIX', 'THU', 'STA', 'REN', 'HEA', 'HUR', 'STR', 'SCO'],
  },
  t20i: {
    label: 'T20I',
    title: 'International T20s',
    codes: ['ENG', 'IND', 'NZ', 'AUS', 'SA', 'WI', 'PAK', 'SL', 'BAN', 'AFG'],
  },
  'asia-cup': {
    label: 'Asia Cup',
    title: 'Asia Cup',
    codes: ['IND', 'PAK', 'SL', 'BAN', 'AFG'],
    grounds: [
      'Dubai International Stadium, Dubai',
      'Sharjah Cricket Stadium, Sharjah',
      'Sheikh Zayed Stadium, Abu Dhabi',
      'R. Premadasa Stadium, Colombo',
      'Sher-e-Bangla Stadium, Dhaka',
    ],
  },
}
export const channels = Object.keys(competitions)
export const featured = 'world-cup'
export const playerNames = [...new Set(Object.values(clubs).flatMap((s) => s.xi))]
export const knownTeams = Object.values(clubs)
export const club = (code) => clubs[code]

// Rotate the pairings for a single round robin. Reverse once per season so
// that each ground hosts the return fixture. Odd-sized pools get a bye.
function draw(codes) {
  const wheel = codes.filter((_, i) => i % 2 === 0).concat(codes.filter((_, i) => i % 2).reverse())
  if (wheel.length % 2) wheel.splice(Math.floor(wheel.length / 2), 0, null)
  const games = []
  for (let round = 1; round < wheel.length; round++) {
    for (let i = 0; i < wheel.length / 2; i++) {
      const x = wheel[i],
        y = wheel[wheel.length - 1 - i]
      if (x && y) games.push({ pair: round % 2 === 0 ? [y, x] : [x, y], round })
    }
    wheel.splice(1, 0, wheel.pop())
  }
  return games
}
const draws = Object.fromEntries(channels.map((id) => [id, draw(competitions[id].codes)]))
export const seasonLength = (id) => draws[id].length
export function fixtureFor(id = 'demo', game = 1) {
  const league = competitions[id],
    draw = draws[id]
  const season = Math.floor((game - 1) / draw.length) + 1
  const { pair, round } = draw[(game - 1) % draw.length]
  const codes = id !== 'demo' && season % 2 === 0 ? [...pair].reverse() : pair
  const sides = codes.map(club)
  const venue = league.grounds?.[(game - 1) % league.grounds.length] || sides[0].ground
  return {
    id,
    game,
    season,
    round,
    venue,
    sides,
    competition: league.title,
    teams: sides.map((t) => t.name),
  }
}
export const matchInfo = (m) =>
  m?.fixture || fixtureFor(m?.id || m?.match_id || 'demo', m?.game || 1)
export const matchUrl = (route, id, game) =>
  '/' + route + '?match=' + id + (game ? '&game=' + game : '')
