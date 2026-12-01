const laneKeys = ['A', 'S', 'J', 'K'];
const keyToLane = { a: 0, s: 1, j: 2, k: 3 };

const stage = document.querySelector('#stage');
const lanes = document.querySelector('#lanes');
const targets = [...document.querySelectorAll('.target')];
const music = document.querySelector('#trilha-sonora') || document.querySelector('#musica') || document.querySelector('#music');
const scoreEl = document.querySelector('#score');
const comboEl = document.querySelector('#combo');
const healthFill = document.querySelector('#healthFill');
const skullState = document.querySelector('#skullState');
const judgement = document.querySelector('#judgement');
const startScreen = document.querySelector('#startScreen');
const gameOverScreen = document.querySelector('#gameOverScreen');
const multiplierEl = document.querySelector('#multiplier');

let pontos = 0;
let combo = 0;
let multiplicador = 1;

const SISTEMA_PONTUACAO_ATIVO = true;
const ROCKOMETRO_ATIVO = true;
const GAME_OVER_ATIVO = true;

function atualizarMultiplicador() {
  if (combo >= 30) multiplicador = 4;
  else if (combo >= 20) multiplicador = 3;
  else if (combo >= 10) multiplicador = 2;
  else multiplicador = 1;
}

function atualizarPontosNaTela() {
  if (!SISTEMA_PONTUACAO_ATIVO) {
    pontos = 0;
    combo = 0;
    multiplicador = 1;
  }
  const scoreEl = document.querySelector('#score');
  const comboEl = document.querySelector('#combo');
  const multiplierEl = document.querySelector('#multiplier');

  if (scoreEl) scoreEl.textContent = String(pontos).padStart(6, '0');
  if (comboEl) comboEl.textContent = combo;
  if (multiplierEl) multiplierEl.textContent = `${multiplicador}x`;
}

function registrarAcerto() {
  if (!SISTEMA_PONTUACAO_ATIVO) return;
  combo += 1;
  atualizarMultiplicador();
  pontos += 100 * multiplicador;
  scoreManager.score = pontos;
  scoreManager.combo = combo;
  scoreManager.maxCombo = Math.max(scoreManager.maxCombo, combo);
  atualizarPontosNaTela();
}

function registrarErro() {
  combo = 0;
  multiplicador = 1;
  scoreManager.combo = 0;
  atualizarPontosNaTela();
}

class ScoreManager {
  constructor() { this.reset(); }

  reset() {
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfect = 0;
    this.good = 0;
    this.miss = 0;
    this.starPower = false;
  }

  get multiplier() {
    const normal = Math.min(4, 1 + Math.floor(this.combo / 10));
    return this.starPower ? Math.min(8, normal * 2) : normal;
  }

  registerHit(type) {
    if (!SISTEMA_PONTUACAO_ATIVO) return;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (type === 'perfect') {
      this.perfect += 1;
      this.score += 100 * this.multiplier;
    } else {
      this.good += 1;
      this.score += 50 * this.multiplier;
    }
  }

  registerMiss() {
    this.miss += 1;
    this.combo = 0;
  }

  addSustainPoints(deltaTime, pointsPerSecond = 25) {
    this.score += pointsPerSecond * deltaTime * this.multiplier;
  }

  get accuracy() {
    const total = this.perfect + this.good + this.miss;
    if (!total) return 0;
    return ((this.perfect + this.good * 0.7) / total) * 100;
  }
}

const scoreManager = new ScoreManager();

let health = 70;
let active = false;
let spawned = new Set();
let notes = [];
let heldKeys = new Set();
let animationId;
let lastFrameTime = 0;

// Abstração da música: tempo em segundos + coluna (0–3)
const mapaNotas = [];

async function carregarBeatMap() {
  try {
    const resposta = await fetch('assets/Documento sem título(1).txt');
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);

    const texto = await resposta.text();
    const dados = JSON.parse(texto);
    mapaNotas.length = 0;
    dados.forEach(nota => {
      mapaNotas.push({
        tempo: nota.tempo,
        coluna: nota.coluna,
        especial: false,
        duracao: 0
      });
    });
    return true;
  } catch (erro) {
    console.error('Não foi possível carregar o beat map:', erro);
    return false;
  }
}

