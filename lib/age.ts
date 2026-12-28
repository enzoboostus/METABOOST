// L'âge n'est jamais enregistré comme une valeur figée : on garde la date de naissance
// et on recalcule l'âge avec la date du jour à chaque utilisation.

export function ageFromBirthDate(birthDate: string | null | undefined, today: Date = new Date()): number | null {
  if (!birthDate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const b = new Date(y, mo - 1, d);
  if (b.getFullYear() !== y || b.getMonth() !== mo - 1 || b.getDate() !== d) return null; // ex. 31 février
  let age = today.getFullYear() - y;
  const md = today.getMonth() - (mo - 1);
  if (md < 0 || (md === 0 && today.getDate() < d)) age--;
  return age >= 0 && age <= 120 ? age : null; // date future ou irréaliste : refusée
}

export type BirthDateStatus = 'empty' | 'incomplete' | 'invalid' | 'ok';

export function birthDatePartsStatus(d: string, m: string, y: string, today: Date = new Date()): BirthDateStatus {
  const filled = [d, m, y].filter((v) => !!v).length;
  if (filled === 0) return 'empty';
  if (filled < 3) return 'incomplete';
  return ageFromBirthDate(`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, today) === null ? 'invalid' : 'ok';
}

export function birthDateFromParts(d: string, m: string, y: string, today: Date = new Date()): string | null {
  if (birthDatePartsStatus(d, m, y, today) !== 'ok') return null;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}
