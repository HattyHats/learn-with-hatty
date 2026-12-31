const filters = document.querySelector('.hatty-network-filter');
const cards = [...document.querySelectorAll('[data-hatty-category]')];
const count = document.getElementById('hatty-network-count');
const search = document.getElementById('hatty-tool-search');
if (filters && count && cards.length) {
  filters.hidden = false;
  let active='All';
  function update(){
    let visible=0;
    const query=search?.value.trim().toLowerCase()||'';
    for(const button of filters.querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.hattyFilter===active));
    for(const card of cards){
      card.hidden=(active!=='All'&&card.dataset.hattyCategory!==active)||(query&&!card.textContent.toLowerCase().includes(query));
      if(!card.hidden) visible++;
    }
    count.textContent=visible===0?'No matching tools. Try another search or choose All.':visible+' '+(visible===1?'tool':'tools')+' shown';
  }
  filters.addEventListener('click',event=>{const selected=event.target.closest('button[data-hatty-filter]');if(!selected)return;active=selected.dataset.hattyFilter;update();});
  search?.addEventListener('input',update);update();
}

// A single local index uses the existing article and guide markup, plus the
// shared project registry. No search terms or personal data leave the browser.
(() => {
  const finder=document.getElementById('network-finder');
  if(!finder) return;
  const input=document.getElementById('hub-finder-input');
  const form=document.getElementById('hub-finder-form');
  const panel=document.getElementById('hub-finder-results');
  const list=document.getElementById('hub-finder-list');
  const status=document.getElementById('hub-finder-count');
  const more=document.getElementById('hub-finder-more');
  const filterButtons=[...finder.querySelectorAll('[data-kind]')];
  const normalized=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const stop=new Set(['i','can','how','to','a','the','my','me','want','and','for','of','with','do','is','please','need','would','like']);
  const words=value=>normalized(value).split(/\s+/).filter(word=>word&&!stop.has(word));
  const aliases={
    'hattys news':'news headlines read daily brief listen audio world ai technology research',
    'token tokens':'crypto trade trading bitcoin chart indicators candles portfolio simulation practice',
    'hatty focus':'remove background picture photo image editor thumbnail crop resize filters cutout',
    'hattys gif maker':'animate images video clips gif converter motion captions emote',
    'quick pad':'notes notebook markdown private encrypted local sync drawing whiteboard',
    'local cast':'send receive transfer files devices room code share peer to peer',
    'hattys universe':'space explore galaxy planets game ship science',
    'hattys cyber threat':'track hacking hacks cyber threats cybersecurity breach ransomware globe reports investigate'
  };
  const fallbackTools=[...document.querySelectorAll('.app-card[data-hatty-category]')].map(card=>{
    const title=card.querySelector('h3').textContent;
    return {kind:'Tool',title,description:card.querySelector('p').textContent,href:card.querySelector('a').href,keywords:aliases[normalized(title)]||card.dataset.hattyCategory};
  });
  const lab={kind:'Tool',title:'Photo Privacy Lab',description:'Inspect and remove embedded JPEG metadata locally.',href:'./labs/photo-metadata.html',keywords:'exif gps metadata remove location privacy jpeg photograph image'};
  const articles=[...document.querySelectorAll('.article-card')].map(card=>({kind:'Article',title:card.querySelector('h3')?.textContent,description:card.querySelector('p')?.textContent,href:card.querySelector('.btn-primary')?.href,keywords:card.dataset.category})).filter(r=>r.title&&r.href);
  const paths=[...document.querySelectorAll('.hub-path')].map(path=>({kind:'Learning path',title:path.querySelector('summary strong').textContent,description:path.querySelector('summary small').textContent,href:'#'+path.id,keywords:path.textContent}));
  const workflows=[...document.querySelectorAll('.hatty-workflow')].map(w=>({kind:'Workflow',title:w.querySelector('h3').textContent,description:w.querySelector('li').textContent.trim(),href:'#'+w.id,keywords:[w.dataset.keywords,w.textContent].join(' ')}));
  let tools=[...fallbackTools,lab],kind='All',limit=6;
  const matches=(entry,query)=>{
    const tokens=words(query);
    if(!tokens.length)return 0;
    const title=normalized(entry.title),keys=normalized(entry.keywords),desc=normalized(entry.description);
    const hay=title+' '+keys+' '+desc;
    if(!tokens.every(t=>hay.includes(t)))return 0;
    let score=tokens.reduce((n,t)=>n+(title.includes(t)?12:0)+(keys.includes(t)?6:0)+(desc.includes(t)?2:0),0);
    const phrase=tokens.join(' ');
    if(title.includes(phrase))score+=20;
    else if(keys.includes(phrase))score+=14;
    if(entry.kind==='Tool')score+=3;
    return score;
  };
  function render(){
    const q=input.value.trim();
    panel.hidden=!q;
    list.replaceChildren();
    if(!q){status.textContent='';more.hidden=true;return;}
    const all=[...tools,...articles,...paths,...workflows].map(entry=>({entry,score:matches(entry,q)})).filter(x=>x.score>0&&(kind==='All'||x.entry.kind===kind)).sort((a,b)=>b.score-a.score);
    status.textContent=all.length?('Showing '+Math.min(limit,all.length)+' of '+all.length+' matches'):'No matches. Try a shorter phrase or choose All.';
    for(const {entry} of all.slice(0,limit)){
      const li=document.createElement('li'),a=document.createElement('a');
      a.href=entry.href;
      if(entry.kind==='Article'){a.target='_blank';a.rel='noopener';}
      if(entry.kind==='Learning path'){
        a.addEventListener('click',()=>{const path=document.getElementById(entry.href.slice(1));if(path)path.open=true;});
      }
      for(const [className,value] of [['hub-result-kind',entry.kind],['hub-result-title',entry.title],['hub-result-desc',entry.description]]){
        const span=document.createElement('span');span.className=className;span.textContent=value;a.append(span);
      }
      li.append(a);list.append(li);
    }
    more.hidden=all.length<=limit;
  }
  function reset(){limit=6;render();}
  function select(type){kind=type;filterButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===kind)));reset();}
  form.addEventListener('submit',event=>{event.preventDefault();reset();});
  input.addEventListener('input',reset);
  filterButtons.forEach(b=>b.addEventListener('click',()=>select(b.dataset.kind)));
  finder.querySelectorAll('[data-query]').forEach(b=>b.addEventListener('click',()=>{input.value=b.dataset.query;select('All');input.focus();}));
  more.addEventListener('click',()=>{limit+=6;render();});
  finder.hidden=false;

  // Published release facts live in hatty-sites.json. Static markup remains
  // available if JavaScript or the local registry is temporarily unavailable.
  const safeRelease=(item)=>{
    if(!item||typeof item!=='object'||typeof item.id!=='string'||typeof item.name!=='string'||typeof item.keywords!=='string'||typeof item.description!=='string'||!item.release)return false;
    const r=item.release;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||typeof r.version!=='string'||typeof r.summary!=='string')return false;
    try{
      const u=new URL(item.url);
      if(u.protocol!=='https:'||u.username||u.password)return false;
      return item.id==='hub'?u.href==='https://earnwithhatty.com/':fallbackTools.some(t=>t.href===u.href);
    }catch(_){return false;}
  };
  fetch('./hatty-sites.json?v=10',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error('Registry unavailable');return r.json();}).then(data=>{
    if(!Array.isArray(data)||data.length!==9||!data.every(safeRelease)||new Set(data.map(d=>d.id)).size!==9||new Set(data.map(d=>d.url)).size!==9)return;
    tools=[...data.filter(d=>d.id!=='hub').map(d=>({kind:'Tool',title:d.name,description:d.description,href:d.url,keywords:d.keywords+' '+d.category})),lab];
    const targetLatest=document.getElementById('hub-release-latest'),targetRest=document.getElementById('hub-release-rest');
    if(targetLatest&&targetRest){
      const sorted=[...data].sort((a,b)=>b.release.date.localeCompare(a.release.date)||(a.id==='cyber'?-1:b.id==='cyber'?1:0));
      const rows=sorted.map(item=>{
        const li=document.createElement('li'),time=document.createElement('time'),a=document.createElement('a'),p=document.createElement('p');
        li.dataset.releaseId=item.id;time.dateTime=item.release.date;time.textContent=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(item.release.date+'T00:00:00Z'));
        a.href=item.url;a.textContent=item.name+' · '+item.release.version+' →';p.textContent=item.release.summary;
        li.append(time,a,p);return li;
      });
      targetLatest.replaceChildren(...rows.slice(0,4));targetRest.replaceChildren(...rows.slice(4));
    }
    render();
  }).catch(()=>{/* Keep the static registry fallback; search still works. */});
})();
