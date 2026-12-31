"use strict";

// Paste the App Store link here once the app is live. While it is empty the
// result screen says the app is coming soon.
const APP_STORE_URL = "";

const ROUND_LENGTH = 10;
const TONES = [1, 2, 3, 4];
const SHAPES = { 1: "high and level", 2: "rising", 3: "dips then rises", 4: "falling" };
const CAPTIONS = { 1: "level", 2: "rising", 3: "dipping", 4: "falling" };
// The contours from the iOS app's ToneContour, in a 100×100 box with a 20 margin.
const CURVES = {
  1: "M20 20H80",
  2: "M20 50C38 50 62 32 80 20",
  3: "M20 65C27 74 33 80 41.6 80C53 80 68 56 80 35",
  4: "M20 20C35 20 65 74 80 80",
};
const MARKS = { a: "āáǎà", e: "ēéěè", i: "īíǐì", o: "ōóǒò", u: "ūúǔù", ü: "ǖǘǚǜ" };

const $ = (id) => document.getElementById(id);

/** a, e, o take the mark in that order; otherwise the last of i/u/ü does. */
function pinyin(syllable, tone) {
  const s = syllable.replace("v", "ü");
  let at = ["a", "e", "o"].map((v) => s.indexOf(v)).find((i) => i >= 0);
  if (at === undefined) at = Math.max(...["i", "u", "ü"].map((v) => s.lastIndexOf(v)));
  return s.slice(0, at) + MARKS[s[at]][tone - 1] + s.slice(at + 1);
}

function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Every tone comes up two or three times, no syllable repeats, and clips
 *  from `avoid` (the previous round) are left out. */
function pickRound(clips, avoid = new Set()) {
  const extra = shuffle(TONES).slice(0, ROUND_LENGTH % TONES.length);
  const slots = [...TONES.flatMap((t) => Array(Math.floor(ROUND_LENGTH / TONES.length)).fill(t)), ...extra];
  const used = new Set();
  const round = slots.map((tone) => {
    const clip = shuffle(clips).find((c) => !c.intro && c.tone === tone && !used.has(c.syl) && !avoid.has(c.id));
    used.add(clip.syl);
    return clip;
  });
  return shuffle(round);
}

const COUNTS = ["", "once", "twice", "three times", "four times", "five times", "six times"];

/** One sentence about what the answers show. Only calls something a mix-up
 *  if it happened at least twice. */
function insight(answers) {
  const misses = answers.filter((a) => a.picked !== a.clip.tone);
  if (!misses.length) return "A perfect round. Your ear for tones is excellent.";
  const pairs = {};
  for (const { picked, clip } of misses) {
    const key = [picked, clip.tone].sort().join(" and ");
    pairs[key] = (pairs[key] || 0) + 1;
  }
  const [pair, count] = Object.entries(pairs).sort((a, b) => b[1] - a[1])[0];
  if (count >= 2) return `You mixed up tones ${pair} ${COUNTS[count]}. Those are the ones to practise.`;
  if (misses.length === 1) return `Just one slip: you heard tone ${misses[0].clip.tone} as tone ${misses[0].picked}.`;
  return "Your misses were spread out, with no two tones you keep mixing up.";
}

function tileHTML(tone, caption) {
  const lines = [20, 35, 50, 65, 80].map((y) => `M20 ${y}H80`).join("");
  return `<span class="plot"><svg viewBox="0 0 100 100" aria-hidden="true"><path class="grid" d="${lines}"/><path class="curve" pathLength="1" d="${CURVES[tone]}"/></svg></span>Tone ${tone}<small>${caption}</small>`;
}

function makeTile(tag, tone, caption, label) {
  const el = document.createElement(tag);
  el.className = "tile";
  el.style.setProperty("--tone", `var(--tone${tone})`);
  el.innerHTML = tileHTML(tone, caption);
  if (tag === "button") {
    el.type = "button";
    el.setAttribute("aria-label", label);
  }
  return el;
}

function addBadge(tile, right) {
  tile.insertAdjacentHTML("beforeend",
    `<span class="badge${right ? "" : " no"}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${right ? "M3 8.5l3.5 3.5L13 4.5" : "M4 4l8 8M12 4l-8 8"}"/></svg></span>`);
}

// ---- Credits page ----

if ($("credits")) {
  for (const c of CLIPS) {
    const li = document.createElement("li");
    const name = document.createElement("b");
    name.textContent = pinyin(c.syl, c.tone);
    const source = Object.assign(document.createElement("a"), { href: c.page, textContent: c.source });
    const license = Object.assign(document.createElement("a"), { href: c.licenseUrl, textContent: c.license });
    li.append(name, c.author, document.createElement("br"), source, license);
    $("credits").append(li);
  }
} else {
  startApp();
}

// ---- Quiz ----

