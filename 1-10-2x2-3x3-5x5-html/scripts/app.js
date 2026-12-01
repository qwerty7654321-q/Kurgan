import { puzzles } from "./data/puzzles.js";
import { renderCatalog } from "./ui/catalog.js";
import { Cube } from "./models/cube.js";
import { animateCubeTurn, cancelCubeTurn, isCubeAnimating, renderCube, setCubeInteractionLocked } from "./ui/cube-renderer.js";

// Точка входа связывает каталог, состояние кубика и элементы управления.
const puzzleList = document.querySelector("#puzzle-list");
const itemCount = document.querySelector("#item-count");
renderCatalog(puzzleList, puzzles);
itemCount.textContent = `${puzzles.length} головоломок`;

const catalog = document.querySelector("#catalog");
const intro = document.querySelector(".intro");
const detail = document.querySelector("#puzzle-detail");
const detailSize = document.querySelector("#detail-size");
const detailTitle = document.querySelector("#detail-title");
const cubeNet = document.querySelector("#cube-net");
const moveCountDisplay = document.querySelector("#move-count");
const timerDisplay = document.querySelector("#timer-display");
const bestDisplay = document.querySelector("#best-display");
const winOverlay = document.querySelector("#win-overlay");
const solvedMoves = document.querySelector("#solved-moves");
const solvedTime = document.querySelector("#solved-time");
const moveWord = document.querySelector("#move-word");
const newRecordBadge = document.querySelector("#new-record");
const undoButton = document.querySelector("#undo-cube");
const solveButton = document.querySelector("#solve-cube");
const shuffleButton = document.querySelector("#shuffle-cube");
const resetButton = document.querySelector("#reset-cube");
const helpOverlay = document.querySelector("#help-overlay");
const soundButton = document.querySelector("#sound-cube");

let activeCube = null;
let moveCount = 0;
let challengeActive = false;
let sequenceRunning = false;
let sequenceId = 0;
let moveHistory = [];
let timerRunning = false;
let timerStartedAt = 0;
let elapsedMs = 0;
let timerInterval = null;
let soundEnabled = true;
let audioContext = null;

// Хэш адреса открывает конкретную головоломку и поддерживает прямые ссылки.
function showCurrentPuzzle() {
  // Сначала отменяем незавершённую очередь, чтобы она не изменила новый кубик.
  sequenceId += 1;
  cancelCubeTurn(cubeNet);
  sequenceRunning = false;
  setCubeInteractionLocked(cubeNet, false);
  stopTimer();
  elapsedMs = 0;

  const puzzle = puzzles.find((item) => `#${item.id}` === window.location.hash);
  if (puzzle?.gameUrl) {
    window.location.replace(new URL(puzzle.gameUrl, window.location.href).href);
    return;
  }
  catalog.hidden = Boolean(puzzle);
  intro.hidden = Boolean(puzzle);
  detail.hidden = !puzzle;
  winOverlay.hidden = true;
  helpOverlay.hidden = true;
  moveHistory = [];
  moveCount = 0;
  challengeActive = false;

  if (!puzzle) {
    activeCube = null;
    document.title = "Kurgan — каталог головоломок";
    updateControls();
    return;
  }

  document.title = `${puzzle.name} — Kurgan`;
  detailSize.textContent = puzzle.size;
  detailTitle.textContent = puzzle.name;
  activeCube = new Cube(puzzle.dimension);
  updateStats();
  updateBestTime();
  renderActiveCube();
  updateControls();
  window.scrollTo(0, 0);
}

function renderActiveCube() {
  if (activeCube) renderCube(cubeNet, activeCube, applySwipeTurn);
}

// Применяет завершённый поворот к модели и синхронизирует экран.
function applyTurn(turn, { record = false, countAsUser = false, checkWin = true } = {}) {
  if (!activeCube) return;
  for (let index = 0; index < turn.turns; index += 1) {
    activeCube.rotateLayer(turn.axis, turn.layerIndex, turn.clockwise);
    if (record) {
      moveHistory.push({ axis: turn.axis, layerIndex: turn.layerIndex, clockwise: turn.clockwise });
    }
  }

  if (countAsUser) {
    moveCount += turn.turns;
    if (challengeActive && !timerRunning) startTimer();
    updateStats();
  }

  playClickSound();
  renderActiveCube();
  updateControls();
  if (checkWin && challengeActive && activeCube.isSolved()) showWinResult();
}

// Свайп уже анимирован в Three.js; здесь сохраняем его в истории и состоянии.
function applySwipeTurn(turn) {
  applyTurn(turn, { record: true, countAsUser: true });
}

