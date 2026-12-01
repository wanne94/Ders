import { formatDaijaTitle } from './index';

// Predavač: profil daije, inače ime upisano na predavanju
export const getLecturerName = (lecture) => {
  if (lecture?.daija?.name) return formatDaijaTitle(lecture.daija.name, lecture.daija.title);
  return lecture?.daijaName || lecture?.speaker || '';
};

export const getOrganizerName = (lecture) =>
  lecture?.organization || lecture?.organizationId?.name || '';

export const getOrganizationId = (lecture) =>
  lecture?.organizationId?._id || lecture?.organizationId || null;

export const filterDaijaIdsWithLectures = (lectures) => new Set(
  (lectures || []).map((lecture) => lecture?.daija?._id || lecture?.daija).filter(Boolean)
);

// Ručno upisan naziv više ne pripada ranije vezanom udruženju
export const withOrganizationName = (form, organization) => ({ ...form, organization, organizationId: null });

// Uz profil daije upisano ime se nikad ne bi prikazalo
export const isLecturerNameEditable = (lecture) => !lecture?.daija;
