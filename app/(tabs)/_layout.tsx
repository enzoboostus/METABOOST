import React from 'react';
import { View } from 'react-native';
import { Tabs, Redirect } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { useUserStore } from '@/store/userStore';
import PremiumTabBar from '@/components/PremiumTabBar';

export default function TabsLayout() {
  const { isRestoring, supabaseUserId } = useUserStore(
    useShallow((s) => ({ isRestoring: s.isRestoring, supabaseUserId: s.supabaseUserId }))
  );

  // Vérification de la session en cours
  if (isRestoring) return <View style={{ flex: 1, backgroundColor: '#010613' }} />;
  // Pas de compte connecté : retour à l'accueil
  if (!supabaseUserId) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <PremiumTabBar {...props} />}
    >
      <Tabs.Screen name="index"       options={{ title: 'Dashboard'  }} />
      <Tabs.Screen name="programmes"  options={{ title: 'Programmes' }} />
      <Tabs.Screen name="activity"    options={{ title: 'Suivi'      }} />
      <Tabs.Screen name="nutrition"   options={{ title: 'Nutrition'  }} />
      <Tabs.Screen name="profile"     options={{ title: 'Profil'     }} />
    </Tabs>
  );
}
