import { useUserStore } from '@/store/userStore';
import { ageFromBirthDate } from '@/lib/age';

// Âge de l'utilisateur, recalculé avec la date du jour (à utiliser dans les calculs d'exercices, de calories…).
export function useAge(): number | null {
  const birthDate = useUserStore((s) => s.profile.birthDate);
  return ageFromBirthDate(birthDate);
}
