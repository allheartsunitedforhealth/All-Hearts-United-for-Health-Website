import React, { useState } from 'react';
import { ArrowUpRight, BookOpen, Edit3, Plus, Trash2 } from 'lucide-react';
import type { CourseItem } from '../types';
import { sanitizeId } from '../utils/cardioDomain';

interface CoursesSectionProps {
  courses: CourseItem[];
  isAdmin: boolean;
  onSaveCourse: (course: Omit<CourseItem, 'updatedAt'>) => Promise<void>;
  onDeleteCourse: (courseId: string) => Promise<void>;
}

export const CoursesSection: React.FC<CoursesSectionProps> = ({
  courses,
  isAdmin,
  onSaveCourse,
  onDeleteCourse,
}) => {
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState('Foundational');
  const [duration, setDuration] = useState('45 min');
  const [externalUrl, setExternalUrl] = useState('');
  const [status, setStatus] = useState<'coming_soon' | 'published'>('coming_soon');
  const [saving, setSaving] = useState(false);

  const openNewCourse = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setLevel('Foundational');
    setDuration('45 min');
    setExternalUrl('');
    setStatus('coming_soon');
    setShowEditor(true);
  };

  const openEditCourse = (course: CourseItem) => {
    setEditingId(course.id);
    setTitle(course.title);
    setDescription(course.description);
    setLevel(course.level);
    setDuration(course.duration);
    setExternalUrl(course.externalUrl);
    setStatus(course.status);
    setShowEditor(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2 || description.trim().length < 4) return;
    setSaving(true);
    try {
      await onSaveCourse({
        id: editingId || sanitizeId('course'),
        title,
        description,
        level,
        duration: status === 'coming_soon' ? 'Coming soon' : duration,
        externalUrl,
        status,
        order: courses.length + 1,
      });
      setShowEditor(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      id="courses"
      className="scroll-mt-20 py-12 sm:py-20 bg-[#FFF9F6] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-widest text-[#801824] mb-2">
              05. Cardiovascular Curriculum &amp; Textbook
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716]">
              Heart Health Courses, Modules &amp; Textbook
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Structured learning pathways, our upcoming student-friendly textbook, and external course links for members. Modules currently in review will unlock as links are published.
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={openNewCourse}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#1D1716] text-white text-xs font-semibold rounded-lg hover:bg-[#362C2A] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Course Link</span>
            </button>
          )}
        </div>

        {/* Textbook Coming Soon Callout (Digestible for High School Students) */}
        <div
          data-testid="textbook-coming-soon"
          className="mb-8 bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6"
        >
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E514C]">
              <span className="font-semibold uppercase tracking-widest text-[#801824]">
                Student Textbook
              </span>
              <span aria-hidden="true">·</span>
              <span>High School Digestible Edition</span>
            </div>
            <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1D1716]">
              All Hearts United Cardiovascular Textbook — Coming Soon
            </h3>
            <p className="text-sm sm:text-base text-[#5E514C] leading-relaxed">
              We are authoring a clear, approachable cardiovascular health textbook crafted specifically so high school students can easily digest and interpret core cardiology concepts—covering heart anatomy, blood pressure, circulation, CPR readiness, and preventive care without dense medical jargon.
            </p>
          </div>
          <div className="shrink-0">
            <span className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FFF0E7] border border-[#F7B99B] rounded-lg text-xs font-mono font-semibold uppercase tracking-widest text-[#801824] whitespace-nowrap">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span>Coming Soon</span>
            </span>
          </div>
        </div>

        {showEditor && isAdmin && (
          <form
            onSubmit={handleSave}
            className="mb-10 bg-white border border-[#EBD8CE] rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                {editingId ? 'Edit Course' : 'Add Course or Coming Soon Slot'}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="text-xs text-[#5E514C] hover:text-[#1D1716]"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="course-title" className="block text-xs font-semibold mb-1">
                  Course Title
                </label>
                <input
                  id="course-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="course-url" className="block text-xs font-semibold mb-1">
                  Course Link (optional until published)
                </label>
                <input
                  id="course-url"
                  type="url"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="course-desc" className="block text-xs font-semibold mb-1">
                Course Description
              </label>
              <textarea
                id="course-desc"
                rows={2}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="course-level" className="block text-xs font-semibold mb-1">
                  Level
                </label>
                <input
                  id="course-level"
                  type="text"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="course-duration" className="block text-xs font-semibold mb-1">
                  Duration
                </label>
                <input
                  id="course-duration"
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="course-status" className="block text-xs font-semibold mb-1">
                  Status
                </label>
                <select
                  id="course-status"
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as 'coming_soon' | 'published')
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                >
                  <option value="coming_soon">Coming soon</option>
                  <option value="published">Published (Live link)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
            >
              {saving ? 'Saving...' : 'Save Course'}
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {courses.map((course) => {
            const isPublished =
              course.status === 'published' && course.externalUrl.trim().length > 0;
            return (
              <article
                key={course.id}
                className="bg-white border border-[#EBD8CE] rounded-2xl p-6 flex flex-col justify-between gap-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-3 text-xs text-[#5E514C] mb-3">
                    <span>
                      {course.level} <span aria-hidden="true">·</span>{' '}
                      {isPublished ? course.duration : 'Coming soon'}
                    </span>
                    {isAdmin && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCourse(course)}
                          aria-label={`Edit course ${course.title}`}
                          className="p-1 hover:text-[#801824]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCourse(course.id)}
                          aria-label={`Delete course ${course.title}`}
                          className="p-1 hover:text-[#801824]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <h3 className="font-serif text-xl font-semibold text-[#1D1716] mb-2">
                    {course.title}
                  </h3>
                  <p className="text-sm text-[#5E514C] leading-relaxed">
                    {course.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-[#EBD8CE] flex items-center justify-between">
                  {isPublished ? (
                    <a
                      href={course.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#801824] hover:underline underline-offset-4"
                    >
                      <span>Open Course</span>
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5E514C]">
                      <BookOpen className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                      <span>Coming soon</span>
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