function playManualTurn(turn) {
  if (!activeCube || sequenceRunning || isCubeAnimating(cubeNet) || !winOverlay.hidden || !helpOverlay.hidden) return;
  const cubeAtStart = activeCube;
  if (challengeActive && !timerRunning) startTimer();
  animateCubeTurn(cubeNet, cubeAtStart, turn, (completedTurn) => {
    if (activeCube === cubeAtStart) applyTurn(completedTurn, { record: true, countAsUser: true });
  });
}

// Проигрывает список ходов по очереди, чтобы каждый поворот был плавным.
async function runAnimatedSequence(moves, onTurn, onComplete) {
  const currentSequence = ++sequenceId;
  const cubeAtStart = activeCube;
  if (!cubeAtStart) return;
  sequenceRunning = true;
  setCubeInteractionLocked(cubeNet, true);
  updateControls();

  for (const move of moves) {
    if (currentSequence !== sequenceId || activeCube !== cubeAtStart) return;
    await animateCubeTurn(cubeNet, cubeAtStart, move, (completedTurn) => {
      if (currentSequence === sequenceId && activeCube === cubeAtStart) onTurn(completedTurn);
    });
  }

  if (currentSequence !== sequenceId || activeCube !== cubeAtStart) return;
  sequenceRunning = false;
  setCubeInteractionLocked(cubeNet, false);
  onComplete?.();
  updateControls();
}

function startChallenge() {
  if (!activeCube || sequenceRunning) return;
  cancelCubeTurn(cubeNet);
  winOverlay.hidden = true;
  activeCube.reset();
  moveHistory = [];
  moveCount = 0;
  challengeActive = false;
  stopTimer();
  elapsedMs = 0;
  updateStats();
  renderActiveCube();

  const lengthBySize = { 2: 12, 3: 20, 5: 45 };
  const axes = ["x", "y", "z"];
  const turns = [];
  let previousAxis = null;
  for (let index = 0; index < lengthBySize[activeCube.size]; index += 1) {
    const options = axes.filter((axis) => axis !== previousAxis);
    const axis = options[Math.floor(Math.random() * options.length)];
    previousAxis = axis;
    turns.push({
      axis,
      layerIndex: Math.floor(Math.random() * activeCube.size),
      clockwise: Math.random() < 0.5,
      turns: 1,
    });
  }

  runAnimatedSequence(
    turns,
    (turn) => applyTurn(turn, { record: true, checkWin: false }),
    () => {
      challengeActive = true;
      updateControls();
    },
  );
}

function undoLastMove() {
  if (!activeCube || sequenceRunning || moveHistory.length === 0) return;
  cancelCubeTurn(cubeNet);
  const lastMove = moveHistory.pop();
  const inverse = { ...lastMove, clockwise: !lastMove.clockwise, turns: 1 };
  runAnimatedSequence([inverse], (turn) => applyTurn(turn, { checkWin: true }));
  updateControls();
}

// Кнопка «Собрать» проигрывает обратную последовательность ходов, как в примере.
function autoSolveCube() {
  if (!activeCube || sequenceRunning || moveHistory.length === 0) return;
  cancelCubeTurn(cubeNet);
  challengeActive = false;
  stopTimer();
  const reverseMoves = moveHistory.slice().reverse().map((turn) => ({
    ...turn,
    clockwise: !turn.clockwise,
    turns: 1,
  }));
  moveHistory = [];

  runAnimatedSequence(reverseMoves, (turn) => applyTurn(turn), () => {
    moveCount = 0;
    elapsedMs = 0;
    updateStats();
  });
}

function resetCube() {
  sequenceId += 1;
  cancelCubeTurn(cubeNet);
  sequenceRunning = false;
  setCubeInteractionLocked(cubeNet, false);
  activeCube?.reset();
  moveHistory = [];
  moveCount = 0;
  challengeActive = false;
  stopTimer();
  elapsedMs = 0;
  winOverlay.hidden = true;
  updateStats();
  renderActiveCube();
  updateControls();
}

function updateControls() {
  const busy = sequenceRunning || !activeCube;
  shuffleButton.disabled = busy;
  undoButton.disabled = busy || moveHistory.length === 0;
  solveButton.disabled = busy || moveHistory.length === 0;
  resetButton.disabled = !activeCube;
}

function updateStats() {
  moveCountDisplay.textContent = String(moveCount);
  timerDisplay.textContent = formatTime(elapsedMs);
}

function startTimer() {
  if (timerRunning) return;
  timerRunning = true;
  timerStartedAt = performance.now() - elapsedMs;
  timerInterval = window.setInterval(() => {
    elapsedMs = performance.now() - timerStartedAt;
    timerDisplay.textContent = formatTime(elapsedMs);
  }, 100);
}

function stopTimer() {
  if (!timerRunning) return;
  elapsedMs = performance.now() - timerStartedAt;
  timerRunning = false;
  window.clearInterval(timerInterval);
  timerInterval = null;
  timerDisplay.textContent = formatTime(elapsedMs);
}

