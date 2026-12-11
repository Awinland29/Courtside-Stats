// Presentation controls only. Recording, synchronization and totals stay in the tracker.
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const icons = {
    live: '<circle cx="12" cy="12" r="2.3" fill="currentColor"/><path d="M7.6 7.6a6.2 6.2 0 0 0 0 8.8m8.8 0a6.2 6.2 0 0 0 0-8.8M4.8 4.8a10.2 10.2 0 0 0 0 14.4m14.4 0a10.2 10.2 0 0 0 0-14.4"/>',
    box: '<path d="M3 3v18h18M8 16V9m5 7V4m5 12v-5"/>',
    playlog: '<path d="M9 6h12M9 12h12M9 18h12M3 6h1m-1 6h1m-1 6h1"/>',
    coach: '<path d="M8 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 11h6m-6 5h4"/><rect x="8" y="2" width="8" height="5" rx="1.5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h1m3 0h1m3 0h1M7 17h1m3 0h1"/>',
    roster: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1m0-16a4 4 0 0 1 0 7.7m2 2.4q4 .9 4 5.9"/>',
    filmReview: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M17 4v16M2 9h5m-5 6h5m10-6h5m-5 6h5"/>',
    share: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4m-6.8 7 6.8 4"/>',
    more: '<path stroke-width="3.5" d="M5 12h.01M12 12h.01M19 12h.01"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5"/>',
    upload: '<path d="M12 3v12m-5-7 5-5 5 5M3 15v5h18v-5"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 9v11"/>',
    settings: '<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
    flag: '<path d="M5 21V4c5-5 9 5 15 0v10c-6 5-10-5-15 0"/>',
    save: '<path d="M4 3h13l4 4v13H3V3zM8 3v6h8V3M7 20v-7h10v7"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    undo: '<path d="M4 10h10a6 6 0 1 1 0 12h-3M9 4l-6 6 6 6" transform="translate(0 -1)"/>',
    history: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2"/>',
    jersey: '<path fill="currentColor" stroke-width="1.4" d="M4 3.8 8.3 2a3.8 3.8 0 0 0 7.4 0L20 3.8c-1 4-.2 6.1 1.5 7.5L20 22H4L2.5 11.3C4.2 9.9 5 7.8 4 3.8Z"/><path d="M6.6 19.2h10.8" stroke="white" stroke-width="1.3"/>',
    made: '<path stroke-width="2.5" d="m5 12 4.5 4.5L19 7"/>',
    miss: '<path stroke-width="2.5" d="m6 6 12 12M18 6 6 18"/>'
  };
  function icon(el, name) {
    if (!el || !icons[name]) return;
    el.insertAdjacentHTML('afterbegin','<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">'+icons[name]+'</svg>');
  }
  document.querySelectorAll('[data-icon]').forEach(el => icon(el, el.dataset.icon));
  document.querySelectorAll('.entry-panel .made,.entry-panel .miss').forEach(el => icon(el, el.className));
  icon(byId('collabLaunch'), 'share');
  icon(byId('seasonNewGame'), 'plus');
  icon(byId('seasonBackup'), 'download');

  const nav = document.querySelector('.app-bar nav');
  const more = byId('morePages');
  function setExpanded(open) {
    nav.parentElement.classList.toggle('expanded',open);
    more.setAttribute('aria-expanded',String(open));
    more.textContent=open ? 'Close' : 'More';
  }
  more.onclick=()=>setExpanded(more.getAttribute('aria-expanded')!=='true');
  document.addEventListener('click',e=>{
    if (!nav.parentElement.contains(e.target) && more.getAttribute('aria-expanded')==='true') setExpanded(false);
  });
  const navIcons = {season:'calendar',collabCoachView:'live',collabCoachDashboard:'box'};
  for (const button of nav.querySelectorAll('button')) {
    const view = button.dataset.view;
    button.textContent = button.textContent.replace(/^[◫◎▦] /,'');
    icon(button,navIcons[view] || view);
  }
  function syncNav() {
    const active = nav.querySelector('.active');
    const coach = document.body.classList.contains('collab-coach');
    const primary = coach ? ['collabCoachView','collabCoachDashboard','box'] : ['live','box','playlog'];
    const pinned = [...new Set([primary[0], active?.dataset.view, ...primary])];
    for (const b of nav.querySelectorAll('button')) {
      if (b===active) b.setAttribute('aria-current','page');
      else b.removeAttribute('aria-current');
      b.dataset.priority=String(pinned.indexOf(b.dataset.view));
    }
    if (active && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft = active.offsetLeft - (nav.clientWidth-active.offsetWidth)/2;
    }
  }
  new MutationObserver(syncNav).observe(nav,{subtree:true,attributes:true,attributeFilter:['class','hidden','style']});
  syncNav();
  nav.addEventListener('click', e => {
    if (e.target.closest('button')) {
      setExpanded(false);
      window.scrollTo(0,0);
    }
  });

  const compact = window.matchMedia('(max-width:650px)');
  function locateSave() {
    const save = byId('gameSaveLive');
    if (compact.matches) document.querySelector('.settings-actions').prepend(save);
    else byId('gameFinishLive').before(save);
  }
  compact.addEventListener('change',locateSave);
  locateSave();

  const status = byId('tapStatus');
  let clearFeedback;
  new MutationObserver(()=>{
    clearTimeout(clearFeedback);
    if (status.textContent) clearFeedback=setTimeout(()=>{status.textContent='';},4500);
  }).observe(status,{childList:true});

  const menu = document.querySelector('.tool-menu');
  document.addEventListener('click', e => {
    if (!menu.contains(e.target) || e.target.closest('button')) menu.open=false;
  });
  menu.addEventListener('focusout', e => {
    if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.open=false;
  });
  const toggle = byId('gameSettingsToggle'), panel = byId('gameSettings');
  function settings(open) {
    panel.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
    if (open) byId('oppName').focus();
  }
  toggle.addEventListener('click', () => settings(panel.hidden));
  byId('settingsDone').addEventListener('click', () => {settings(false); toggle.focus();});
  byId('openGameManager').addEventListener('click', () => settings(false));
  document.addEventListener('keydown', e => {
    if (e.key!=='Escape') return;
    if (more.getAttribute('aria-expanded')==='true') {setExpanded(false); more.focus();}
    else if (menu.open) {menu.open=false; menu.querySelector('summary').focus();}
    else if (panel.contains(e.target)) {settings(false); toggle.focus();}
  });

  // Keep season panels mounted so polling, imports, filters and corrections keep their state.
  const season = byId('season');
  const pages = {
    games: ['Saved games',byId('savedGamePanel'),byId('seasonGameRecovery')],
    team: ['Team stats',byId('ownerTeamSeason'),byId('seasonRates')],
    players: ['Player stats',season.querySelector('.season-roster-card')],
    advanced: ['Advanced',byId('advOwnerSeason')]
  };
  const tabs = document.createElement('div');
  tabs.className='season-pages';
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','Season views');
  byId('seasonSummary').after(tabs);
  function showPage(key) {
    for (const button of tabs.children) {
      button.setAttribute('aria-pressed',String(button.dataset.seasonPage===key));
    }
    for (const [id, [, ...panels]] of Object.entries(pages)) {
      for (const p of panels) if (p) p.hidden = id!==key;
    }
    if (key==='advanced' && byId('advOwnerSeason')) byId('advOwnerSeason').open=true;
  }
  for (const [key, [label]] of Object.entries(pages)) {
    const button = document.createElement('button');
    button.dataset.seasonPage=key;
    button.textContent=label;
    button.onclick=()=>showPage(key);
    tabs.append(button);
  }
  showPage('games');
  byId('openGameManager').addEventListener('click',()=>showPage('games'));
})();
