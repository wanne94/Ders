import { formatDaijaTitle } from './index';

// Predavač: profil daije, inače ime upisano na predavanju
// Svi predavači: profili iz `daijaIds` (ili `daija`), pa gosti bez profila; inače upisano ime
export const getLecturerName = (lecture) => {
  const profiles = (lecture?.daijaIds || []).filter((d) => d?.name);
  if (!profiles.length && lecture?.daija?.name) profiles.push(lecture.daija);
  const names = [
    ...profiles.map((d) => formatDaijaTitle(d.name, d.title)),
    ...(lecture?.customSpeakers || []).filter(Boolean)
  ];
  if (names.length) return names.join(', ');
  return lecture?.daijaName || lecture?.speaker || '';
};

export const getOrganizerName = (lecture) =>
  lecture?.organization || lecture?.organizationId?.name || '';

export const getOrganizationId = (lecture) =>
  lecture?.organizationId?._id || lecture?.organizationId || null;

export const filterDaijaIdsWithLectures = (lectures) => new Set(
  (lectures || []).flatMap((lecture) => [lecture?.daija, ...(lecture?.daijaIds || [])])
    .map((d) => d?._id || d).filter(Boolean)
);

// Ručno upisan naziv više ne pripada ranije vezanom udruženju
export const withOrganizationName = (form, organization) => ({ ...form, organization, organizationId: null });

// Uz profil daije upisano ime se nikad ne bi prikazalo
export const isLecturerNameEditable = (lecture) => !lecture?.daija;
