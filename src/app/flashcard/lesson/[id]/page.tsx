"use client";

import { useParams } from "next/navigation";
import { useLessons } from "@/hooks/useLessons";
import { useProgress } from "@/hooks/useProgress";
import { getCurriculumRepository } from "@/lib/repositories";
import FlashCardViewer from "@/components/FlashCardViewer";
import Link from "next/link";
import { useState, useEffect, useMemo } from "react";
import type { Vocabulary } from "@/types";

export default function FlashCardLessonPage() {
  const { id } = useParams<{ id: string }>();
  const { getLessonById: getCustomLessonById } = useLessons();
  const { progress } = useProgress();
  const [lesson, setLesson] = useState<any>(null);
  const [lessonSource, setLessonSource] = useState<"system" | "custom" | null>(null);
  const [loading, setLoading] = useState(true);

  const liveLearnedIds = useMemo(() => {
    const ids = new Set<string>();
    Object.entries(progress).forEach(([vocabId, p]) => {
      if (p?.learned) ids.add(vocabId);
    });
    return ids;
  }, [progress]);

  // Keep current review deck stable if user unmarks a card while reviewing,
  // while automatically adding newly synced/learned IDs and resetting on lesson change.
  const [sessionLearnedIds, setSessionLearnedIds] = useState<Set<string>>(
    () => new Set(liveLearnedIds)
  );

  useEffect(() => {
    setSessionLearnedIds(new Set(liveLearnedIds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    setSessionLearnedIds((prev) => {
      if (liveLearnedIds.size === 0) {
        return prev.size === 0 ? prev : new Set();
      }
      let hasNew = false;
      liveLearnedIds.forEach((vocabId) => {
        if (!prev.has(vocabId)) hasNew = true;
      });
      if (!hasNew) return prev;
      const next = new Set(prev);
      liveLearnedIds.forEach((vocabId) => next.add(vocabId));
      return next;
    });
  }, [liveLearnedIds]);

  useEffect(() => {
    async function loadLesson() {
      if (!id) return;
      setLoading(true);

      // 1. Try finding in custom user-uploaded lessons
      const customLesson = getCustomLessonById(id);
      if (customLesson) {
        setLesson(customLesson);
        setLessonSource("custom");
        setLoading(false);
        return;
      }

      // 2. Try finding in default system curriculums
      try {
        const repo = getCurriculumRepository();
        const systemLesson = await repo.getLessonById(id);
        if (systemLesson) {
          setLesson(systemLesson);
          setLessonSource("system");
        }
      } catch (err) {
        console.error("Error loading system lesson in flashcard viewer:", err);
      }
      setLoading(false);
    }
    loadLesson();
  }, [id, getCustomLessonById]);

  const allLessonVocab: Vocabulary[] = useMemo(
    () => (Array.isArray(lesson?.vocabulary) ? lesson.vocabulary : []),
    [lesson]
  );

  const learnedVocabulary = useMemo(
    () => allLessonVocab.filter((v) => sessionLearnedIds.has(v.id)),
    [allLessonVocab, sessionLearnedIds]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-64 text-[#C81E45] font-medium">
        Đang tải bài học...
      </div>
    );
  }

  if (!lesson) {
    return (
      <div className="flex flex-col items-center justify-center min-h-64 gap-4">
        <p className="text-gray-500">Không tìm thấy bài học hoặc chưa có dữ liệu.</p>
        <div className="flex gap-4">
          <Link href="/upload" className="text-[#C81E45] underline text-sm">
            Đến trang Upload
          </Link>
          <Link href="/curriculum" className="text-[#C81E45] underline text-sm">
            Xem Giáo trình
          </Link>
        </div>
      </div>
    );
  }

  const backLink =
    lessonSource === "custom"
      ? `/lessons/${encodeURIComponent(id)}`
      : `/curriculum/${encodeURIComponent(id)}`;

  return (
    <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 min-h-screen pb-28 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          href={backLink}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#FFF1F3] text-[#4B5563] hover:text-[#C81E45] border border-[#EAECEF] hover:border-[#FBD5DC] text-xs sm:text-sm font-semibold transition-colors"
        >
          <span>←</span>
          <span>Quay lại bài học: {lesson.name}</span>
        </Link>
      </div>

      {learnedVocabulary.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[280px] bg-white rounded-3xl border border-[#EAECEF] shadow-2xs p-8 text-center max-w-xl mx-auto gap-3">
          <div className="text-4xl">📭</div>
          <h3 className="font-bold text-[#111827] text-lg">
            Chưa có từ đã học trong bài này
          </h3>
          <p className="text-sm text-[#6B7280] leading-relaxed">
            Hãy học hoặc đánh dấu các từ đã thuộc trong bài{" "}
            <strong className="text-[#111827]">{lesson.name}</strong> trước khi ôn tập Flashcard.
          </p>
          <Link
            href={backLink}
            className="mt-2 px-5 py-2.5 bg-[#C81E45] hover:bg-[#A61738] text-white rounded-2xl font-bold text-xs shadow-sm transition-colors"
          >
            ← Quay lại bài học: {lesson.name}
          </Link>
        </div>
      ) : (
        <FlashCardViewer
          vocabulary={learnedVocabulary}
          distractorPool={allLessonVocab}
          title={lesson.name}
          sessionLabel={`Ôn lại từ đã học (${learnedVocabulary.length}/${allLessonVocab.length} từ)`}
          hideUnlearnedFilter={true}
          defaultShuffled={true}
        />
      )}
    </div>
  );
}
