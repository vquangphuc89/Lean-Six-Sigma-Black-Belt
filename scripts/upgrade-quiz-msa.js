import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sourcesDir = path.resolve(__dirname, '..', 'sources');

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function walkHtml(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkHtml(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

// Deterministic hash PRNG (Mulberry32) so git diffs are stable & reproducible
function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seedStr) {
  let a = hashSeed(seedStr);
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function relabelButtonContent(innerHtml, letter) {
  // Clean accidental trailing ') artifact from legacy scripts
  let cleaned = innerHtml.replace(/'\)\s*$/g, '').trim();

  // Strip leading option prefixes like "A. ", "<strong>A.</strong> ", "<b>B)</b> "
  cleaned = cleaned
    .replace(/^(\s*<(?:strong|b)>\s*)[A-F][\.\)]\s*(<\/(?:strong|b)>\s*)/i, `$1${letter}.$2 `)
    .replace(/^\s*[A-F][\.\)]\s+/i, `${letter}. `);

  if (!/^\s*(?:<(?:strong|b)>\s*)?[A-F][\.\)]/i.test(cleaned)) {
    cleaned = `${letter}. ${cleaned}`;
  }
  return cleaned;
}

const isFixMode = process.argv.includes('--fix');
const files = walkHtml(sourcesDir);

let fixedTrailingCount = 0;
let rebalancedContainers = 0;
let modifiedFiles = 0;

