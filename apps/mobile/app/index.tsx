import { Redirect } from 'expo-router';
import { useSession } from '../src/store/session';

/** Decides where a launch lands: sign-in or sign-up, first-run setup, the family or pharmacy tabs. */
export default function Index() {
  const { hydrated, accessToken, user, onboarded, savedAccount } = useSession();
  if (!hydrated) return null;
  // A phone that has signed in before goes to sign-in; a new one starts at the account type.
  if (!accessToken || !user)
    return <Redirect href={savedAccount ? '/(auth)/sign-in' : '/(auth)/account-type'} />;
  if (!onboarded) return <Redirect href="/(auth)/permissions" />;
  if (user.role === 'PHARMACY_OWNER') return <Redirect href="/(pharmacy)/dashboard" />;
  return <Redirect href="/(tabs)" />;
}
