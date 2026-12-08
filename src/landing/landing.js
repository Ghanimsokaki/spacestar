import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import '@fontsource/orbitron/latin-600.css';
import '@fontsource/orbitron/latin-700.css';
import '../tokens.css';
import './landing.css';
import { shipById, rarityOf, SIZE_NAMES } from '../data.js';
import * as audio from '../audio.js';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- fleet rail (real ship data from the game)
const SHOWN = ['kestrel', 'wasp', 'lancer', 'nova', 'harrier', 'bastion', 'vanguard', 'halberd', 'aegis', 'odyssey', 'paragon'];
const rail = $('ship-rail');
rail.innerHTML = SHOWN.map((id) => {
  const s = shipById(id);
  const r = rarityOf(s.rarity);
  return `<li class="ship-card" style="--rc:${r.color}">
    <img src="/media/ship-${id}.webp" width="750" height="480" loading="lazy" alt="The ${s.name} ${s.cls.toLowerCase()} in the hangar." />
    <div class="ship-meta">
      <span class="rar">${r.name} · ${SIZE_NAMES[s.size]}</span>
      <h3>${s.name}</h3>
      <span class="cls">${s.cls}</span>
      <span class="len"><b>${s.length}</b> m</span>
    </div>
  </li>`;
}).join('');
document.querySelectorAll('[data-scroll]').forEach((b) => b.addEventListener('click', () => {
  const card = rail.querySelector('.ship-card');
  const step = card ? card.getBoundingClientRect().width + 16 : 320;
  rail.scrollBy({ left: step * 2 * +b.dataset.scroll, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}));
rail.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    rail.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * 320, behavior: 'smooth' });
  }
});

// ---------------------------------------------------------------- mobile menu
const menuBtn = $('menu-button');
const nav = $('site-nav');
const setMenu = (open) => {
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  document.body.classList.toggle('menu-open', open);
};
menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('menu-open')) { setMenu(false); menuBtn.focus(); } });

// ---------------------------------------------------------------- header state
const head = document.querySelector('.site-head');
const onScroll = () => head.classList.toggle('scrolled', scrollY > 40);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ---------------------------------------------------------------- soundtrack (off until the visitor turns it on)
const toggles = [$('sound-toggle'), $('listen')];
let playing = false;
function setSound(on) {
  playing = on;
  if (on) { audio.initAudio(); audio.startMusic(); audio.setMood(currentMood); }
  else audio.stopMusic();
  document.body.classList.toggle('sound-on', on);
  for (const t of toggles) t.setAttribute('aria-pressed', String(on));
  document.querySelector('.sound-label').textContent = on ? 'Sound on' : 'Sound off';
  document.querySelector('.listen-text').textContent = on ? 'Pause' : 'Listen';
}
toggles.forEach((t) => t.addEventListener('click', () => {
  setSound(!playing);
  if (playing) audio.sfx('chest', 0.5);
}));

// the music's mood follows the section you're reading
let currentMood = 'title';
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting && e.intersectionRatio > 0.35) {
      currentMood = e.target.dataset.mood;
      if (playing) audio.setMood(currentMood);
    }
  }
}, { threshold: [0.35, 0.6] });
document.querySelectorAll('[data-mood]').forEach((s) => io.observe(s));

// ---------------------------------------------------------------- reveal on scroll (skipped when reduced motion is preferred)
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  const els = document.querySelectorAll('.split-text, .shot, .mosaic figure, .ship-card, .loop li, .phone-frame, .final-inner');
  els.forEach((el) => el.classList.add('reveal'));
  const rio = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  els.forEach((el) => rio.observe(el));
}
