import {squads} from '../shared/cricket.js'

// Keep quantities in order. Merely matching a set would permit swapping wickets and runs.
const tokens=s=>s.toLowerCase().match(/-?\d+(?:\.\d+)?|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|million|billion|half|twice|triple)\b/g)||[]
const numbers=s=>tokens(s).join('|')
export function safeFact(line,fact){
 if(typeof line!=='string'||!line.trim()||line.length>240||/[\r\n<>]|https?:/i.test(line))return false
 if(numbers(line)!==numbers(fact))return false
 if(/%|[^\x00-\x7f\u2010-\u201f]/u.test(line)&&!fact.includes(line))return false
 const order=s=>squads.flat().filter(n=>s.includes(n)).sort((a,b)=>s.indexOf(a)-s.indexOf(b)).join('|')
 if(order(line)!==order(fact))return false
 // Reject invented clubs, names, measurements and unrecorded match details.
 const permitted=new Set('a an as after at against and are added all before chase Delhi Mumbai for from in into innings leading leads latest live match more need needs no of on off over overs partnership rate required run runs score scored scores scoring so taken team the their this to top total with wicket wickets win won'.toLowerCase().split(' '))
 const original=fact.toLowerCase().split(/\W+/)
 return (line.match(/[A-Z][a-z]+/g)||[]).every(w=>permitted.has(w.toLowerCase())||original.includes(w.toLowerCase())) &&
 ['mumbai','delhi'].every(t=>!line.toLowerCase().includes(t)||original.includes(t))
}

export function commentaryInput({batter,bowler,runs_bat,extras,extra_type,wicket,wicket_kind,dismissed}){
 return {batter,bowler,runs_bat,extras,extra_type,wicket:!!wicket,wicket_kind,dismissed}
}
export function safeCommentary(line,b){
 if(!line||typeof line!=='string'||line.length>175||line.trim().split(/\s+/).length>20||/[\r\n<>]|https?:|[^\x20-\x7e\u2010-\u201f]/i.test(line))return false
 if(!line.includes(b.batter)&&!line.includes(b.bowler))return false
 if(squads.flat().some(n=>n!==b.batter&&n!==b.bowler&&line.includes(n)))return false
 const text=line.replaceAll(b.batter,'').replaceAll(b.bowler,'').toLowerCase()
 if(/(?:mph|km|metres?|records?|century|half.century|milestone|stadium|crowd|previous|last over|third man|cover drive|long on|midwicket|yorker|bouncer|hat.trick|fastest|slowest|first ever|percent|%)/.test(text))return false
 const words={zero:0,one:1,two:2,three:3,four:4,five:5,six:6}
 const values=tokens(text).map(v=>words[v]??Number(v))
 if(values.some(v=>![b.runs_bat,b.extras,b.runs_bat+b.extras].includes(v)))return false
 const wicket=/\b(out|wicket|dismissed|bowled|caught|lbw|strikes|breakthrough)\b/.test(text)
 if(wicket!==!!b.wicket)return false
 if(b.wicket)return !values.length&&['caught','bowled','lbw'].every(k=>!text.includes(k)||b.wicket_kind===k)
 if(b.extra_type){
  const marker={wide:/\bwide\b/,noball:/no[ -]?ball/,bye:/\bbyes?\b/,legbye:/leg[ -]?byes?/}[b.extra_type]
  return marker.test(text)
 }
 if(/\b(wide|byes?|extras?|free.hit|no.ball)\b/.test(text))return false
 const n=b.runs_bat
 const dot=/\bdot\b|no run|nothing|scoreless/.test(text)
 if(dot!==(n===0))return false
 if(n!==1&&/\bsingle\b/.test(text)||n!==2&&/\bcouple\b/.test(text)||n<4&&/boundary|rope/.test(text))return false
 return n===0||values.includes(n)||n===1&&text.includes('single')||n===2&&text.includes('couple')
}

