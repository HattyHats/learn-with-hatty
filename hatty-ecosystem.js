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