const containerRe = /(<div\s+class=["']quiz-opt(?:s|ions)["']\s*>)([\s\S]*?)(<\/div>)/gi;
const btnRe = /(<button\b(?:[^>"']|"[^"]*"|'[^']*')*class=["'][^"']*quiz-btn[^"']*["'](?:[^>"']|"[^"]*"|'[^']*')*>)([\s\S]*?)(<\/button>)/gi;

if (isFixMode) {
  for (const file of files) {
    const rel = path.relative(sourcesDir, file);
    let html = fs.readFileSync(file, 'utf8');
    let changed = false;

    // Special case: Dynamic 30-question array in Performance Yield Review
    if (file.endsWith('Quiz - Performance Yield Review.html') && html.includes('const questionsData = [')) {
      const rng = createRng(rel);
      let qCounter = 0;
      const updatedHtml = html.replace(/options:\s*\[\s*([\s\S]*?)\s*\],\s*\r?\n\s*en:/g, (fullMatch, optsBlock) => {
        const optMatches = [...optsBlock.matchAll(/\{\s*text:\s*'((?:\\'|[^'])*)'\s*,\s*correct:\s*(true|false)\s*\}/g)];
        if (optMatches.length < 2) return fullMatch;
        const parsed = optMatches.map(m => ({
          rawText: m[1].replace(/^[A-F][\.\)]\s+/, ''),
          correct: m[2] === 'true'
        }));
        const targetPos = qCounter % parsed.length;
        qCounter++;
        const correctItem = parsed.find(p => p.correct);
        const wrongItems = shuffleWithRng(parsed.filter(p => !p.correct), rng);
        const arranged = [];
        let wIdx = 0;
        for (let i = 0; i < parsed.length; i++) {
          if (i === targetPos && correctItem) arranged.push(correctItem);
          else arranged.push(wrongItems[wIdx++]);
        }
        const rebuilt = arranged
          .map((item, idx) => `      { text: '${LETTERS[idx]}. ${item.rawText}', correct: ${item.correct} }`)
          .join(',\n');
        return `options: [\n${rebuilt}\n    ],\n    en:`;
      });
      if (updatedHtml !== html) {
        html = updatedHtml;
        changed = true;
      }
    }

    // Standard .quiz-opts / .quiz-options containers
    const rng = createRng(rel);
    // Build a balanced target-slot schedule per lesson so no lesson has all answers in 1 letter
    let qIdx = 0;
    const slotOrder4 = shuffleWithRng([0, 1, 2, 3], rng);
    const slotOrder3 = shuffleWithRng([0, 1, 2], rng);
    const slotOrder2 = shuffleWithRng([0, 1], rng);

    const newHtml = html.replace(containerRe, (fullContainer, openDiv, inner, closeDiv) => {
      const buttons = [...inner.matchAll(btnRe)];
      if (buttons.length < 2) return fullContainer;

      const parsedBtns = buttons.map(m => {
        const openTag = m[1];
        const body = m[2];
        const closeTag = m[3];
        const isCorrect = /checkQuiz\s*\(\s*this\s*,\s*true\b/i.test(openTag);
        if (/'\)\s*$/.test(body)) fixedTrailingCount++;
        return { openTag, body, closeTag, isCorrect };
      });

      const n = parsedBtns.length;
      const correctBtns = parsedBtns.filter(b => b.isCorrect);
      const wrongBtns = shuffleWithRng(parsedBtns.filter(b => !b.isCorrect), rng);

      let arranged = parsedBtns;
      if (correctBtns.length === 1) {
        let targetSlot;
        if (n === 4) targetSlot = slotOrder4[qIdx % 4];
        else if (n === 3) targetSlot = slotOrder3[qIdx % 3];
        else if (n === 2) targetSlot = slotOrder2[qIdx % 2];
        else targetSlot = qIdx % n;

        // Slightly permute cycle every full rotation so Q5..Q8 aren't identical to Q1..Q4
        if (n === 4 && qIdx === 3) {
          const next = shuffleWithRng([0, 1, 2, 3], rng);
          slotOrder4.splice(0, 4, ...next);
        }

        arranged = [];
        let w = 0;
        for (let i = 0; i < n; i++) {
          if (i === targetSlot) arranged.push(correctBtns[0]);
          else arranged.push(wrongBtns[w++]);
        }
      }
      qIdx++;
      rebalancedContainers++;

      const rebuiltBtns = arranged
        .map((b, idx) => `        ${b.openTag}${relabelButtonContent(b.body, LETTERS[idx])}${b.closeTag}`)
        .join('\n');

      return `${openDiv}\n${rebuiltBtns}\n      ${closeDiv}`;
    });

    if (newHtml !== html) {
      html = newHtml;
      changed = true;
    }

    if (changed) {
      fs.writeFileSync(file, html, 'utf8');
      modifiedFiles++;
    }
  }

  console.log(`✅ [FIX COMPLETE] Đã cập nhật ${modifiedFiles} tệp HTML, cân bằng lại ${rebalancedContainers} câu hỏi, dọn sạch ${fixedTrailingCount} lỗi ký tự thừa ')`);
}

// Run MSA Audit summary
let posCounts = { A: 0, B: 0, C: 0, D: 0 };
let posCounts4Opt = { A: 0, B: 0, C: 0, D: 0 };
let samePosLessons = 0;
let auditedLessons = 0;
let remainingTrailing = 0;
let totalQuestions = 0;

for (const file of files) {
  const html = fs.readFileSync(file, 'utf8');
  const containers = [...html.matchAll(containerRe)];
  if (containers.length === 0) continue;
  auditedLessons++;
  const lessonPosSet = new Set();

  for (const c of containers) {
    const buttons = [...c[2].matchAll(btnRe)];
    if (buttons.length < 2) continue;
    totalQuestions++;
    buttons.forEach((m, idx) => {
      if (/'\)\s*$/.test(m[2])) remainingTrailing++;
      if (/checkQuiz\s*\(\s*this\s*,\s*true\b/i.test(m[1])) {
        const letter = LETTERS[idx] || 'Other';
        posCounts[letter] = (posCounts[letter] || 0) + 1;
        if (buttons.length === 4) {
          posCounts4Opt[letter] = (posCounts4Opt[letter] || 0) + 1;
        }
        lessonPosSet.add(letter);
      }
    });
  }

  if (lessonPosSet.size === 1 && containers.length >= 4) {
    samePosLessons++;
  }
}

console.log('==================================================');
console.log('📊 BÁO CÁO KIỂM ĐỊNH HỆ THỐNG ĐO LƯỜNG QUIZ (MSA)');
console.log('==================================================');
console.log(`• Số bài học có trắc nghiệm chuẩn: ${auditedLessons}`);
console.log(`• Tổng số câu hỏi (.quiz-opts):   ${totalQuestions}`);
console.log(`• Phân bố đáp án đúng toàn cục:   A=${posCounts.A}, B=${posCounts.B}, C=${posCounts.C}, D=${posCounts.D}`);
console.log(`• Phân bố ở nhóm câu 4 lựa chọn:  A=${posCounts4Opt.A}, B=${posCounts4Opt.B}, C=${posCounts4Opt.C}, D=${posCounts4Opt.D}`);
console.log(`• Số bài bị trùng 1 chữ cái 100%: ${samePosLessons}`);
console.log(`• Số nút còn dính rác ký tự '):   ${remainingTrailing}`);
console.log('==================================================');