// Deterministic equivalents for common Hindi and Hinglish voice requests.
export function translateQuestion(q){
 if(/करियर|इतिहास|वर्ल्ड कप|विश्व कप|कल |कौन जीतेगा|भविष्य|पिछल[ाे] मैच/.test(q))return 'career'
 const team=q.includes('मुंबई')?'Mumbai ':q.includes('दिल्ली')?'Delhi ':''
 const rules=[
 [/सबसे (?:ज़?्?यादा|अधिक).*विकेट|सबसे ज्यादा विकेट|sabse (?:zyada|jyada) wicket/,'top wicket taker'],
 [/सबसे.*रन|टॉप स्कोर|sabse (?:zyada|jyada) run/,'top scorer'],
 [/साझेदारी|पार्टनरशिप|saajhedari/,'partnership'],
 [/जरूरी रन|ज़रूरी रन|चाहिए|रिक्वायर्ड|kitne run chahiye/,'required run rate'],
 [/रन रेट|गति/,'run rate'],[/पावरप्ले|पावर प्ले/,'powerplay'],
 [/पिछला विकेट|आखिरी विकेट|कौन आउट/,'last wicket'],
 [/छक्क|chh?akk/,'sixes'],[/चौक|chauk/,'fours'],
 [/लक्ष्य|टारगेट/,'target'],[/स्कोर|कितने रन|कितने विकेट|score kya/,'current score']
 ]
 const hit=rules.find(([r])=>r.test(q))
 const over=q.match(/(\d+)\s*(?:वें|वां)?\s*ओवर/)
 return hit?team.toLowerCase()+hit[1]+(over?' in over '+over[1]:''):q
}

export function hindiAnswer(intent,m,repo,q){
 const s=q.includes('mumbai')&&m.scoreboard.first?m.scoreboard.first:m.scoreboard
 if(q.includes('delhi')&&s.innings!==2)return
 const team=s.innings===1?'मुंबई':'दिल्ली'
 const runs=team+' का स्कोर '+s.runs+' रन और '+s.wickets+' विकेट है।'
 if(intent==='current_score')return runs+' '+Math.floor(s.legalBalls/6)+' ओवर और '+(s.legalBalls%6)+' गेंदें हो चुकी हैं।'
 if(intent==='top_scorer'||intent==='top_wicket_taker'){
  const bat=intent==='top_scorer',field=bat?'runs':'wickets'
  const p=[...(bat?s.batters:s.bowlers)].sort((a,b)=>b[field]-a[field])[0]
  if(!p?.[field])return bat?'अभी किसी बल्लेबाज़ ने रन नहीं बनाए हैं।':'अभी किसी गेंदबाज़ ने विकेट नहीं लिया है।'
  return p.name+' ने '+(bat?p.balls+' गेंदों पर '+p.runs+' रन बनाए हैं।':p.runs+' रन देकर '+p.wickets+' विकेट लिए हैं।')
 }
 if(intent==='partnership'&&!s.finished)return 'इस साझेदारी में '+s.partnership.balls+' गेंदों पर '+s.partnership.runs+' रन बने हैं।'
 if(intent==='run_rate')return 'रन रेट '+s.runRate.toFixed(2)+' रन प्रति ओवर है।'
 if(intent==='target')return s.target?'लक्ष्य '+s.target+' रन है।':'लक्ष्य पहली पारी के बाद तय होगा।'
 if(intent==='required_rate')return s.requiredRate==null?'अभी लक्ष्य का पीछा नहीं हो रहा है।':'दिल्ली को '+s.ballsLeft+' गेंदों में '+s.need+' रन चाहिए। ज़रूरी रन रेट '+s.requiredRate.toFixed(2)+' है।'
 if(intent==='last_wicket'){
  const w=repo.lastWicket(m,s.innings)
  return w?w.dismissed+' का विकेट '+w.bowler+' ने लिया।':'अभी कोई विकेट नहीं गिरा है।'
 }
 if(intent==='powerplay'){
   const t=repo.totals(m,s.innings,0,5)
   return 'पावरप्ले में '+t.runs+' रन और '+t.wickets+' विकेट।'
 }
 if(['sixes','fours','boundaries'].includes(intent)){
  const n=Number(q.match(/over (\d+)/)?.[1]||0)
  const t=n?repo.totals(m,s.innings,n-1,n-1):repo.totals(m,s.innings)
  return (n?'ओवर '+n+' में ':team+' की पारी में ')+t.fours+' चौके और '+t.sixes+' छक्के लगे हैं।'
 }
}
