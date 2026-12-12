// Presentation controls only. Recording, synchronization and totals stay in the tracker.
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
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
  for (const button of nav.querySelectorAll('button')) {
    button.textContent = button.textContent.replace(/^[◫◎▦] /,'');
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
  const statsButton = byId('gameStatsToggle'), stats = byId('gameStats');
  const history = byId('recentPlays');
  function settings(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }
  function setStats(open) {
    stats.hidden = !open;
    statsButton.setAttribute('aria-expanded',String(open));
  }
  statsButton.addEventListener('click',()=>setStats(stats.hidden));
  toggle.addEventListener('click',()=>settings(panel.hidden));
  byId('settingsDone').addEventListener('click',()=>{settings(false); toggle.focus();});
  panel.querySelector('.game-management').addEventListener('click',e=>{
    if (e.target.closest('button')) settings(false);
  });
  nav.addEventListener('click',()=>{settings(false);history.open=false;});
  document.addEventListener('click',e=>{
    if (!history.contains(e.target)) history.open=false;
  });
  // The partner's read-only scoreboard has no setup controls.
  function syncRole() {
    if (document.body.classList.contains('collab-coach')) setStats(true);
  }
  new MutationObserver(syncRole).observe(document.body,{attributes:true,attributeFilter:['class']});
  syncRole();
  document.addEventListener('keydown', e => {
    if (e.key!=='Escape') return;
    if (more.getAttribute('aria-expanded')==='true') {setExpanded(false); more.focus();}
    else if (menu.open) {menu.open=false; menu.querySelector('summary').focus();}
    else if (history.open) {history.open=false; history.querySelector('summary').focus();}
    else if (!panel.hidden) {settings(false); toggle.focus();}
    else if (!stats.hidden && !document.body.classList.contains('collab-coach')) {setStats(false);statsButton.focus();}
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
