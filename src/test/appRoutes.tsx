import AppLayout from '@/app/(app)/_layout';
import HomeScreen from '@/app/(app)/index';
import ChangePasswordRoute from '@/app/(app)/profile/change-password';
import DeleteAccountRoute from '@/app/(app)/profile/delete-account';
import ProfileRoute from '@/app/(app)/profile/index';
import StudyRoute from '@/app/(app)/study/[id]';
import AuthLayout from '@/app/(auth)/_layout';
import ForgotPasswordRoute from '@/app/(auth)/forgot-password';
import ResetPasswordRoute from '@/app/(auth)/reset-password';
import SignInRoute from '@/app/(auth)/sign-in';
import SignUpRoute from '@/app/(auth)/sign-up';
import VerifyEmailRoute from '@/app/(auth)/verify-email';
import WelcomeRoute from '@/app/(auth)/welcome';
import RootLayout from '@/app/_layout';

/** The app's route tree for `renderRouter` tests. Screens that need native views are stubbed. */
export const APP_ROUTES = {
  _layout: RootLayout,
  '(app)/_layout': AppLayout,
  '(app)/index': HomeScreen,
  '(app)/spike-reader': () => null,
  '(app)/profile/index': ProfileRoute,
  '(app)/profile/change-password': ChangePasswordRoute,
  '(app)/profile/delete-account': DeleteAccountRoute,
  '(app)/study/[id]': StudyRoute,
  '(auth)/_layout': AuthLayout,
  '(auth)/welcome': WelcomeRoute,
  '(auth)/sign-in': SignInRoute,
  '(auth)/sign-up': SignUpRoute,
  '(auth)/verify-email': VerifyEmailRoute,
  '(auth)/forgot-password': ForgotPasswordRoute,
  '(auth)/reset-password': ResetPasswordRoute,
};
