import React, { useState, useMemo } from 'react';
import flashcardsData from '../data/flashcards.json';
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  PlayCircle,
  Search,
  Layers,
  RotateCw,
  Award,
  Briefcase,
  BookOpen,
  Sparkles,
  Check,
  Shuffle,
  Download
} from 'lucide-react';

export default function PracticeArena({
  curriculum,
  studyData,
  onSelectLesson,
  onRecordFlashcard,
  onSaveWorkbook
}) {
  const [arenaTab, setArenaTab] = useState('exams'); // 'exams' | 'flashcards' | 'workbook'

  // --- TAB 1: SCENARIO EXAMS STATE ---
  const [selectedModule, setSelectedModule] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unsubmitted' | 'passed' | 'review'
  const [searchTerm, setSearchTerm] = useState('');

  // --- TAB 2: SPACED REPETITION FLASHCARDS STATE ---
  const [fcModule, setFcModule] = useState('all');
  const [fcStatusFilter, setFcStatusFilter] = useState('due'); // 'due' | 'all' | 'mastered'
  const [fcIndex, setFcIndex] = useState(0);
  const [fcFlipped, setFcFlipped] = useState(false);
  const [fcShuffleSeed, setFcShuffleSeed] = useState(0);

  // --- TAB 3: DMAIC PROJECT WORKBOOK STATE ---
  const [workbookDraft, setWorkbookDraft] = useState(() => ({
    projectTitle: studyData.projectWorkbook?.projectTitle || '',
    businessCase: studyData.projectWorkbook?.businessCase || '',
    ctqMetric: studyData.projectWorkbook?.ctqMetric || '',
    specLimits: studyData.projectWorkbook?.specLimits || '',
    baselinePerf: studyData.projectWorkbook?.baselinePerf || '',
    targetSavings: studyData.projectWorkbook?.targetSavings || '',
    stakeholders: studyData.projectWorkbook?.stakeholders || ''
  }));
  const [workbookSavedToast, setWorkbookSavedToast] = useState(false);

  const allLessons = useMemo(
    () => curriculum.modules.flatMap(m => m.subtopics.flatMap(s => s.lessons)),
    [curriculum]
  );

  // Chỉ tính các bài có câu hỏi trắc nghiệm (loại trừ Playbook biểu mẫu 0 câu quiz)
  const examLessons = useMemo(
    () => allLessons.filter(les => les.lessonType !== 'playbook' && (les.quizCount > 0 || les.lessonType === 'review')),
    [allLessons]
  );

  const filteredLessons = useMemo(() => {
    return examLessons.filter(les => {
      const matchesMod = selectedModule === 'all' || les.moduleName.startsWith(selectedModule);
      const quizRecord = studyData.quizScores ? studyData.quizScores[les.id] : null;

      let matchesStatus = true;
      if (statusFilter === 'unsubmitted') matchesStatus = !quizRecord;
      if (statusFilter === 'passed') matchesStatus = quizRecord && quizRecord.percentage >= 80;
      if (statusFilter === 'review') matchesStatus = quizRecord && quizRecord.percentage < 80;

      const q = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !q ||
        les.cleanTitle.toLowerCase().includes(q) ||
        (les.titleEn && les.titleEn.toLowerCase().includes(q));
      return matchesMod && matchesStatus && matchesSearch;
    });
  }, [examLessons, selectedModule, statusFilter, searchTerm, studyData.quizScores]);

  // Thống kê KPI trên tập examLessons chuẩn xác
  const examScores = examLessons
    .map(l => (studyData.quizScores ? studyData.quizScores[l.id] : null))
    .filter(Boolean);
  const totalSubmitted = examScores.length;
  const passedCount = examScores.filter(q => (q.percentage || 0) >= 80).length;
  const reviewCount = examScores.filter(q => (q.percentage || 0) < 80).length;
  const unsubmittedCount = Math.max(0, examLessons.length - totalSubmitted);
  const avgScore =
    totalSubmitted > 0
      ? Math.round(examScores.reduce((acc, q) => acc + (q.percentage || 0), 0) / totalSubmitted)
      : 0;

  // Flashcards Deck Logic
  const masteryMap = studyData.flashcardMastery || {};
  const allCards = flashcardsData?.cards || [];
  const masteredCardsCount = Object.values(masteryMap).filter(m => m?.status === 'mastered').length;

  const activeDeck = useMemo(() => {
    let list = allCards.filter(c => {
      if (fcModule !== 'all' && c.moduleCode !== fcModule) return false;
      const m = masteryMap[c.id]?.status;
      if (fcStatusFilter === 'due') return m !== 'mastered';
      if (fcStatusFilter === 'mastered') return m === 'mastered';
      return true;
    });
    if (fcShuffleSeed > 0) {
      list = [...list];
      let s = fcShuffleSeed;
      for (let i = list.length - 1; i > 0; i--) {
        s = (s * 1664525 + 1013904223) % 4294967296;
        const j = s % (i + 1);
        [list[i], list[j]] = [list[j], list[i]];
      }
    }
    return list;
  }, [allCards, fcModule, fcStatusFilter, masteryMap, fcShuffleSeed]);

  const currentCard = activeDeck.length > 0 ? activeDeck[fcIndex % activeDeck.length] : null;

  const handleGradeCard = (status) => {
    if (!currentCard) return;
    if (onRecordFlashcard) {
      onRecordFlashcard(currentCard.id, status);
    }
    setFcFlipped(false);
    // Nếu thẻ đang ở chế độ 'due' và đánh dấu 'mastered', mảng tự rút ngắn nên giữ nguyên index hợp lệ
    if (!(fcStatusFilter === 'due' && status === 'mastered')) {
      setFcIndex(prev => (prev + 1) % Math.max(1, activeDeck.length));
    }
  };

  const handleWorkbookField = (field, val) => {
    const next = { ...workbookDraft, [field]: val };
    setWorkbookDraft(next);
    if (onSaveWorkbook) onSaveWorkbook(next);
  };

  const handleExportCharterMarkdown = () => {
    const md = `# PROJECT CHARTER — LEAN SIX SIGMA BLACK BELT (SSMI STANDARD)
Ngày xuất hồ sơ: ${new Date().toLocaleDateString('vi-VN')}

## 1. Tên Dự Án (Project Title)
${workbookDraft.projectTitle || '(Chưa cập nhật)'}

## 2. Nguồn Kích Thích & Bài Toán Kinh Doanh (Business Case & Stimulus)
${workbookDraft.businessCase || '(Chưa cập nhật)'}

## 3. Chỉ Số Trọng Yếu Chất Lượng & Phương Trình Y = f(X) (Primary CTQ)
${workbookDraft.ctqMetric || '(Chưa cập nhật)'}

## 4. Giới Hạn Dung Sai Kỹ Thuật (USL / LSL / Target — Unilateral hay Bilateral)
${workbookDraft.specLimits || '(Chưa cập nhật)'}

## 5. Năng Lực Quy Trình Hiện Tại (Baseline DPU, DPMO, RTY, Z_ST / Cpk)
${workbookDraft.baselinePerf || '(Chưa cập nhật)'}

## 6. Mục Tiêu Tài Chính Đã Thống Nhất Kế Toán (Audited Hard Savings & COPQ Target)
${workbookDraft.targetSavings || '(Chưa cập nhật)'}

## 7. Hội Đồng Phê Duyệt & Nghiệm Thu Kép (Champion • Process Owner • Finance Sign-off)
${workbookDraft.stakeholders || '(Chưa cập nhật)'}
`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DMAIC_Project_Charter_${new Date().toISOString().split('T')[0]}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="content-scrollable">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px', marginBottom: '22px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span className="brand-badge">Kiểm Định Năng Lực &amp; Chuyển Hóa Thực Chiến</span>
          </div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: '800', color: 'var(--text-primary)' }}>
            Đấu Trường Luyện Đề &amp; Thực Chiến Black Belt
          </h1>
          <p style={{ color: 'var(--emerald-mint)', fontSize: '0.92rem' }}>
            Hệ thống kiểm định đa tầng (Đảo đáp án chống học vẹt), Ôn tập phản xạ {allCards.length} Flashcards &amp; Hồ sơ dự án DMAIC thực tế.
          </p>
        </div>

        {/* 3 Sub-mode Switcher */}
        <div style={{
          display: 'flex',
          gap: '6px',
          background: 'var(--bg-card)',
          padding: '5px',
          borderRadius: '12px',
          border: '1px solid var(--border-color)',
          flexWrap: 'wrap'
        }}>
          <button
            className={`btn ${arenaTab === 'exams' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setArenaTab('exams')}
            style={{ fontSize: '0.82rem', padding: '7px 14px', border: arenaTab === 'exams' ? 'none' : undefined }}
          >
            <Sparkles size={15} /> Đề Thi Tình Huống ({examLessons.length})
          </button>
          <button
            className={`btn ${arenaTab === 'flashcards' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setArenaTab('flashcards')}
            style={{ fontSize: '0.82rem', padding: '7px 14px', border: arenaTab === 'flashcards' ? 'none' : undefined }}
          >
            <Layers size={15} /> Ôn Phản Xạ Flashcards ({masteredCardsCount}/{allCards.length})
          </button>
          <button
            className={`btn ${arenaTab === 'workbook' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setArenaTab('workbook')}
            style={{ fontSize: '0.82rem', padding: '7px 14px', border: arenaTab === 'workbook' ? 'none' : undefined }}
          >
            <Briefcase size={15} /> Hồ Sơ Dự Án DMAIC
          </button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* TAB 1: SCENARIO EXAMS                                     */}
      {/* ========================================================= */}
      {arenaTab === 'exams' && (
        <>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '14px',
            marginBottom: '24px'
          }}>
            <div
              onClick={() => setStatusFilter(statusFilter === 'unsubmitted' ? 'all' : 'unsubmitted')}
              style={{
                background: 'var(--bg-card)',
                border: `1px solid ${statusFilter === 'unsubmitted' ? '#f59e0b' : 'rgba(245, 158, 11, 0.4)'}`,
                padding: '16px 20px',
                borderRadius: '12px',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: '#fbbf24', fontWeight: '700', marginBottom: '4px' }}>
                <Clock size={14} /> CHƯA NỘP BÀI
              </div>
              <div style={{ fontSize: '1.6rem', fontWeight: '800', color: '#f59e0b' }}>
                {unsubmittedCount} <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>đề thi</span>
              </div>
            </div>

            <div
              onClick={() => setStatusFilter(statusFilter === 'passed' ? 'all' : 'passed')}
              style={{
                background: 'var(--bg-card)',
                border: `1px solid ${statusFilter === 'passed' ? 'var(--emerald-vibrant)' : 'rgba(16, 185, 129, 0.4)'}`,
                padding: '16px 20px',
                borderRadius: '12px',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: 'var(--emerald-mint)', fontWeight: '700', marginBottom: '4px' }}>
                <CheckCircle2 size={14} /> HOÀN THÀNH (&ge; 80%)
              </div>
              <div style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--emerald-vibrant)' }}>
                {passedCount} <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>đề đạt chuẩn</span>
              </div>
            </div>

            <div
              onClick={() => setStatusFilter(statusFilter === 'review' ? 'all' : 'review')}
              style={{
                background: 'var(--bg-card)',
                border: `1px solid ${statusFilter === 'review' ? '#ef4444' : 'rgba(239, 68, 68, 0.4)'}`,
                padding: '16px 20px',
                borderRadius: '12px',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: '#fca5a5', fontWeight: '700', marginBottom: '4px' }}>
                <AlertCircle size={14} /> CẦN ÔN LẠI (&lt; 80%)
              </div>
              <div style={{ fontSize: '1.6rem', fontWeight: '800', color: '#ef4444' }}>
                {reviewCount} <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>đề cần ôn</span>
              </div>
            </div>

            <div style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              padding: '16px 20px',
              borderRadius: '12px'
            }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                ĐIỂM TRUNG BÌNH TÍCH LŨY
              </div>
              <div style={{ fontSize: '1.6rem', fontWeight: '800', color: avgScore >= 80 ? 'var(--emerald-vibrant)' : (totalSubmitted === 0 ? 'var(--text-secondary)' : '#f59e0b') }}>
                {totalSubmitted > 0 ? `${avgScore}%` : '---'}
              </div>
            </div>
          </div>

          {/* Dynamic Filter Bar across ALL Modules */}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-card)',
            padding: '14px 20px',
            borderRadius: '12px',
            border: '1px solid var(--border-color)',
            marginBottom: '24px'
          }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                className={`btn ${selectedModule === 'all' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setSelectedModule('all')}
                style={{ fontSize: '0.8rem', padding: '6px 12px' }}
              >
                Tất Cả {curriculum.totalModules} Phân Hệ
              </button>

              {curriculum.modules.map(mod => {
                const code = mod.name.substring(0, 2);
                const shortName = mod.cleanName.split(' ')[0];
                return (
                  <button
                    key={mod.id}
                    className={`btn ${selectedModule === code ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setSelectedModule(code)}
                    style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                    title={mod.name}
                  >
                    {code}. {shortName}
                  </button>
                );
              })}

              <div style={{ width: '1px', height: '24px', background: 'var(--border-color)', margin: '0 4px' }} />

              <button
                className="btn"
                onClick={() => setStatusFilter(statusFilter === 'passed' ? 'all' : 'passed')}
                style={{
                  fontSize: '0.78rem',
                  padding: '6px 11px',
                  background: statusFilter === 'passed' ? 'var(--emerald-vibrant)' : 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid var(--emerald-vibrant)',
                  color: statusFilter === 'passed' ? '#ffffff' : 'var(--emerald-mint)',
                  fontWeight: '700'
                }}
              >
                ✅ Hoàn thành ({passedCount})
              </button>
              <button
                className="btn"
                onClick={() => setStatusFilter(statusFilter === 'review' ? 'all' : 'review')}
                style={{
                  fontSize: '0.78rem',
                  padding: '6px 11px',
                  background: statusFilter === 'review' ? '#ef4444' : 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid #ef4444',
                  color: statusFilter === 'review' ? '#ffffff' : '#fca5a5',
                  fontWeight: '700'
                }}
              >
                ⚠️ Cần ôn ({reviewCount})
              </button>
              <button
                className="btn"
                onClick={() => setStatusFilter(statusFilter === 'unsubmitted' ? 'all' : 'unsubmitted')}
                style={{
                  fontSize: '0.78rem',
                  padding: '6px 11px',
                  background: statusFilter === 'unsubmitted' ? '#f59e0b' : 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.5)',
                  color: statusFilter === 'unsubmitted' ? '#ffffff' : '#fbbf24',
                  fontWeight: '700'
                }}
              >
                ⏳ Chưa nộp ({unsubmittedCount})
              </button>
            </div>

            <div style={{ position: 'relative', minWidth: '210px' }}>
              <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--emerald-mint)' }} />
              <input
                type="text"
                placeholder="Lọc bài kiểm tra..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: '100%',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  padding: '8px 12px 8px 34px',
                  borderRadius: '8px',
                  fontSize: '0.84rem',
                  outline: 'none'
                }}
              />
            </div>
          </div>

          {/* Grid of Quizzes */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '16px' }}>
            {filteredLessons.map(les => {
              const quizRecord = studyData.quizScores ? studyData.quizScores[les.id] : null;
              const cleanTitleDecoded = (les.cleanTitle || '')
                .replace(/&amp;/g, '&')
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>');

              const isPassed = quizRecord && quizRecord.percentage >= 80;
              const isReview = quizRecord && quizRecord.percentage < 80;
              const isUnsubmitted = !quizRecord;
              const isComprehensiveExam = les.lessonType === 'review';

              return (
                <div
                  key={les.id}
                  className="arena-card"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    transition: 'all 0.2s',
                    cursor: 'pointer',
                    borderColor: isPassed
                      ? 'rgba(16, 185, 129, 0.5)'
                      : (isReview ? 'rgba(239, 68, 68, 0.5)' : (isComprehensiveExam ? 'rgba(245, 158, 11, 0.65)' : 'rgba(245, 158, 11, 0.25)'))
                  }}
                  onClick={() => onSelectLesson(les)}
                  onMouseEnter={(e) => e.currentTarget.style.borderColor = isPassed ? 'var(--emerald-vibrant)' : (isReview ? '#ef4444' : '#f59e0b')}
                  onMouseLeave={(e) => e.currentTarget.style.borderColor = isPassed ? 'rgba(16, 185, 129, 0.5)' : (isReview ? 'rgba(239, 68, 68, 0.5)' : (isComprehensiveExam ? 'rgba(245, 158, 11, 0.65)' : 'rgba(245, 158, 11, 0.25)'))}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', gap: '6px' }}>
                      <span style={{ fontSize: '0.74rem', color: isComprehensiveExam ? '#fde047' : 'var(--emerald-mint)', fontWeight: '700' }}>
                        {isComprehensiveExam ? `🏆 ${les.moduleName}` : les.subtopicName}
                      </span>

                      {isPassed && (
                        <span style={{
                          fontSize: '0.75rem',
                          fontWeight: '800',
                          padding: '3px 9px',
                          borderRadius: '6px',
                          background: 'rgba(16, 185, 129, 0.18)',
                          border: '1px solid var(--emerald-vibrant)',
                          color: 'var(--emerald-mint)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          flexShrink: 0
                        }}>
                          <CheckCircle2 size={13} color="var(--emerald-vibrant)" />
                          Hoàn thành ({quizRecord.percentage}%)
                        </span>
                      )}

                      {isReview && (
                        <span style={{
                          fontSize: '0.75rem',
                          fontWeight: '800',
                          padding: '3px 9px',
                          borderRadius: '6px',
                          background: 'rgba(239, 68, 68, 0.15)',
                          border: '1px solid #ef4444',
                          color: '#fca5a5',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          flexShrink: 0
                        }}>
                          <AlertCircle size={13} color="#f87171" />
                          Cần ôn lại ({quizRecord.percentage}%)
                        </span>
                      )}

                      {isUnsubmitted && (
                        <span style={{
                          fontSize: '0.75rem',
                          fontWeight: '700',
                          padding: '3px 9px',
                          borderRadius: '6px',
                          background: 'rgba(245, 158, 11, 0.15)',
                          border: '1px solid rgba(245, 158, 11, 0.5)',
                          color: '#fbbf24',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          flexShrink: 0
                        }}>
                          <Clock size={12} color="#fbbf24" />
                          Chưa nộp bài
                        </span>
                      )}
                    </div>

                    <h3 style={{ fontSize: '0.98rem', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '8px', lineHeight: '1.4' }}>
                      {cleanTitleDecoded}
                    </h3>

                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: '1.5', maxHeight: '40px', overflow: 'hidden' }}>
                      {les.titleEn || les.description || 'Bài học tình huống thực chiến chuẩn SSMI MindPro.'}
                    </p>
                  </div>

                  <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ fontSize: '0.78rem', color: isComprehensiveExam ? '#fde047' : 'var(--emerald-mint)', fontWeight: isComprehensiveExam ? '700' : '500' }}>
                      {les.quizCount} câu kiểm định
                    </span>

                    <button
                      className="btn btn-outline"
                      style={{
                        fontSize: '0.78rem',
                        padding: '6px 14px',
                        borderColor: isPassed ? 'rgba(16, 185, 129, 0.4)' : (isReview ? 'rgba(239, 68, 68, 0.4)' : 'var(--border-color)')
                      }}
                    >
                      <PlayCircle size={14} /> {isUnsubmitted ? 'Vào Làm Đề' : (isPassed ? 'Xem Lại / Thi Lại' : 'Ôn Luyện Lại')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ========================================================= */}
      {/* TAB 2: SPACED REPETITION FLASHCARDS                       */}
      {/* ========================================================= */}
      {arenaTab === 'flashcards' && (
        <div>
          {/* Filter Controls */}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '10px',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-card)',
            padding: '14px 20px',
            borderRadius: '12px',
            border: '1px solid var(--border-color)',
            marginBottom: '24px'
          }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                className={`btn ${fcModule === 'all' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => { setFcModule('all'); setFcIndex(0); setFcFlipped(false); }}
                style={{ fontSize: '0.8rem', padding: '6px 12px' }}
              >
                Tất Cả Phân Hệ
              </button>
              {curriculum.modules.map(mod => {
                const code = mod.name.substring(0, 2);
                return (
                  <button
                    key={mod.id}
                    className={`btn ${fcModule === code ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => { setFcModule(code); setFcIndex(0); setFcFlipped(false); }}
                    style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                  >
                    {code}. {mod.cleanName.split(' ')[0]}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                className={`btn ${fcStatusFilter === 'due' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => { setFcStatusFilter('due'); setFcIndex(0); setFcFlipped(false); }}
                style={{ fontSize: '0.78rem', padding: '6px 12px' }}
              >
                🔥 Cần Ôn Tập ({allCards.length - masteredCardsCount})
              </button>
              <button
                className={`btn ${fcStatusFilter === 'mastered' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => { setFcStatusFilter('mastered'); setFcIndex(0); setFcFlipped(false); }}
                style={{ fontSize: '0.78rem', padding: '6px 12px' }}
              >
                ✅ Đã Thuộc ({masteredCardsCount})
              </button>
              <button
                className={`btn ${fcStatusFilter === 'all' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => { setFcStatusFilter('all'); setFcIndex(0); setFcFlipped(false); }}
                style={{ fontSize: '0.78rem', padding: '6px 12px' }}
              >
                Tất Cả ({allCards.length})
              </button>
              <button
                className="btn btn-outline"
                onClick={() => { setFcShuffleSeed(Date.now()); setFcIndex(0); setFcFlipped(false); }}
                style={{ fontSize: '0.78rem', padding: '6px 12px' }}
                title="Xáo trộn bộ thẻ ngẫu nhiên"
              >
                <Shuffle size={14} /> Trộn Ngẫu Nhiên
              </button>
            </div>
          </div>

          {!currentCard ? (
            <div style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-highlight)',
              borderRadius: '16px',
              padding: '48px 24px',
              textAlign: 'center'
            }}>
              <Award size={44} color="var(--emerald-vibrant)" style={{ marginBottom: '12px' }} />
              <h3 style={{ fontSize: '1.3rem', fontWeight: '800', marginBottom: '8px' }}>
                Bạn đã hoàn thành toàn bộ thẻ trong bộ lọc này!
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
                Chuyển sang bộ lọc "Tất Cả" hoặc chọn Phân hệ khác để tiếp tục rèn phản xạ thuật ngữ Master Black Belt.
              </p>
            </div>
          ) : (
            <div style={{ maxWidth: '760px', margin: '0 auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', fontSize: '0.84rem', color: 'var(--emerald-mint)' }}>
                <span>
                  {currentCard.moduleName} &bull; {currentCard.subtopicName}
                </span>
                <strong>
                  Thẻ {(fcIndex % activeDeck.length) + 1} / {activeDeck.length}
                </strong>
              </div>

              {/* Interactive Flip Card */}
              <div
                onClick={() => setFcFlipped(!fcFlipped)}
                style={{
                  minHeight: '290px',
                  background: fcFlipped
                    ? 'linear-gradient(145deg, #064e3b 0%, #022c22 100%)'
                    : 'linear-gradient(145deg, var(--bg-card) 0%, var(--bg-surface) 100%)',
                  border: `2px solid ${fcFlipped ? '#34d399' : 'var(--border-highlight)'}`,
                  borderRadius: '18px',
                  padding: '36px 32px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: 'var(--shadow-md)',
                  transition: 'all 0.25s ease'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="brand-badge">
                    {fcFlipped ? 'ĐÁP ÁN & BẢN CHẤT MASTER BLACK BELT' : 'THUẬT NGỮ / CÂU HỎI PHẢN XẠ'}
                  </span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <RotateCw size={13} /> Bấm vào thẻ để lật
                  </span>
                </div>

                <div style={{
                  margin: '28px 0',
                  fontSize: fcFlipped ? '1.08rem' : '1.42rem',
                  fontWeight: fcFlipped ? '600' : '800',
                  color: '#ffffff',
                  textAlign: 'center',
                  lineHeight: '1.6'
                }}>
                  {fcFlipped ? currentCard.back : currentCard.front}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: 'var(--emerald-mint)', borderTop: '1px dashed rgba(110,231,183,0.25)', paddingTop: '12px' }}>
                  <span>Nguồn: {currentCard.lessonTitle}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      const targetLes = allLessons.find(l => l.id === currentCard.lessonId);
                      if (targetLes) onSelectLesson(targetLes);
                    }}
                    style={{
                      background: 'transparent',
                      border: '1px solid rgba(110,231,183,0.4)',
                      color: 'var(--emerald-mint)',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <BookOpen size={12} /> Mở Bài Học Gốc
                  </button>
                </div>
              </div>

              {/* Spaced Repetition Grading Buttons */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '12px',
                marginTop: '18px'
              }}>
                <button
                  onClick={() => handleGradeCard('again')}
                  style={{
                    background: 'rgba(239, 68, 68, 0.14)',
                    border: '1px solid #ef4444',
                    color: '#fca5a5',
                    padding: '12px',
                    borderRadius: '10px',
                    fontWeight: '700',
                    fontSize: '0.86rem',
                    cursor: 'pointer'
                  }}
                >
                  🔴 Chưa Nhớ (Hỏi Lại Sớm)
                </button>
                <button
                  onClick={() => handleGradeCard('learning')}
                  style={{
                    background: 'rgba(245, 158, 11, 0.14)',
                    border: '1px solid #f59e0b',
                    color: '#fde68a',
                    padding: '12px',
                    borderRadius: '10px',
                    fontWeight: '700',
                    fontSize: '0.86rem',
                    cursor: 'pointer'
                  }}
                >
                  🟡 Nhớ Mang Máng (Đang Học)
                </button>
                <button
                  onClick={() => handleGradeCard('mastered')}
                  style={{
                    background: 'rgba(16, 185, 129, 0.2)',
                    border: '1px solid var(--emerald-vibrant)',
                    color: 'var(--emerald-mint)',
                    padding: '12px',
                    borderRadius: '10px',
                    fontWeight: '800',
                    fontSize: '0.86rem',
                    cursor: 'pointer'
                  }}
                >
                  🟢 Đã Thuộc Lòng (Mastered)
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: CAPSTONE DMAIC PROJECT WORKBOOK                    */}
      {/* ========================================================= */}
      {arenaTab === 'workbook' && (
        <div style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-highlight)',
          borderRadius: '16px',
          padding: '28px 32px',
          maxWidth: '940px'
        }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
            <div>
              <h2 style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)' }}>
                📋 Hồ Sơ Dự Án Thực Chiến Xuyên Suốt (My DMAIC Project Charter)
              </h2>
              <p style={{ fontSize: '0.86rem', color: 'var(--emerald-mint)' }}>
                Một Black Belt thực thụ không chỉ đọc lý thuyết — hãy gắn ngay kiến thức từng Phân hệ vào 1 dự án cải tiến thực tế tại doanh nghiệp của bạn (tự động lưu Cloud).
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="btn btn-primary"
                onClick={() => {
                  setWorkbookSavedToast(true);
                  setTimeout(() => setWorkbookSavedToast(false), 2000);
                }}
                style={{ fontSize: '0.82rem', padding: '8px 14px' }}
              >
                <Check size={15} /> {workbookSavedToast ? 'Đã Lưu Lên Cloud!' : 'Đã Tự Động Lưu'}
              </button>
              <button
                className="btn btn-outline"
                onClick={handleExportCharterMarkdown}
                style={{ fontSize: '0.82rem', padding: '8px 14px' }}
              >
                <Download size={15} /> Xuất Bản Charter (.md)
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gap: '16px' }}>
            {[
              {
                key: 'projectTitle',
                label: '1. Tên Dự Án Cải Tiến SMART (Project Title):',
                placeholder: 'VD: Giảm tỷ lệ phế phẩm hàn bo mạch chủ Line SMT #2 từ 4,200 DPMO xuống < 800 DPMO trong Quý 4'
              },
              {
                key: 'businessCase',
                label: '2. Nguồn Kích Thích VOC / Mục Tiêu Công Ty & Nỗi Đau Tài Chính (Business Case):',
                placeholder: 'VD: Khiếu nại khách hàng tăng 18%, chi phí sửa hàng (Hidden Factory) và bảo hành đang tiêu tốn 145,000 USD/năm...'
              },
              {
                key: 'ctqMetric',
                label: '3. Chỉ Số CTQ Y & Các Biến Đầu Vào Nghi Ngờ Y = f(X1, X2...):',
                placeholder: 'VD: Y = Độ bền mối hàn / Tỷ lệ khuyết tật hàn (DPU); Các X tiềm năng: Nhiệt độ lò Reflow, Độ nhớt kem thiếc, Lực gạt Stencil...'
              },
              {
                key: 'specLimits',
                label: '4. Giới Hạn Dung Sai Khách Hàng (USL / LSL / Target — 1 phía hay 2 phía):',
                placeholder: 'VD: Lực kéo đứt mối hàn LSL >= 25 N (Unilateral 1 phía); Độ dày kem thiếc 120 +/- 15 micron (Bilateral 2 phía)...'
              },
              {
                key: 'baselinePerf',
                label: '5. Số Liệu Baseline Thực Trạng & Kiểm Định Hệ Thống Đo (MSA, DPU, RTY, Z_ST / Cpk):',
                placeholder: 'VD: Gage R&R = 8.4% (<10% Đạt); TOP = 48 mối hàn/mạch; DPU = 0.095 -> RTY = e^(-0.095) = 90.94%; Cpk hiện tại = 0.82...'
              },
              {
                key: 'targetSavings',
                label: '6. Cam Kết Lợi Ích Tài Chính Đã Chốt Công Thức Với Kế Toán (Audited Hard Savings):',
                placeholder: 'VD: Tiết kiệm trực tiếp 110,000 USD/năm chi phí phôi hủy + Giải phóng 18% công suất máy tránh đầu tư thêm 1 máy kiểm AOI (CapEx Avoidance)...'
              },
              {
                key: 'stakeholders',
                label: '7. Hội Đồng Quản Trị & Nghiệm Thu Kép (Champion • Process Owner • Finance Controller):',
                placeholder: 'VD: Champion: GĐ Nhà máy | Process Owner: Trưởng bộ phận SMT | Kiểm toán Hard Savings: Kế toán trưởng giá thành...'
              }
            ].map(item => (
              <div key={item.key}>
                <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '700', color: 'var(--emerald-mint)', marginBottom: '6px' }}>
                  {item.label}
                </label>
                <textarea
                  rows={2}
                  value={workbookDraft[item.key]}
                  placeholder={item.placeholder}
                  onChange={(e) => handleWorkbookField(item.key, e.target.value)}
                  style={{
                    width: '100%',
                    background: 'var(--bg-main)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    fontSize: '0.88rem',
                    fontFamily: 'inherit',
                    lineHeight: '1.5',
                    outline: 'none',
                    resize: 'vertical'
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
