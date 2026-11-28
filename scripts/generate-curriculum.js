import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const sourcesDir = path.join(rootDir, 'sources');
const publicSourcesDir = path.join(rootDir, 'public', 'sources');
const outputDataDir = path.join(rootDir, 'src', 'data');

console.log('🔄 Bắt đầu phân tích kho học liệu từ:', sourcesDir);

if (!fs.existsSync(sourcesDir)) {
  console.error('❌ Không tìm thấy thư mục sources!');
  process.exit(1);
}

if (!fs.existsSync(outputDataDir)) {
  fs.mkdirSync(outputDataDir, { recursive: true });
}

// Đồng bộ sạch 1:1 từ sources -> public/sources
console.log('📦 Đang đồng bộ các tệp bài học vào public/sources/...');
if (fs.existsSync(publicSourcesDir)) {
  fs.rmSync(publicSourcesDir, { recursive: true, force: true });
}
fs.mkdirSync(publicSourcesDir, { recursive: true });
fs.cpSync(sourcesDir, publicSourcesDir, { recursive: true });
console.log('✅ Đã đồng bộ tài nguyên tĩnh thành công.');

function toStableSlug(modName, subName, fileRel) {
  const raw = `${modName}__${subName}__${fileRel}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\.html$/i, '')
    .replace(/_done$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `lss-${raw}`;
}

function decodeHtmlEntities(str) {
  return (str || '')
    .replace(/&bull;/gi, '•')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&minus;/gi, '−')
    .replace(/&times;/gi, '×')
    .replace(/&divide;/gi, '÷')
    .replace(/&plusmn;/gi, '±')
    .replace(/&radic;/gi, '√')
    .replace(/&asymp;/gi, '≈')
    .replace(/&ne;/gi, '≠')
    .replace(/&infin;/gi, '∞')
    .replace(/&rarr;/gi, '→')
    .replace(/&larr;/gi, '←')
    .replace(/&harr;/gi, '↔')
    .replace(/&le;/gi, '≤')
    .replace(/&ge;/gi, '≥')
    .replace(/&sigma;/g, 'σ')
    .replace(/&Sigma;/g, 'Σ')
    .replace(/&mu;/gi, 'μ')
    .replace(/&alpha;/gi, 'α')
    .replace(/&beta;/gi, 'β')
    .replace(/&lambda;/gi, 'λ')
    .replace(/&Delta;/g, 'Δ')
    .replace(/&delta;/g, 'δ')
    .replace(/&Phi;/g, 'Φ')
    .replace(/&deg;/gi, '°')
    .replace(/&rsquo;|&lsquo;/gi, '’')
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTagsPreserveLines(html) {
  const withoutHints = (html || '')
    .replace(/<div[^>]*class=["'][^"']*hint[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<span[^>]*class=["'][^"']*fc-num[^"']*["'][^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<span[^>]*class=["'][^"']*\bvi\b[^"']*["'][^>]*>/gi, ' — ');
  const withBreaks = withoutHints
    .replace(/<br\s*\/?>/gi, ' — ')
    .replace(/<\/(?:div|p|span)>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(withBreaks)
    .replace(/(?:\s*—\s*)+/g, ' — ')
    .replace(/^—\s*|\s*—$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractFlashcardsFromHtml(htmlContent, lessonMeta) {
  const results = [];
  const parts = htmlContent.split(/<div\s+class=["']flashcard["'][^>]*>/i).slice(1);
  parts.forEach((chunk, idx) => {
    // Bound chunk before next flashcard or end of section
    const bounded = chunk.split(/<\/section>/i)[0];
    const frontMatch = bounded.match(/<div\s+class=["'](?:flashcard-front|fc-front|front)["'][^>]*>([\s\S]*?)<\/div>\s*(?:<div\s+class=["'](?:hint|flashcard-back|fc-back|back)|<\/div>)/i)
      || bounded.match(/<div\s+class=["'](?:flashcard-front|fc-front|front)["'][^>]*>([\s\S]*?)<\/div>/i);
    const backMatch = bounded.match(/<div\s+class=["'](?:flashcard-back|fc-back|back)["'][^>]*>([\s\S]*?)<\/div>\s*(?:<\/div>)/i)
      || bounded.match(/<div\s+class=["'](?:flashcard-back|fc-back|back)["'][^>]*>([\s\S]*?)<\/div>/i);

    if (frontMatch && backMatch) {
      // Capture full inner HTML of front/back with balanced nested divs up to 1 level
      const frontBlockMatch = bounded.match(/<div\s+class=["'](?:flashcard-front|fc-front|front)["'][^>]*>((?:(?!<div\s+class=["'](?:flashcard-back|fc-back|back)["'])[\s\S])*)/i);
      const backBlockMatch = bounded.match(/<div\s+class=["'](?:flashcard-back|fc-back|back)["'][^>]*>([\s\S]*?)(?:<\/div>\s*<\/div>|<\/div>\s*$)/i);

      const frontText = stripTagsPreserveLines(frontBlockMatch ? frontBlockMatch[1] : frontMatch[1]);
      const backText = stripTagsPreserveLines(backBlockMatch ? backBlockMatch[1] : backMatch[1]);

      if (frontText && backText && frontText.length < 240 && backText.length < 600) {
        results.push({
          id: `${lessonMeta.id}__fc-${idx + 1}`,
          lessonId: lessonMeta.id,
          moduleCode: lessonMeta.moduleName.substring(0, 2),
          moduleName: lessonMeta.moduleName,
          subtopicName: lessonMeta.subtopicName,
          lessonTitle: lessonMeta.cleanTitle,
          front: frontText,
          back: backText
        });
      }
    }
  });
  return results;
}

// Hàm trích xuất metadata từ nội dung HTML
function extractHtmlMetadata(htmlContent, fallbackTitle, fileName, isPlaybookDir = false) {
  let title = fallbackTitle;
  let titleEn = '';
  let description = '';
  let quizCount = 0;
  let flashcardCount = 0;
  let checklistCount = 0;
  let lessonType = 'lesson'; // 'lesson' | 'playbook' | 'review'

  if (isPlaybookDir || /playbook|template/i.test(fileName)) {
    lessonType = 'playbook';
  } else if (/^quiz\s*-|review\.html$/i.test(fileName)) {
    lessonType = 'review';
  }

  // Title tag
  const titleMatch = htmlContent.match(/<title>([^<]+)<\/title>/i);
  if (titleMatch) {
    title = titleMatch[1].replace(/—.*$/i, '').replace(/\|.*$/i, '').trim();
  }

  // Hero title En / Sub En
  const heroEnMatch = htmlContent.match(/<div class="(?:hero-title-en|sub-en)">([^<]+)<\/div>/i);
  if (heroEnMatch) {
    titleEn = heroEnMatch[1].trim();
  }

  // Hero desc
  const heroDescMatch = htmlContent.match(/<p class="(?:hero-desc|desc)">([\s\S]*?)<\/p>/i);
  if (heroDescMatch) {
    description = decodeHtmlEntities(heroDescMatch[1].replace(/<[^>]+>/g, ' '));
  }

  // Quizzes count (handle standard .quiz-card, dynamic questionsData array, or .card[data-selected]/ans-btn)
  const qDataMatches = htmlContent.match(/\{\s*id:\s*\d+\s*,[\s\S]*?options:\s*\[/g);
  const quizCards = htmlContent.match(/class=["'][^"']*quiz-card[^"']*["']/gi);
  const tfCards = htmlContent.match(/class=["']ans-btn\s+ans-true["']/gi);

  if (qDataMatches && qDataMatches.length > 1) {
    quizCount = qDataMatches.length;
  } else if (quizCards && quizCards.length > 0) {
    quizCount = quizCards.length;
  } else if (tfCards && tfCards.length > 0) {
    quizCount = tfCards.length;
  }

  // Flashcards count
  const flashcards = htmlContent.match(/class=["']flashcard["']/gi);
  if (flashcards) flashcardCount = flashcards.length;

  // Checklist count
  const checklist = htmlContent.match(/class=["'](?:action-item|checklist-item)["']/gi);
  if (checklist) checklistCount = checklist.length;

  // Ước tính thời lượng đọc (phút)
  const plainText = htmlContent.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  const words = plainText.trim().split(/\s+/).length;
  const readTimeMin = Math.max(3, Math.round(words / 200));

  return {
    title: decodeHtmlEntities(title),
    titleEn: decodeHtmlEntities(titleEn),
    description,
    quizCount,
    flashcardCount,
    checklistCount,
    readTimeMin,
    lessonType
  };
}

const moduleDirs = fs.readdirSync(sourcesDir, { withFileTypes: true })
  .filter(d => d.isDirectory())
  .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

let globalLessonIndex = 0;
let legacyStandardIndex = 0;
const modulesData = [];
const allFlashcards = [];

for (const mod of moduleDirs) {
  const modPath = path.join(sourcesDir, mod.name);
  const entries = fs.readdirSync(modPath, { withFileTypes: true });

  const subtopicDirs = entries
    .filter(d => d.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const moduleLevelHtmlFiles = entries
    .filter(f => f.isFile() && f.name.endsWith('.html'))
    .map(f => f.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const subtopicsData = [];

  for (const sub of subtopicDirs) {
    const subPath = path.join(modPath, sub.name);
    const subEntries = fs.readdirSync(subPath, { withFileTypes: true });

    const directFiles = subEntries
      .filter(f => f.isFile() && f.name.endsWith('.html'))
      .map(f => ({ fileName: f.name, relFromSub: f.name, isPlaybookDir: false }))
      .sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));

    // Support nested Playbooks & Templates directories inside a Subtopic
    const nestedDirs = subEntries
      .filter(d => d.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    const nestedFiles = [];
    for (const nd of nestedDirs) {
      const ndPath = path.join(subPath, nd.name);
      const htmls = fs.readdirSync(ndPath)
        .filter(f => f.endsWith('.html'))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      for (const hf of htmls) {
        nestedFiles.push({
          fileName: hf,
          relFromSub: `${nd.name}/${hf}`,
          nestedFolder: nd.name,
          isPlaybookDir: /playbook|template/i.test(nd.name)
        });
      }
    }

    const combinedFiles = [...directFiles, ...nestedFiles];
    const lessonsData = [];
    let localLessonIndex = 0;
    let playbookIndex = 0;

    for (const item of combinedFiles) {
      globalLessonIndex++;
      const isDirectStandard = !item.nestedFolder;
      let legacyId = null;
      if (isDirectStandard) {
        legacyStandardIndex++;
        legacyId = `lss-${legacyStandardIndex}`;
      }

      const filePath = path.join(subPath, ...item.relFromSub.split('/'));
      const encodedRel = item.relFromSub.split('/').map(encodeURIComponent).join('/');
      const relativeUrl = `/sources/${encodeURIComponent(mod.name)}/${encodeURIComponent(sub.name)}/${encodedRel}`;

      let htmlContent = '';
      try {
        htmlContent = fs.readFileSync(filePath, 'utf-8');
      } catch (err) {
        console.warn('Cảnh báo: Không thể đọc file', filePath);
      }

      const cleanFileName = item.fileName.replace(/\.html$/i, '').replace(/_Done$/i, '');
      const meta = extractHtmlMetadata(htmlContent, cleanFileName, item.fileName, item.isPlaybookDir);
      let rawTitle = (meta.title || cleanFileName).replace(/^bài\s*\d+:\s*/i, '').trim();

      let localizedTitle;
      let currentLocalOrder;
      if (meta.lessonType === 'playbook') {
        playbookIndex++;
        currentLocalOrder = localLessonIndex + playbookIndex;
        localizedTitle = `Playbook ${String(playbookIndex).padStart(2, '0')}: ${rawTitle}`;
      } else if (meta.lessonType === 'review') {
        localLessonIndex++;
        currentLocalOrder = localLessonIndex;
        localizedTitle = `Đề Tổng Ôn: ${rawTitle.replace(/^đánh giá tổng hợp:\s*/i, '')}`;
      } else {
        localLessonIndex++;
        currentLocalOrder = localLessonIndex;
        const paddedIndex = String(localLessonIndex).padStart(2, '0');
        localizedTitle = `Bài ${paddedIndex}: ${rawTitle}`;
      }

      const stableId = toStableSlug(mod.name, sub.name, item.relFromSub);
      const lessonRecord = {
        id: stableId,
        legacyId,
        lessonType: meta.lessonType,
        order: globalLessonIndex,
        localOrder: currentLocalOrder,
        file: item.fileName,
        cleanTitle: localizedTitle,
        rawTitle,
        titleEn: meta.titleEn,
        description: meta.description,
        quizCount: meta.quizCount,
        flashcardCount: meta.flashcardCount,
        checklistCount: meta.checklistCount,
        readTimeMin: meta.readTimeMin,
        url: relativeUrl,
        moduleName: mod.name,
        subtopicName: sub.name
      };

      lessonsData.push(lessonRecord);

      const cards = extractFlashcardsFromHtml(htmlContent, lessonRecord);
      allFlashcards.push(...cards);
    }

    subtopicsData.push({
      id: `sub-${mod.name.substring(0, 2)}-${sub.name.substring(0, 2)}`,
      name: sub.name,
      cleanName: sub.name.replace(/^\d+\.\s*/, ''),
      lessonsCount: lessonsData.length,
      lessons: lessonsData
    });
  }

  // Index module-level Review Quizzes (e.g., sources/02. Breakthrough Vision/Quiz - ...html)
  if (moduleLevelHtmlFiles.length > 0) {
    const reviewLessons = [];
    moduleLevelHtmlFiles.forEach((fileName, idx) => {
      globalLessonIndex++;
      const filePath = path.join(modPath, fileName);
      const relativeUrl = `/sources/${encodeURIComponent(mod.name)}/${encodeURIComponent(fileName)}`;
      let htmlContent = '';
      try {
        htmlContent = fs.readFileSync(filePath, 'utf-8');
      } catch (err) {
        console.warn('Cảnh báo: Không thể đọc file', filePath);
      }
      const cleanFileName = fileName.replace(/\.html$/i, '');
      const meta = extractHtmlMetadata(htmlContent, cleanFileName, fileName, false);
      const rawTitle = (meta.title || cleanFileName).replace(/^đánh giá tổng hợp:\s*/i, '').trim();
      const stableId = toStableSlug(mod.name, '99-module-review', fileName);

      reviewLessons.push({
        id: stableId,
        legacyId: null,
        lessonType: 'review',
        order: globalLessonIndex,
        localOrder: idx + 1,
        file: fileName,
        cleanTitle: `Đề Kiểm Định Phân Hệ: ${rawTitle}`,
        rawTitle,
        titleEn: meta.titleEn,
        description: meta.description,
        quizCount: meta.quizCount,
        flashcardCount: meta.flashcardCount,
        checklistCount: meta.checklistCount,
        readTimeMin: meta.readTimeMin,
        url: relativeUrl,
        moduleName: mod.name,
        subtopicName: 'Tổng Ôn Phân Hệ'
      });
    });

    subtopicsData.push({
      id: `sub-${mod.name.substring(0, 2)}-review`,
      name: '99. Tổng Ôn & Kiểm Định Phân Hệ',
      cleanName: 'Tổng Ôn & Kiểm Định Phân Hệ',
      lessonsCount: reviewLessons.length,
      lessons: reviewLessons
    });
  }

  const modLessonCount = subtopicsData.reduce((acc, s) => acc + s.lessonsCount, 0);

  modulesData.push({
    id: `mod-${mod.name.substring(0, 2)}`,
    name: mod.name,
    cleanName: mod.name.replace(/^\d+\.\s*/, ''),
    subtopicsCount: subtopicsData.length,
    lessonsCount: modLessonCount,
    subtopics: subtopicsData
  });
}

const curriculum = {
  version: '2.0.0',
  generatedAt: new Date().toISOString(),
  totalModules: modulesData.length,
  totalSubtopics: modulesData.reduce((acc, m) => acc + m.subtopicsCount, 0),
  totalLessons: globalLessonIndex,
  totalFlashcards: allFlashcards.length,
  modules: modulesData
};

const outputPath = path.join(outputDataDir, 'curriculum.json');
fs.writeFileSync(outputPath, JSON.stringify(curriculum, null, 2), 'utf-8');

const flashcardsOutput = {
  version: '2.0.0',
  generatedAt: curriculum.generatedAt,
  totalCards: allFlashcards.length,
  cards: allFlashcards
};
const flashcardsPath = path.join(outputDataDir, 'flashcards.json');
fs.writeFileSync(flashcardsPath, JSON.stringify(flashcardsOutput, null, 2), 'utf-8');

console.log('==================================================');
console.log('🎉 Tạo chỉ mục Master Black Belt v2.0 thành công!');
console.log(`📚 Tổng số Phân hệ (Modules):     ${curriculum.totalModules}`);
console.log(`📑 Tổng số Chuyên đề (Subtopics):  ${curriculum.totalSubtopics}`);
console.log(`📖 Tổng số Học liệu (Lessons+):    ${curriculum.totalLessons}`);
console.log(`🎴 Tổng số Thẻ Flashcards trích xuất: ${allFlashcards.length}`);
console.log(`💾 Đã lưu tại: ${outputPath}`);
console.log('==================================================');
