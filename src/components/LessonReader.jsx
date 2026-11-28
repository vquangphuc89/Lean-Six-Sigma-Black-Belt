import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  CheckCircle2,
  Star,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  X,
  ArrowDown,
  RotateCcw,
  Clock,
  AlertCircle,
  ClipboardCheck
} from 'lucide-react';
import confetti from 'canvas-confetti';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

// Xáo trộn Fisher-Yates các phương án .quiz-btn và đánh lại nhãn A/B/C/D chống học vẹt vị trí
function shuffleQuizCardOptions(card) {
  const container = card.querySelector('.quiz-opts, .quiz-options');
  if (!container) return;
  const buttons = Array.from(container.querySelectorAll('.quiz-btn'));
  if (buttons.length < 2) return;

  for (let i = buttons.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [buttons[i], buttons[j]] = [buttons[j], buttons[i]];
  }

  buttons.forEach((btn, idx) => {
    const letter = LETTERS[idx] || String(idx + 1);
    let inner = btn.innerHTML.replace(/'\)\s*$/g, '').trim();
    inner = inner
      .replace(/^(\s*<(?:strong|b)>\s*)[A-F][\.\)]\s*(<\/(?:strong|b)>\s*)/i, `$1${letter}.$2 `)
      .replace(/^\s*[A-F][\.\)]\s+/i, `${letter}. `);
    if (!/^\s*(?:<(?:strong|b)>\s*)?[A-F][\.\)]/i.test(inner)) {
      inner = `${letter}. ${inner}`;
    }
    btn.innerHTML = inner;
    container.appendChild(btn);
  });
}

