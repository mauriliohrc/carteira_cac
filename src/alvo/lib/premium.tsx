// Shim do "premium" do na-mosca -> usa o premium do Carteira CAC.
// A feature portada importa `usePremium()` e usa { premium, abrirPaywall }.
import { useRouter } from 'expo-router';
import { useApp } from '@/estado/AppContext';

export function usePremium() {
  const { premium } = useApp();
  const router = useRouter();
  return {
    premium,
    abrirPaywall: () => router.push('/premium'),
  };
}
