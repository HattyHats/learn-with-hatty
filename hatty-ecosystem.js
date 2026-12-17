const filters = document.querySelector('.hatty-network-filter');
const cards = [...document.querySelectorAll('[data-hatty-category]')];
const count = document.getElementById('hatty-network-count');
if (filters && count && cards.length) {
  filters.hidden = false;
  filters.addEventListener('click', event => {
    const selected = event.target.closest('button[data-hatty-filter]');
    if (!selected) return;
    const tag = selected.dataset.hattyFilter;
    let visible = 0;
    for (const button of filters.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button === selected));
    for (const card of cards) {
      card.hidden = tag !== 'All' && card.dataset.hattyCategory !== tag;
      if (!card.hidden) visible++;
    }
    count.textContent = `${visible} ${visible === 1 ? 'tool' : 'tools'} shown`;
  });
}