function formatTime(milliseconds) {
  const tenths = Math.floor(milliseconds / 100);
  const seconds = Math.floor(tenths / 10);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}.${tenths % 10}`;
}

function getBestTime() {
  if (!activeCube) return null;
  try {
    const value = Number(localStorage.getItem(`kurgan-best-${activeCube.size}`));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function updateBestTime() {
  const best = getBestTime();
  bestDisplay.textContent = best === null ? "--:--.-" : formatTime(best);
}

function showWinResult() {
  challengeActive = false;
  stopTimer();
  solvedMoves.textContent = String(moveCount);
  moveWord.textContent = getRussianMoveWord(moveCount);
  solvedTime.textContent = formatTime(elapsedMs);

  const previousBest = getBestTime();
  const isRecord = previousBest === null || elapsedMs < previousBest;
  newRecordBadge.hidden = !isRecord;
  if (isRecord && activeCube) {
    try {
      localStorage.setItem(`kurgan-best-${activeCube.size}`, String(elapsedMs));
    } catch {
      // Игра продолжает работать, если браузер запрещает хранить рекорды.
    }
  }
  updateBestTime();
  winOverlay.hidden = false;
  updateControls();
}

function getRussianMoveWord(count) {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return "ходов";
  if (last === 1) return "ход";
  if (last >= 2 && last <= 4) return "хода";
  return "ходов";
}

// Мягкий тёплый звук поворота из нескольких затухающих тонов.
function playClickSound() {
  if (!soundEnabled) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    audioContext ||= new AudioContextClass();
    if (audioContext.state === "suspended") audioContext.resume();
    const now = audioContext.currentTime;
    const tones = [
      { frequency: 196, endFrequency: 146, volume: 0.018, duration: 0.12 },
      { frequency: 392, endFrequency: 294, volume: 0.0045, duration: 0.085 },
      { frequency: 587, endFrequency: 440, volume: 0.0012, duration: 0.055 },
    ];

    for (const tone of tones) {
      const oscillator = audioContext.createOscillator();
      const envelope = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(tone.frequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(tone.endFrequency, now + tone.duration);
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(tone.volume, now + 0.009);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + tone.duration);
      oscillator.connect(envelope);
      envelope.connect(audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + tone.duration + 0.01);
    }
  } catch {
    // Если звук недоступен, управление кубиком всё равно работает.
  }
}

// Клавиши соответствуют обозначениям граней; Shift меняет направление.
function handleKeyDown(event) {
  if (!activeCube || detail.hidden || sequenceRunning || !winOverlay.hidden || !helpOverlay.hidden) return;
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
  if (event.target instanceof HTMLElement && event.target.closest("button, a")) return;

  const key = event.key.toUpperCase();
  if (key === "Z") {
    event.preventDefault();
    undoLastMove();
    return;
  }

  const size = activeCube.size;
  const direction = event.shiftKey ? 1 : -1;
  const keyMap = {
    U: { axis: "y", layerIndex: size - 1, clockwise: direction < 0 },
    D: { axis: "y", layerIndex: 0, clockwise: direction > 0 },
    R: { axis: "x", layerIndex: size - 1, clockwise: direction < 0 },
    L: { axis: "x", layerIndex: 0, clockwise: direction > 0 },
    F: { axis: "z", layerIndex: size - 1, clockwise: direction < 0 },
    B: { axis: "z", layerIndex: 0, clockwise: direction > 0 },
  };
  if (keyMap[key]) {
    event.preventDefault();
    playManualTurn({ ...keyMap[key], turns: 1 });
  }
}

shuffleButton.addEventListener("click", startChallenge);
document.querySelector("#play-again").addEventListener("click", startChallenge);
undoButton.addEventListener("click", undoLastMove);
solveButton.addEventListener("click", autoSolveCube);
resetButton.addEventListener("click", resetCube);
document.querySelector("#close-win").addEventListener("click", () => { winOverlay.hidden = true; });
soundButton.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundButton.textContent = soundEnabled ? "🔊" : "🔇";
  soundButton.setAttribute("aria-label", soundEnabled ? "Выключить звук" : "Включить звук");
  if (soundEnabled) playClickSound();
});

const openHelp = () => { helpOverlay.hidden = false; };
const closeHelp = () => { helpOverlay.hidden = true; };
document.querySelector("#help-cube").addEventListener("click", openHelp);
document.querySelector("#close-help").addEventListener("click", closeHelp);
helpOverlay.addEventListener("click", (event) => {
  if (event.target === helpOverlay) closeHelp();
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeHelp();
    winOverlay.hidden = true;
  }
});
window.addEventListener("keydown", handleKeyDown);
window.addEventListener("hashchange", showCurrentPuzzle);
window.addEventListener("resize", renderActiveCube);
showCurrentPuzzle();