function iniciarLoopDoJogo() {
  if (animationId) cancelAnimationFrame(animationId);
  if (!active) return;
  animationId = requestAnimationFrame(gameLoop);
}

async function startGame() {
  await carregarBeatMap();
  pontos = 0;
  combo = 0;
  multiplicador = 1;
  scoreManager.reset();
  health = 70;
  spawned.clear();
  notes.forEach(n => n.element.remove());
  notes = [];
  updateHud();
  startScreen.classList.add('hidden');
  gameOverScreen.classList.add('hidden');
  active = true;
}

function gameLoop() {
  if (!active) return;
  const now = music.currentTime || fallbackTime();
  const deltaTime = lastFrameTime ? Math.max(0, now - lastFrameTime) : 0;
  lastFrameTime = now;

  mapaNotas.forEach((mapa, index) => {
    if (!spawned.has(index) && mapa.tempo - now <= 2.1) {
      spawnNote(mapa, index);
      spawned.add(index);
    }
  });

  const laneRect = lanes.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  const targetRect = targets[0].parentElement.getBoundingClientRect();
  const targetY = targetRect.bottom - stageRect.top - 45;
  const spawnY = -70;

  notes.slice().forEach(note => {
    const map = mapaNotas[note.mapIndex];
    const progress = 1 - (map.tempo - now) / 2.1;
    const y = spawnY + progress * (targetY - spawnY);
    const laneWidth = laneRect.width / 4;
    const x = laneRect.left - stageRect.left + laneWidth * note.column + laneWidth / 2;
    note.element.style.left = `${x}px`;
    note.element.style.top = `${y}px`;

    if (note.ativa && heldKeys.has(note.column) && now <= note.fimDuracao) {
      scoreManager.addSustainPoints(deltaTime);
      pontos = Math.floor(scoreManager.score);
      multiplicador = scoreManager.multiplier;
      note.element.classList.add('holding');
    }

    if (note.ativa && now > note.fimDuracao) {
      note.ativa = false;
      note.element.classList.add('hit');
      setTimeout(() => note.element.remove(), 250);
      notes = notes.filter(n => n !== note);
      showJudgement('SUSTAIN');
    } else if (now - map.tempo > 0.18 && !note.hit) {
      missNote(note);
    }
  });

  updateHud();
  if (GAME_OVER_ATIVO && (music.ended || (now > 55 && spawned.size === mapaNotas.length) || health <= 0)) endGame();
  else animationId = requestAnimationFrame(gameLoop);
}

let fallbackStart = 0;
function fallbackTime() {
  if (!fallbackStart) fallbackStart = performance.now() / 1000;
  return performance.now() / 1000 - fallbackStart;
}

function spawnNote(mapa, mapIndex) {
  const element = document.createElement('div');
  element.className = mapa.duracao > 0 ? 'note sustain' : 'note';

  if (mapa.duracao > 0) {
    const cauda = document.createElement('div');
    cauda.className = 'note-tail';
    cauda.style.height = `${Math.max(55, mapa.duracao * 100)}px`;
    element.appendChild(cauda);
  }

  if (mapa.especial) element.classList.add('special');
  stage.appendChild(element);
  notes.push({
    element,
    column: mapa.coluna,
    mapIndex,
    hit: false,
    ativa: false,
    fimDuracao: mapa.tempo + mapa.duracao
  });
}

function hitNote(lane) {
  const now = music.currentTime || fallbackTime();
  let closest = null;
  let closestDistance = Infinity;

  notes.forEach(note => {
    if (note.hit || note.column !== lane) return;
    const distance = Math.abs(mapaNotas[note.mapIndex].tempo - now);
    if (distance < closestDistance) {
      closestDistance = distance;
      closest = note;
    }
  });

  if (closest && closestDistance <= 0.19) {
    closest.hit = true;
    const duracao = mapaNotas[closest.mapIndex].duracao;

    if (duracao > 0) {
      closest.ativa = true;
      closest.fimDuracao = now + duracao;
      closest.element.classList.remove('hit');
      heldKeys.add(lane);
      showJudgement(closestDistance <= 0.07 ? 'PERFECT HOLD' : 'GOOD HOLD');
      scoreManager.registerHit(closestDistance <= 0.07 ? 'perfect' : 'good');
      registrarAcerto();
    } else {
      closest.element.classList.add('hit');
      setTimeout(() => closest.element.remove(), 250);
      notes = notes.filter(n => n !== closest);
      showJudgement(closestDistance <= 0.07 ? 'PERFECT • ROCK!' : 'GOOD');
      scoreManager.registerHit(closestDistance <= 0.07 ? 'perfect' : 'good');
      registrarAcerto();
    }
    health = Math.min(100, health + 4);
  } else {
    miss(false);
  }
  updateHud();
}