export default function LessonReader({
  lesson,
  studyData,
  onToggleComplete,
  onToggleBookmark,
  onSaveNote,
  onToggleChecklist,
  onNavigatePrev,
  onNavigateNext,
  hasPrev,
  hasNext,
  onAddStudyTime,
  onRecordQuizResult
}) {
  const [showNotes, setShowNotes] = useState(false);
  const [noteText, setNoteText] = useState('');
  const iframeRef = useRef(null);

  // Giữ tham chiếu hàm mới nhất để tránh gắn lại Iframe Bridge làm nhảy câu hỏi đang chọn
  const latestRef = useRef({
    studyData,
    onRecordQuizResult,
    onToggleComplete,
    onToggleChecklist
  });
  useEffect(() => {
    latestRef.current = {
      studyData,
      onRecordQuizResult,
      onToggleComplete,
      onToggleChecklist
    };
  }, [studyData, onRecordQuizResult, onToggleComplete, onToggleChecklist]);

  const quizRecord = studyData.quizScores ? studyData.quizScores[lesson?.id] : null;
  const isPlaybook = lesson?.lessonType === 'playbook' || (lesson?.quizCount === 0 && lesson?.checklistCount > 0);

  const scrollToQuiz = () => {
    try {
      const iframe = iframeRef.current;
      const iframeDoc = iframe?.contentDocument || iframe?.contentWindow?.document;
      if (iframeDoc) {
        const arena =
          iframeDoc.querySelector('.interactive-arena') ||
          iframeDoc.querySelector('.quiz-section') ||
          iframeDoc.querySelector('#questions-list') ||
          iframeDoc.querySelector('.quiz-card') ||
          iframeDoc.querySelector('.card');
        if (arena) {
          arena.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    } catch (e) {
      console.warn('Scroll error:', e);
    }
  };

  // Cầu nối giao tiếp 2 chiều thế hệ 2.0 (Hỗ trợ Shuffle chống học vẹt, Lưu Checklist & 3 loại Đề Tổng Ôn)
  const setupIframeBridge = useCallback(() => {
    try {
      const iframe = iframeRef.current;
      if (!iframe || !lesson) return;
      const iframeWin = iframe.contentWindow;
      const iframeDoc = iframe.contentDocument || iframeWin?.document;
      if (!iframeWin || !iframeDoc || iframeDoc.readyState === 'loading') return;

      // Ngăn khởi tạo lặp làm mất đáp án học viên đang chọn dở
      if (iframeWin.__quizBridgeLessonId === lesson.id) return;
      iframeWin.__quizBridgeLessonId = lesson.id;

      const currentStudy = latestRef.current.studyData;
      const savedQuiz = currentStudy.quizScores ? currentStudy.quizScores[lesson.id] : null;
      const savedChecklists = (currentStudy.checklists && currentStudy.checklists[lesson.id]) || {};

      // A. Đồng bộ hai chiều các ô Checkbox (Action Checklist & Playbooks)
      const checkboxes = iframeDoc.querySelectorAll(
        '.action-item input[type="checkbox"], .checklist-item input[type="checkbox"]'
      );
      checkboxes.forEach((cb, idx) => {
        cb.checked = !!savedChecklists[String(idx)];
        cb.addEventListener('change', (ev) => {
          if (latestRef.current.onToggleChecklist) {
            latestRef.current.onToggleChecklist(lesson.id, idx, ev.target.checked);
          }
        });
      });

      const handleFinalizeScore = (score, total) => {
        if (!total || total <= 0) return;
        const pct = Math.round((score / total) * 100);
        if (latestRef.current.onRecordQuizResult) {
          latestRef.current.onRecordQuizResult(lesson.id, score, total);
        }
        if (pct >= 80) {
          confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
          const isAlreadyDone = !!latestRef.current.studyData?.completedLessons?.[lesson.id];
          if (!isAlreadyDone && latestRef.current.onToggleComplete) {
            latestRef.current.onToggleComplete(lesson.id);
          }
        }
      };

      // B1. Tương thích Đề Tổng Ôn loại 1: Dynamic questionsData (VD: Performance Yield Review 30 câu)
      if (Array.isArray(iframeWin.questionsData) || typeof iframeWin.resetExam === 'function') {
        const origUpdateStats = iframeWin.updateStats;
        if (typeof origUpdateStats === 'function' && !iframeWin.__wrappedUpdateStats) {
          iframeWin.__wrappedUpdateStats = true;
          iframeWin.updateStats = function () {
            origUpdateStats.apply(this, arguments);
            try {
              const total = parseInt(iframeDoc.getElementById('stat-total')?.innerText || '0', 10);
              const answered = parseInt(iframeDoc.getElementById('stat-answered')?.innerText || '0', 10);
              const correct = parseInt(iframeDoc.getElementById('stat-correct')?.innerText || '0', 10);
              if (total > 0 && answered === total && !iframeWin.__autoRecordedDynamic) {
                iframeWin.__autoRecordedDynamic = true;
                handleFinalizeScore(correct, total);
              } else if (answered === 0) {
                iframeWin.__autoRecordedDynamic = false;
              }
            } catch (e) {}
          };
        }
        return;
      }

      // B2. Tương thích Đề Tổng Ôn loại 2: True/False có hàm submitQuiz() (VD: Breakthrough Vision Review 22 câu)
      if (typeof iframeWin.submitQuiz === 'function' && iframeDoc.querySelectorAll('.ans-btn').length > 0) {
        const origSubmitQuiz = iframeWin.submitQuiz;
        iframeWin.submitQuiz = function () {
          origSubmitQuiz.apply(this, arguments);
          try {
            const revealed = iframeDoc.querySelectorAll('.card.revealed');
            if (revealed.length > 0) {
              const correct = iframeDoc.querySelectorAll('.card.correct-answer').length;
              handleFinalizeScore(correct, revealed.length);
            }
          } catch (e) {}
        };
        return;
      }

      // B3. Tương thích Đề Tổng Ôn loại 3: True/False dùng answerQuestion() (VD: Business Principles Review 24 câu)
      if (typeof iframeWin.answerQuestion === 'function' && iframeDoc.querySelectorAll('.btn-choice').length > 0) {
        const cards = iframeDoc.querySelectorAll('.quiz-card');
        const total = cards.length;
        if (total > 0 && !iframeDoc.getElementById('mbb-tf-submit-bar')) {
          const bar = iframeDoc.createElement('div');
          bar.id = 'mbb-tf-submit-bar';
          bar.style.cssText =
            'background:linear-gradient(135deg,#022c22,#064e3b);border:2px solid #10b981;border-radius:14px;padding:22px;margin:28px 0;text-align:center;color:#fff;box-shadow:0 10px 25px rgba(0,0,0,0.25);';
          bar.innerHTML = `
            <div style="font-size:1rem;font-weight:700;color:#a7f3d0;margin-bottom:10px;">
              Sau khi hoàn thành lựa chọn TRUE / FALSE cho ${total} câu, bấm nút bên dưới để lưu điểm vào Đấu Trường &amp; Cloud:
            </div>
            <button id="mbb-tf-submit-btn" style="background:linear-gradient(135deg,#059669,#10b981);color:#fff;border:none;padding:12px 32px;border-radius:8px;font-size:1rem;font-weight:800;cursor:pointer;">
              🚀 GHI NHẬN ĐIỂM KIỂM ĐỊNH (${total} CÂU)
            </button>
          `;
          const last = cards[cards.length - 1];
          last.parentNode.insertBefore(bar, last.nextSibling);
          bar.querySelector('#mbb-tf-submit-btn').onclick = () => {
            const scoreTxt = iframeDoc.getElementById('stat-score')?.innerText || '0 / 0';
            const parts = scoreTxt.split('/').map(s => parseInt(s.trim(), 10));
            const corr = parts[0] || 0;
            const ansCount = parts[1] || 0;
            if (ansCount < total) {
              const ok = iframeWin.confirm(`Bạn mới trả lời ${ansCount}/${total} câu. Nộp và ghi nhận điểm ngay bây giờ?`);
              if (!ok) return;
            }
            handleFinalizeScore(corr, total);
            const pct = Math.round((corr / total) * 100);
            bar.innerHTML = `
              <div style="font-size:1.25rem;font-weight:800;color:${pct >= 80 ? '#6ee7b7' : '#fca5a5'};">
                ${pct >= 80 ? '🎉 ĐẠT CHUẨN SSMI' : '⚠️ CẦN ÔN LẠI'}: ${corr} / ${total} câu (${pct}%) — Đã lưu lên hệ thống!
              </div>
            `;
          };
        }
        return;
      }

      // C. Bài học chuẩn 5 Trụ cột (.quiz-card + .quiz-btn)
      const allQuizCards = iframeDoc.querySelectorAll('.quiz-card');
      const total = allQuizCards.length;
      if (total === 0) return;

      if (!iframeDoc.getElementById('quiz-exam-styles')) {
        const styleEl = iframeDoc.createElement('style');
        styleEl.id = 'quiz-exam-styles';
        styleEl.textContent = `
          .quiz-btn.selected {
            background: rgba(16, 185, 129, 0.28) !important;
            border-color: #34d399 !important;
            box-shadow: 0 0 0 2px rgba(52, 211, 153, 0.4) !important;
            color: #ffffff !important;
            font-weight: 700 !important;
          }
          .quiz-section .quiz-btn.selected {
            background: #ecfdf5 !important;
            border-color: #059669 !important;
            color: #022c22 !important;
          }
          .quiz-btn.correct-answer-hint {
            border: 2px dashed #34d399 !important;
            background: rgba(16, 185, 129, 0.14) !important;
          }
          .quiz-btn.correct-answer-hint::after {
            content: " ★ (Đáp án đúng SSMI)";
            color: #10b981;
            font-weight: 800;
            font-size: 0.8rem;
          }
          .quiz-submit-container {
            background: linear-gradient(135deg, rgba(2, 44, 34, 0.96), rgba(6, 78, 59, 0.96));
            border: 2px solid var(--emerald-vibrant, #10b981);
            border-radius: 12px;
            padding: 24px;
            margin: 32px 0 24px 0;
            text-align: center;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
          }
          .quiz-submit-btn {
            background: linear-gradient(135deg, #059669 0%, #10b981 100%);
            color: #ffffff;
            border: none;
            padding: 13px 36px;
            font-size: 1.05rem;
            font-weight: 800;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.2s ease;
            letter-spacing: 0.5px;
            box-shadow: 0 4px 14px rgba(16, 185, 129, 0.4);
            font-family: inherit;
          }
          .quiz-submit-btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 6px 20px rgba(16, 185, 129, 0.6);
          }
          .quiz-retake-btn {
            background: rgba(16, 185, 129, 0.15);
            color: #6ee7b7;
            border: 1px solid #10b981;
            padding: 10px 24px;
            font-size: 0.92rem;
            font-weight: 700;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.2s;
            font-family: inherit;
            margin-top: 14px;
          }
          .quiz-retake-btn:hover {
            background: rgba(16, 185, 129, 0.3);
            color: #ffffff;
          }
        `;
        iframeDoc.head.appendChild(styleEl);
      }

      let submitBox = iframeDoc.getElementById('quiz-submit-container');
      if (!submitBox) {
        submitBox = iframeDoc.createElement('div');
        submitBox.id = 'quiz-submit-container';
        submitBox.className = 'quiz-submit-container';
        const lastCard = allQuizCards[allQuizCards.length - 1];
        lastCard.parentNode.insertBefore(submitBox, lastCard.nextSibling);
      }

      const renderResultView = (score, totalCount, percentage) => {
        const isPassed = percentage >= 80;
        submitBox.innerHTML = `
          <div style="border-radius: 12px; padding: 20px; background: ${isPassed ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.18)'}; border: 1px solid ${isPassed ? '#10b981' : '#ef4444'}; text-align: center;">
            <div style="font-size: 1.35rem; font-weight: 800; color: ${isPassed ? '#6ee7b7' : '#fca5a5'}; margin-bottom: 6px;">
              ${isPassed ? '🎉 HOÀN THÀNH ĐẠT CHUẨN SSMI (≥ 80%)' : '⚠️ CẦN ÔN LUYỆN LẠI (< 80%)'}
            </div>
            <div style="font-size: 1.1rem; font-weight: 700; color: #ffffff; margin-bottom: 8px;">
              Kết quả: <span style="color: ${isPassed ? '#34d399' : '#f87171'}; font-size: 1.35rem;">${score} / ${totalCount} câu (${percentage}%)</span>
            </div>
            <p style="color: ${isPassed ? '#a7f3d0' : '#fecaca'}; font-size: 0.88rem; margin: 0 auto 16px auto; max-width: 620px; line-height: 1.5;">
              ${isPassed
                ? 'Xuất sắc! Bạn đã vượt chuẩn ≥ 80% của phân cấp Master Black Belt. Kết quả đã được đồng bộ lên Đấu Trường Luyện Đề & Cloud!'
                : 'Điểm số dưới 80%. Hãy đọc kỹ phân tích Master Black Belt ở từng câu phía trên rồi bấm Làm Lại (thứ tự A/B/C/D sẽ được trộn mới để kiểm tra thực lực).'
              }
            </p>
            <button id="btn-quiz-retake" class="quiz-retake-btn">
              🔄 Làm Lại Bài Thi (Trộn Đảo Đáp Án Mới)
            </button>
          </div>
        `;
        const retakeBtn = submitBox.querySelector('#btn-quiz-retake');
        if (retakeBtn) {
          retakeBtn.onclick = resetExam;
        }
      };

      const resetExam = () => {
        iframeWin.__examSubmitted = false;
        allQuizCards.forEach(card => {
          delete card._selectedData;
          const buttons = card.querySelectorAll('.quiz-btn');
          buttons.forEach(b => {
            b.disabled = false;
            b.classList.remove('selected', 'correct', 'wrong', 'correct-answer-hint');
          });
          shuffleQuizCardOptions(card);
          const fbs = card.querySelectorAll('.quiz-fb');
          fbs.forEach(fb => {
            fb.className = 'quiz-fb';
            fb.innerHTML = '';
          });
        });
        renderSubmitBar();
        const firstCard = allQuizCards[0];
        if (firstCard) {
          firstCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      };

      const submitExam = () => {
        const answered = Array.from(allQuizCards).filter(c => c._selectedData).length;
        if (answered < total) {
          const confirmSubmit = iframeWin.confirm(
            `Bạn mới chọn ${answered}/${total} câu hỏi. Bạn có chắc chắn muốn nộp bài thi ngay bây giờ không?`
          );
          if (!confirmSubmit) return;
        }

        iframeWin.__examSubmitted = true;
        let score = 0;

        allQuizCards.forEach(card => {
          const buttons = card.querySelectorAll('.quiz-btn');
          buttons.forEach(b => { b.disabled = true; });

          if (card._selectedData) {
            const { btn, isCorrect, feedbackId, explanationEn, explanationVi } = card._selectedData;
            const feedbackEl = iframeDoc.getElementById(feedbackId) || card.querySelector('.quiz-fb');

            if (isCorrect) {
              score++;
              btn.classList.add('correct');
              if (feedbackEl) {
                feedbackEl.className = 'quiz-fb show success';
                feedbackEl.innerHTML =
                  '<strong>✅ Chính xác! (Master Black Belt Analysis):</strong><br>' +
                  explanationEn +
                  '<br><em style="color:#a7f3d0; display:block; margin-top:4px;">' +
                  explanationVi +
                  '</em>';
              }
            } else {
              btn.classList.add('wrong');
              const correctBtn = card.querySelector('.quiz-btn[onclick*="true"]');
              if (correctBtn && correctBtn !== btn) {
                correctBtn.classList.add('correct-answer-hint');
              }
              if (feedbackEl) {
                feedbackEl.className = 'quiz-fb show error';
                feedbackEl.innerHTML =
                  '<strong>❌ Chưa tối ưu (Common Trap):</strong><br>' +
                  explanationEn +
                  '<br><em style="color:#fecaca; display:block; margin-top:4px;">' +
                  explanationVi +
                  '</em>';
              }
            }
          } else {
            const correctBtn = card.querySelector('.quiz-btn[onclick*="true"]');
            if (correctBtn) correctBtn.classList.add('correct-answer-hint');
            const firstFb = card.querySelector('.quiz-fb');
            if (firstFb) {
              firstFb.className = 'quiz-fb show error';
              firstFb.innerHTML = '<strong>⚠️ Chưa chọn đáp án:</strong> Vui lòng xem đáp án đúng được đánh dấu phía trên.';
            }
          }
        });

        const percentage = Math.round((score / total) * 100);
        renderResultView(score, total, percentage);
        handleFinalizeScore(score, total);
      };

      const renderSubmitBar = () => {
        const answered = Array.from(allQuizCards).filter(c => c._selectedData).length;
        submitBox.innerHTML = `
          <div style="font-size: 0.95rem; color: #a7f3d0; margin-bottom: 12px; font-weight: 600;">
            Tiến độ làm bài: <strong style="color: #ffffff; font-size: 1.15rem;">${answered} / ${total}</strong> câu đã chọn (Thứ tự A/B/C/D đã trộn ngẫu nhiên)
          </div>
          <button id="btn-quiz-submit-exam" class="quiz-submit-btn">
            🚀 NỘP BÀI (SUBMIT EXAM)
          </button>
          <div style="color: #6ee7b7; font-size: 0.78rem; margin-top: 10px; font-style: italic;">
            Chỉ sau khi nhấn Nộp bài, hệ thống mới khóa lựa chọn, chấm điểm và mở giải thích song ngữ Master Black Belt.
          </div>
        `;
        const submitBtn = submitBox.querySelector('#btn-quiz-submit-exam');
        if (submitBtn) {
          submitBtn.onclick = submitExam;
        }
      };

      if (savedQuiz) {
        iframeWin.__examSubmitted = true;
        allQuizCards.forEach(card => {
          const buttons = card.querySelectorAll('.quiz-btn');
          buttons.forEach(b => { b.disabled = true; });
          const correctBtn = card.querySelector('.quiz-btn[onclick*="true"]');
          if (correctBtn) {
            correctBtn.classList.add('correct');
          }
          const fb = card.querySelector('.quiz-fb');
          if (fb) {
            fb.className = 'quiz-fb show success';
            fb.innerHTML =
              '<strong>✅ Đáp án chuẩn (Master Black Belt Standard):</strong><br>Kết quả bài thi đã được ghi nhận trên hệ thống. Bấm "Làm Lại Bài Thi" bên dưới nếu muốn thử sức lại với thứ tự đáp án trộn mới.';
          }
        });
        renderResultView(savedQuiz.score, savedQuiz.total, savedQuiz.percentage);
      } else {
        // Trộn ngẫu nhiên các phương án A/B/C/D ngay khi mở bài thi mới
        allQuizCards.forEach(card => shuffleQuizCardOptions(card));
        renderSubmitBar();
      }

      iframeWin.checkQuiz = function (btn, isCorrect, feedbackId, explanationEn, explanationVi) {
        if (iframeWin.__examSubmitted) return;
        const card = btn.closest('.quiz-card');
        if (!card) return;

        card.querySelectorAll('.quiz-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');

        card._selectedData = {
          btn,
          isCorrect,
          feedbackId,
          explanationEn,
          explanationVi
        };

        renderSubmitBar();
      };
    } catch (err) {
      console.warn('Iframe bridge error:', err);
    }
  }, [lesson]);

  useEffect(() => {
    if (lesson) {
      setNoteText(studyData.notes[lesson.id] || '');
    }
  }, [lesson, studyData.notes]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (onAddStudyTime) onAddStudyTime(10);
    }, 10000);
    return () => clearInterval(timer);
  }, [lesson, onAddStudyTime]);

  useEffect(() => {
    const t1 = setTimeout(setupIframeBridge, 450);
    const t2 = setTimeout(setupIframeBridge, 1100);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [lesson?.id, setupIframeBridge]);

  if (!lesson) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-secondary)' }}>
        <p>Vui lòng chọn một bài học từ danh mục bên trái.</p>
      </div>
    );
  }

  const isCompleted = !!studyData.completedLessons[lesson.id];
  const isBookmarked = !!studyData.bookmarkedLessons[lesson.id];
  const checkedItemsCount = Object.keys((studyData.checklists && studyData.checklists[lesson.id]) || {}).length;

  const handleToggleComplete = () => {
    onToggleComplete(lesson.id);
    if (!isCompleted) {
      confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
    }
  };

  const handleNoteChange = (e) => {
    const val = e.target.value;
    setNoteText(val);
    onSaveNote(lesson.id, val);
  };

  const cleanTitleDecoded = (lesson.cleanTitle || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

  return (
    <div className="reader-container">
      <div className="reader-header">
        <div className="reader-title-box">
          <div className="reader-breadcrumb">
            {lesson.moduleName} &bull; {lesson.subtopicName}
          </div>
          <h2 className="reader-title">
            {cleanTitleDecoded}
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {isPlaybook ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                padding: '4px 10px',
                borderRadius: '8px',
                fontSize: '0.78rem',
                fontWeight: '700',
                color: 'var(--emerald-mint)'
              }}
            >
              <ClipboardCheck size={14} color="var(--emerald-vibrant)" />
              <span>Playbook ({checkedItemsCount}/{lesson.checklistCount || 0} mục)</span>
            </div>
          ) : (
            <>
              {!quizRecord && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    background: 'rgba(245, 158, 11, 0.15)',
                    border: '1px solid rgba(245, 158, 11, 0.5)',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    color: '#fbbf24'
                  }}
                >
                  <Clock size={13} color="#fbbf24" />
                  <span>Chưa nộp bài</span>
                </div>
              )}

              {quizRecord && quizRecord.percentage >= 80 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    background: 'rgba(16, 185, 129, 0.15)',
                    border: '1px solid var(--emerald-vibrant)',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    fontSize: '0.78rem',
                    fontWeight: '800',
                    color: 'var(--emerald-mint)'
                  }}
                >
                  <CheckCircle2 size={13} color="var(--emerald-vibrant)" />
                  <span>Hoàn thành ({quizRecord.percentage}%)</span>
                </div>
              )}

              {quizRecord && quizRecord.percentage < 80 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    background: 'rgba(239, 68, 68, 0.15)',
                    border: '1px solid #ef4444',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    fontSize: '0.78rem',
                    fontWeight: '800',
                    color: '#fca5a5'
                  }}
                >
                  <AlertCircle size={13} color="#f87171" />
                  <span>Cần ôn lại ({quizRecord.percentage}%)</span>
                </div>
              )}
            </>
          )}

          <button
            className={`btn ${isCompleted ? 'btn-primary' : 'btn-outline'}`}
            onClick={handleToggleComplete}
            title={isCompleted ? 'Đã hoàn thành bài học' : 'Đánh dấu đã hoàn thành'}
            style={{ fontSize: '0.84rem', padding: '7px 14px' }}
          >
            <CheckCircle2 size={16} />
            {isCompleted ? 'Đã Hoàn Thành' : 'Chưa Hoàn Thành'}
          </button>

          <button
            className="btn-icon"
            onClick={() => onToggleBookmark(lesson.id)}
            title={isBookmarked ? 'Bỏ lưu bài học' : 'Lưu bài học để ôn tập'}
            style={{ color: isBookmarked ? 'var(--gold)' : 'inherit' }}
          >
            <Star size={18} fill={isBookmarked ? 'var(--gold)' : 'none'} />
          </button>

          <button
            className={`btn-icon ${showNotes ? 'active' : ''}`}
            onClick={() => setShowNotes(!showNotes)}
            title="Mở sổ tay ghi chú riêng cho bài này"
            style={{ position: 'relative' }}
          >
            <FileText size={18} />
            {noteText.trim() && (
              <span style={{
                position: 'absolute',
                top: '6px',
                right: '6px',
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background: 'var(--emerald-vibrant)'
              }} />
            )}
          </button>

          <a
            href={lesson.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-icon"
            title="Mở bài học trong tab mới độc lập"
          >
            <ExternalLink size={17} />
          </a>

          <div style={{ width: '1px', height: '24px', background: 'var(--border-color)', margin: '0 4px' }} />

          <button
            className="btn-icon"
            disabled={!hasPrev}
            onClick={onNavigatePrev}
            title="Bài học trước"
            style={{ opacity: hasPrev ? 1 : 0.4, cursor: hasPrev ? 'pointer' : 'not-allowed' }}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="btn-icon"
            disabled={!hasNext}
            onClick={onNavigateNext}
            title="Bài học kế tiếp"
            style={{ opacity: hasNext ? 1 : 0.4, cursor: hasNext ? 'pointer' : 'not-allowed' }}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Thanh trạng thái thông minh phân biệt Bài Học / Đề Tổng Ôn / Playbook */}
      <div style={{
        background: isPlaybook
          ? 'linear-gradient(90deg, rgba(16, 185, 129, 0.14) 0%, rgba(2, 44, 34, 0.35) 100%)'
          : !quizRecord
            ? 'linear-gradient(90deg, rgba(245, 158, 11, 0.15) 0%, rgba(2, 44, 34, 0.3) 100%)'
            : (quizRecord.percentage >= 80
                ? 'linear-gradient(90deg, rgba(16, 185, 129, 0.18) 0%, rgba(2, 44, 34, 0.4) 100%)'
                : 'linear-gradient(90deg, rgba(239, 68, 68, 0.18) 0%, rgba(2, 44, 34, 0.4) 100%)'),
        borderBottom: `1px solid ${isPlaybook ? 'rgba(52, 211, 153, 0.3)' : (!quizRecord ? 'rgba(245, 158, 11, 0.35)' : (quizRecord.percentage >= 80 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'))}`,
        padding: '9px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        fontSize: '0.83rem'
      }}>
        {isPlaybook ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ClipboardCheck size={16} color="var(--emerald-vibrant)" />
            <span>
              <strong style={{ color: 'var(--emerald-mint)' }}>📋 Biểu Mẫu Thực Chiến (Actionable Playbook):</strong>
              <span style={{ color: 'var(--text-secondary)', marginLeft: '6px' }}>
                Các ô đánh dấu kiểm tra (Checklist) bạn tick trong tài liệu được tự động lưu bền vững ({checkedItemsCount}/{lesson.checklistCount || 0} mục đã hoàn tất).
              </span>
            </span>
          </div>
        ) : (
          <>
            {!quizRecord && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Clock size={16} color="#fbbf24" />
                  <span>
                    <strong style={{ color: '#fbbf24' }}>⏳ Chưa nộp bài:</strong>
                    <span style={{ color: 'var(--text-secondary)', marginLeft: '6px' }}>
                      Có {lesson.quizCount || 8} câu trắc nghiệm (thứ tự đáp án được trộn tự động).{lesson.checklistCount > 0 ? ` Checklist thực thi: ${checkedItemsCount}/${lesson.checklistCount} mục.` : ''}
                    </span>
                  </span>
                </div>

                <button
                  onClick={scrollToQuiz}
                  style={{
                    background: 'rgba(245, 158, 11, 0.15)',
                    border: '1px solid rgba(245, 158, 11, 0.6)',
                    color: '#fbbf24',
                    padding: '5px 14px',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  <ArrowDown size={13} /> Làm Bài Trắc Nghiệm
                </button>
              </>
            )}

            {quizRecord && quizRecord.percentage >= 80 && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <CheckCircle2 size={16} color="var(--emerald-vibrant)" />
                  <span>
                    <strong style={{ color: 'var(--emerald-mint)' }}>
                      ✅ Hoàn thành: {quizRecord.score}/{quizRecord.total} câu ({quizRecord.percentage}%)
                    </strong>
                    <span style={{ color: 'var(--text-secondary)', marginLeft: '6px' }}>
                      &bull; Đạt chuẩn SSMI (&ge; 80%){lesson.checklistCount > 0 ? ` • Checklist: ${checkedItemsCount}/${lesson.checklistCount}` : ''}
                    </span>
                  </span>
                </div>

                <button
                  onClick={scrollToQuiz}
                  style={{
                    background: 'transparent',
                    border: '1px solid var(--emerald-vibrant)',
                    color: 'var(--emerald-mint)',
                    padding: '5px 12px',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <RotateCcw size={13} /> Xem Lại / Thi Lại (Đảo Đề)
                </button>
              </>
            )}

            {quizRecord && quizRecord.percentage < 80 && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertCircle size={16} color="#f87171" />
                  <span>
                    <strong style={{ color: '#fca5a5' }}>
                      ⚠️ Cần ôn lại: {quizRecord.score}/{quizRecord.total} câu ({quizRecord.percentage}%)
                    </strong>
                    <span style={{ color: 'var(--text-secondary)', marginLeft: '6px' }}>
                      &bull; Dưới chuẩn 80%. Hãy đọc giải thích MBB và thi lại với bộ phương án đảo mới.
                    </span>
                  </span>
                </div>

                <button
                  onClick={scrollToQuiz}
                  style={{
                    background: 'rgba(239, 68, 68, 0.15)',
                    border: '1px solid #ef4444',
                    color: '#fca5a5',
                    padding: '5px 14px',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <RotateCcw size={13} /> Làm Lại Đề Thi
                </button>
              </>
            )}
          </>
        )}
      </div>

      <div className="reader-body-wrapper">
        <iframe
          ref={iframeRef}
          src={lesson.url}
          title={cleanTitleDecoded}
          className="reader-frame"
          onLoad={setupIframeBridge}
        />

        {showNotes && (
          <aside className="notes-drawer">
            <div className="notes-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={18} color="var(--emerald-mint)" />
                <span style={{ fontWeight: '700', fontSize: '0.95rem' }}>Sổ Tay Cá Nhân</span>
              </div>
              <button className="btn-icon" onClick={() => setShowNotes(false)}>
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '12px 20px', background: 'rgba(2, 44, 34, 0.4)', fontSize: '0.78rem', color: 'var(--emerald-mint)' }}>
              💡 Ghi lại suy nghĩ, công thức tính toán hoặc ý tưởng áp dụng dự án DMAIC tại doanh nghiệp. Dữ liệu được lưu tự động!
            </div>

            <textarea
              className="notes-editor"
              placeholder="Nhập ghi chú cho bài học này tại đây..."
              value={noteText}
              onChange={handleNoteChange}
            />

            <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              <span>{noteText.trim() ? `${noteText.trim().split(/\s+/).length} từ` : 'Trống'}</span>
              <span>Đã lưu vào bộ nhớ &amp; Cloud</span>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