function startApp() {
  const player = $("player");
  let round = [];
  let answers = [];
  let preloaded = [];

  const src = (clip) => `audio/${clip.id}.mp3`;
  const current = () => round[answers.length];
  const answered = () => $("next").classList.contains("ready");

  function play(clip) {
    player.src = src(clip);
    player.play().catch((err) => {
      // A newer clip replacing this one also rejects; that isn't a failure.
      if (err.name === "AbortError") return;
      if (!$("question").hidden && !answered()) $("verdict").textContent = "Couldn't play the recording. Tap “Hear it again”.";
    });
  }

  function show(id) {
    for (const s of ["start", "question", "result"]) $(s).hidden = s !== id;
    window.scrollTo(0, 0);
  }

  function startRound() {
    round = pickRound(CLIPS, new Set(round.map((c) => c.id)));
    answers = [];
    preloaded = round.map((c) => Object.assign(new Audio(), { preload: "auto", src: src(c) }));
    show("question");
    ask();
  }

  function ask() {
    const clip = current();
    $("syllable").textContent = clip.syl;
    $("ask").textContent = "Which tone did you hear?";
    $("ask").className = "";
    $("verdict").textContent = "";
    $("next").classList.remove("ready");
    $("next").textContent = answers.length === ROUND_LENGTH - 1 ? "See your score" : "Next";
    $("answer-tiles").replaceChildren(...TONES.map((tone) => {
      const tile = makeTile("button", tone, CAPTIONS[tone], `Tone ${tone}, ${SHAPES[tone]}`);
      tile.addEventListener("click", () => answer(tone));
      return tile;
    }));
    drawProgress();
    $("syllable").focus({ preventScroll: true });
    play(clip);
  }

  function drawProgress() {
    $("progress").replaceChildren(...round.map((_, i) => {
      const dot = document.createElement("i");
      const a = answers[i];
      if (a) dot.className = a.picked === a.clip.tone ? "right" : "miss";
      else if (i === answers.length) dot.className = "now";
      return dot;
    }));
    $("progress").setAttribute("aria-label", `Question ${Math.min(answers.length + 1, ROUND_LENGTH)} of ${ROUND_LENGTH}`);
  }

  // `answers` only grows when moving on, so current() stays put while the
  // answer is on screen and can still be replayed.
  let pending = null;

  function answer(picked) {
    if (answered()) return;
    const clip = current();
    const right = picked === clip.tone;
    pending = { clip, picked };
    [...$("answer-tiles").children].forEach((tile, i) => {
      const tone = i + 1;
      tile.setAttribute("aria-disabled", "true");
      if (tone === clip.tone) tile.classList.add("lit", "answer");
      if (tone === picked) {
        addBadge(tile, right);
        if (!right) tile.classList.add("wrong");
      }
    });
    $("syllable").textContent = pinyin(clip.syl, clip.tone);
    $("ask").textContent = right ? "Correct!" : "Not quite";
    $("ask").className = right ? "yes" : "no";
    $("verdict").textContent = right
      ? `${pinyin(clip.syl, clip.tone)} is tone ${clip.tone}: ${SHAPES[clip.tone]}.`
      : `You picked tone ${picked}. ${pinyin(clip.syl, clip.tone)} is tone ${clip.tone}: ${SHAPES[clip.tone]}.`;
    $("next").classList.add("ready");
    $("next").focus({ preventScroll: true });
    $("next").scrollIntoView({ block: "nearest" });
  }

  function next() {
    if (!answered()) return;
    answers.push(pending);
    if (answers.length < ROUND_LENGTH) ask();
    else showResult();
  }

  function showResult() {
    player.pause();
    const correct = answers.filter((a) => a.picked === a.clip.tone).length;
    $("score").textContent = `${correct} out of ${ROUND_LENGTH}`;
    $("insight").textContent = insight(answers);
    $("result-tiles").replaceChildren(...TONES.map((tone) => {
      const asked = answers.filter((a) => a.clip.tone === tone);
      const got = asked.filter((a) => a.picked === tone).length;
      const tile = makeTile("div", tone, `${got} of ${asked.length}`);
      if (got === asked.length) tile.classList.add("lit");
      return tile;
    }));
    const missed = answers.filter((a) => a.picked !== a.clip.tone);
    $("missed-card").hidden = !missed.length;
    $("missed").replaceChildren(...missed.map(({ clip, picked }) => {
      const li = document.createElement("li");
      const btn = Object.assign(document.createElement("button"), { type: "button", className: "secondary" });
      btn.innerHTML = $("replay").querySelector("svg").outerHTML
        + `<b>${pinyin(clip.syl, clip.tone)}</b><span>Tone ${clip.tone}, not ${picked}</span>`;
      btn.addEventListener("click", () => play(clip));
      li.append(btn);
      return li;
    }));
    $("share-status").textContent = "";
    show("result");
    $("score").focus({ preventScroll: true });
  }

  async function share() {
    const correct = answers.filter((a) => a.picked === a.clip.tone).length;
    const squares = answers.map((a) => (a.picked === a.clip.tone ? "🟩" : "🟥")).join("");
    const text = `I got ${correct}/${ROUND_LENGTH} on the Mandarin tone quiz\n${squares}\nCan you hear the four tones?`;
    const url = location.origin + location.pathname;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ text, url });
      } else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        $("share-status").textContent = "Score copied. Paste it anywhere.";
      }
    } catch (err) {
      if (err.name !== "AbortError") $("share-status").textContent = "Couldn't share from this browser.";
    }
  }

  for (const tone of TONES) {
    const clip = CLIPS.find((c) => c.intro && c.tone === tone);
    const tile = makeTile("button", tone, CAPTIONS[tone], `Play tone ${tone}, ${SHAPES[tone]}`);
    tile.classList.add("lit");
    tile.addEventListener("click", () => play(clip));
    $("intro-tiles").append(tile);
  }

  if (APP_STORE_URL) {
    $("app-link").append(Object.assign(document.createElement("a"), {
      href: APP_STORE_URL, className: "primary button", textContent: "Get it on the App Store",
    }));
  } else {
    $("app-link").innerHTML = '<p class="soon">Coming soon for iPhone and iPad</p>';
  }

  $("start-btn").addEventListener("click", startRound);
  $("again").addEventListener("click", startRound);
  $("next").addEventListener("click", next);
  $("replay").addEventListener("click", () => play(current()));
  $("share").addEventListener("click", share);
  document.addEventListener("keydown", (e) => {
    if ($("question").hidden || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (/^[1-4]$/.test(e.key)) answer(Number(e.key));
    else if (e.key.toLowerCase() === "r") play(current());
  });

  $("start").hidden = false;
}