function missNote(note) {
  note.hit = true;
  note.element.remove();
  notes = notes.filter(n => n !== note);
  miss(true);
}

function miss(fromNote) {
  scoreManager.registerMiss();
  registrarErro();
  health = Math.max(0, health - (fromNote ? 8 : 5));
  showJudgement('MISS');
  updateHud();
  if (ROCKOMETRO_ATIVO && health <= 0) endGame();
}

function showJudgement(text) {
  judgement.textContent = text;
  judgement.classList.add('show');
  clearTimeout(showJudgement.timer);
  showJudgement.timer = setTimeout(() => judgement.classList.remove('show'), 380);
}

function updateHud() {
  scoreEl.textContent = String(Math.floor(scoreManager.score)).padStart(6, '0');
  comboEl.textContent = scoreManager.combo;
  multiplierEl.textContent = `${scoreManager.multiplier}x`;
  healthFill.style.width = `${health}%`;
  skullState.classList.toggle('hot', scoreManager.combo >= 10);
}

function endGame() {
  if (!GAME_OVER_ATIVO) return;
  active = false;
  music.pause();
  heldKeys.clear();
  cancelAnimationFrame(animationId);
  document.querySelector('#finalScore').textContent = Math.floor(scoreManager.score);
  document.querySelector('#finalCombo').textContent = scoreManager.maxCombo;
  document.querySelector('#finalPerfect').textContent = scoreManager.perfect;
  document.querySelector('#finalGood').textContent = scoreManager.good;
  document.querySelector('#finalMiss').textContent = scoreManager.miss;
  document.querySelector('#finalAccuracy').textContent = `${scoreManager.accuracy.toFixed(1)}%`;
  gameOverScreen.classList.remove('hidden');
}

function pressLane(lane) {
  if (!active) return;
  targets[lane].classList.add('active');
  hitNote(lane);
  setTimeout(() => targets[lane].classList.remove('active'), 90);
}

window.addEventListener('keydown', event => {
  const lane = keyToLane[event.key.toLowerCase()];
  if (lane !== undefined && !event.repeat) pressLane(lane);
});

window.addEventListener('keyup', event => {
  const lane = keyToLane[event.key.toLowerCase()];
  if (lane !== undefined) {
    heldKeys.delete(lane);
    notes.forEach(note => {
      if (note.ativa && note.column === lane) {
        const terminou = fallbackTime() >= note.fimDuracao || music.currentTime >= note.fimDuracao;
        if (!terminou) {
          note.ativa = false;
          note.element.classList.remove('holding');
          showJudgement('HOLD QUEBRADO');
          scoreManager.registerMiss();
          registrarErro();
        }
      }
    });
  }
});

targets.forEach((target, lane) => {
  target.addEventListener('pointerdown', () => pressLane(lane));
  target.addEventListener('pointerup', () => {
    heldKeys.delete(lane);
    notes.forEach(note => {
      if (note.ativa && note.column === lane) {
        const now = music.currentTime || fallbackTime();
        if (now < note.fimDuracao) {
          note.ativa = false;
          note.element.classList.remove('holding');
          showJudgement('HOLD QUEBRADO');
          scoreManager.registerMiss();
          registrarErro();
        }
      }
    });
  });
  target.addEventListener('pointercancel', () => {
    heldKeys.delete(lane);
  });
});

const musica = document.getElementById('trilha-sonora');
const btnIniciar = document.getElementById('btn-iniciar');

if (btnIniciar) {
  btnIniciar.addEventListener('click', async () => {
    fallbackStart = performance.now() / 1000;
    musica.currentTime = 0;
    musica.volume = 0.7;

    await startGame();
    musica.play().catch(error => console.warn('Não foi possível iniciar o áudio:', error));
    iniciarLoopDoJogo();
  });
}

updateHud();
