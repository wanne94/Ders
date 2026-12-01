/**
 * Text for the lecture time: exact time, or the prayer-relative description
 */
export const formatLectureTime = (lecture) => {
  if (!lecture) return '';
  if (lecture.time) return lecture.time;
  if (!lecture.timeNote) return '';
  return lecture.prayerTime ? `${lecture.timeNote} (${lecture.prayerTime})` : lecture.timeNote;
};
