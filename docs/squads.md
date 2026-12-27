# Competitions and squads

[Browse the fixtures](https://krikbuzz-live-delta.vercel.app/matches) · [Results and standings](https://krikbuzz-live-delta.vercel.app/history) · [Squads and draw](../shared/fixtures.js)

Krikbuzz runs T20 simulations. Player names and team memberships follow historical squad lists. The simulator selects representative XIs, batting order, bowling options, captains, keepers, matchups and grounds. It generates all deliveries and results. A player may represent both a national side and a club. A season number refers to one round robin in the simulator.

| Stream | Teams | Games per season | First pairing | Ground |
| --- | ---: | ---: | --- | --- |
| [World Cup](https://krikbuzz-live-delta.vercel.app/live?match=world-cup) | 10 | 45 | India v Australia | Kensington Oval, Bridgetown |
| [IPL](https://krikbuzz-live-delta.vercel.app/live?match=ipl) | 10 | 45 | Chennai Super Kings v Mumbai Indians | MA Chidambaram Stadium, Chennai |
| [BBL](https://krikbuzz-live-delta.vercel.app/live?match=bbl) | 8 | 28 | Sydney Sixers v Sydney Thunder | Sydney Cricket Ground, Sydney |
| [International T20](https://krikbuzz-live-delta.vercel.app/live?match=t20i) | 10 | 45 | England v India | Lord’s, London |
| [Asia Cup](https://krikbuzz-live-delta.vercel.app/live?match=asia-cup) | 5 | 10 | India v Pakistan | Dubai International Stadium, Dubai |
| [Classic](https://krikbuzz-live-delta.vercel.app/live?match=demo) | 2 | 1 | Mumbai Mavericks v Delhi Dynamos | Wankhede Stadium, Mumbai |

## Roster references

- The [ICC’s 2024 T20 World Cup squads](https://www.icc-cricket.com/tournaments/t20cricketworldcup/news/all-squads-named-so-far-icc-men-s-t20-world-cup-2024?appview=true) supply the international player pool. The World Cup and bilateral stream use India, Australia, England, South Africa, Sri Lanka, Bangladesh, West Indies, New Zealand, Afghanistan and Pakistan. The Asia Cup simulation uses India, Pakistan, Sri Lanka, Bangladesh and Afghanistan.
- All ten clubs use representative players from the [2024 IPL squad list published by The Indian Express](https://indianexpress.com/article/sports/cricket/ipl-2024-full-schedule-timing-venues-squads-fixtures-9157162/).
- All eight BBL teams use players from [Cricket Australia’s 2024–25 squad lists](https://www.cricket.com.au/news/3999654/every-squad-updated-lists-big-bash-2024-25-bbl14-ins-and-outs-strikers-heat-hurricanes-renegades-stars-scorchers-sixers-thunder).
- Classic retains the original fictional players and the stable `demo` API. Team shields and initials are generated locally.

These are curated historical selections. Official schedules, eligibility on a particular date, injuries, player availability, transfers, standings and live match results are outside the simulation.

## How to follow a competition

Choose **All matches** to compare current and upcoming pairings. Open **Playing XIs** to see the batting order and roles. Switch competitions using the strip above the live score. Each league advances independently. The next game follows the current one, so the schedule shows its position in the draw without promising a wall-clock start.

After the next fixture begins, **History** lists the previous game under its local finish date. Select a competition to see its standings or filter results by season. Wins earn two points, ties one and losses zero. Stopped matches are retained and excluded from points. Equal point totals are ordered by wins, then team name. The default standings panel shows the current season even when the results below span all seasons.

Select **Analytics**, **Players** or **Ask** on a result to open the saved game. For the first World Cup fixture, try “Who is the captain of India?”, “Where is this match being played?” or “How many runs did Kohli score?” Once the draw moves on, ask from that game’s archive card.

[Automated coverage](../test/fixtures.test.js) checks all 173 new pairings, unique XIs, both innings, reverse fixtures, cross-room isolation, a complete match, replay, ties, archive filters and historical questions.
