import AppLayout from '@/app/(app)/_layout';
import HomeScreen from '@/app/(app)/(tabs)/index';
import ModerationRoute from '@/app/(app)/moderation';
import StreakRoute from '@/app/(app)/streak/index';
import LongestStreakRoute from '@/app/(app)/streak/longest';
import ReportRoute from '@/app/(app)/report';
import AppearanceRoute from '@/app/(app)/profile/appearance';
import NotificationsRoute from '@/app/(app)/profile/notifications';
import ChangePasswordRoute from '@/app/(app)/profile/change-password';
import DeleteAccountRoute from '@/app/(app)/profile/delete-account';
import BlockedPeopleRoute from '@/app/(app)/profile/blocked';
import YourReportsRoute from '@/app/(app)/profile/reports';
import FinishSignUpRoute from '@/app/(app)/finish-sign-up';
import AccountClosedRoute from '@/app/(app)/account-closed';
import EditProfileRoute from '@/app/(app)/profile/edit';
import ProfileRoute from '@/app/(app)/(tabs)/profile';
import TabsLayout from '@/app/(app)/(tabs)/_layout';
import GroupsRoute from '@/app/(app)/(tabs)/groups';
import JournalRoute from '@/app/(app)/(tabs)/journal';
import GroupRoute from '@/app/(app)/groups/[id]';
import ComposeRoute from '@/app/(app)/groups/compose/[id]';
import EditGroupRoute from '@/app/(app)/groups/edit/[id]';
import GroupInfoRoute from '@/app/(app)/groups/info/[id]';
import GroupInviteRoute from '@/app/(app)/groups/invite/[id]';
import JoinGroupRoute from '@/app/(app)/groups/join/[id]';
import MemberRoute from '@/app/(app)/groups/member/[id]';
import GroupPasswordRoute from '@/app/(app)/groups/password/[id]';
import PostActionsRoute from '@/app/(app)/groups/post/[id]';
import NewGroupRoute from '@/app/(app)/groups/new';
import ScanInviteRoute from '@/app/(app)/groups/scan';
import VideoRoute from '@/app/(app)/video/[id]';
import JournalEntryRoute from '@/app/(app)/journal/[id]';
import JournalPracticeRoute from '@/app/(app)/journal/practice/[id]';
import StudyRoute from '@/app/(app)/study/[id]';
import StudyAboutRoute from '@/app/(app)/study/about/[id]';
import DidItRoute from '@/app/(app)/study/did-it/[id]';
import AuthLayout from '@/app/(auth)/_layout';
import ForgotPasswordRoute from '@/app/(auth)/forgot-password';
import ResetPasswordRoute from '@/app/(auth)/reset-password';
import SignInRoute from '@/app/(auth)/sign-in';
import SignUpRoute from '@/app/(auth)/sign-up';
import VerifyEmailRoute from '@/app/(auth)/verify-email';
import WelcomeRoute from '@/app/(auth)/welcome';
import LegalPageRoute from '@/app/legal/[page]';
import RootLayout from '@/app/_layout';

/** The app's route tree for `renderRouter` tests. Screens that need native views are stubbed. */
export const APP_ROUTES = {
  _layout: RootLayout,
  '(app)/_layout': AppLayout,
  '(app)/(tabs)/_layout': TabsLayout,
  '(app)/(tabs)/index': HomeScreen,
  '(app)/(tabs)/journal': JournalRoute,
  '(app)/journal/[id]': JournalEntryRoute,
  '(app)/journal/practice/[id]': JournalPracticeRoute,
  '(app)/(tabs)/groups': GroupsRoute,
  '(app)/groups/new': NewGroupRoute,
  '(app)/video/[id]': VideoRoute,
  '(app)/groups/[id]': GroupRoute,
  '(app)/groups/join/[id]': JoinGroupRoute,
  '(app)/groups/compose/[id]': ComposeRoute,
  '(app)/groups/info/[id]': GroupInfoRoute,
  '(app)/groups/invite/[id]': GroupInviteRoute,
  '(app)/groups/scan': ScanInviteRoute,
  '(app)/groups/edit/[id]': EditGroupRoute,
  '(app)/groups/password/[id]': GroupPasswordRoute,
  '(app)/groups/post/[id]': PostActionsRoute,
  '(app)/groups/member/[id]': MemberRoute,
  '(app)/report': ReportRoute,
  '(app)/finish-sign-up': FinishSignUpRoute,
  '(app)/account-closed': AccountClosedRoute,
  '(app)/moderation': ModerationRoute,
  '(app)/streak/index': StreakRoute,
  '(app)/streak/longest': LongestStreakRoute,
  '(app)/(tabs)/profile': ProfileRoute,
  '(app)/profile/edit': EditProfileRoute,
  '(app)/profile/appearance': AppearanceRoute,
  '(app)/profile/notifications': NotificationsRoute,
  '(app)/profile/change-password': ChangePasswordRoute,
  '(app)/profile/delete-account': DeleteAccountRoute,
  '(app)/profile/reports': YourReportsRoute,
  '(app)/profile/blocked': BlockedPeopleRoute,
  '(app)/study/[id]': StudyRoute,
  '(app)/study/about/[id]': StudyAboutRoute,
  '(app)/study/did-it/[id]': DidItRoute,
  '(auth)/_layout': AuthLayout,
  '(auth)/welcome': WelcomeRoute,
  '(auth)/sign-in': SignInRoute,
  '(auth)/sign-up': SignUpRoute,
  '(auth)/verify-email': VerifyEmailRoute,
  '(auth)/forgot-password': ForgotPasswordRoute,
  '(auth)/reset-password': ResetPasswordRoute,
  'legal/[page]': LegalPageRoute,
};
