// Turns this flow's fresh e2e account into a new Google, Apple or Facebook account that hasn't
// accepted the Terms (task 6.1): real social sign-ins can't reach the local stack, so the flow
// signs up with email, runs this, then signs in again. `npm run e2e` serves it on 127.0.0.1
// behind a random token (STUDY_DATES_URL); it only accepts e2e.<n>@test.local accounts and
// only ever touches the local database.
// Inputs (runScript env): EMAIL, PROVIDER (google, apple or facebook), STUDY_DATES_URL.
if (
  typeof STUDY_DATES_URL === 'undefined' ||
  !/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]+$/.test(STUDY_DATES_URL)
) {
  throw new Error('No STUDY_DATES_URL: run the flows with `npm run e2e`');
}
var response = http.post(
  STUDY_DATES_URL +
    '/social?email=' +
    encodeURIComponent(EMAIL) +
    '&provider=' +
    encodeURIComponent(PROVIDER),
  { body: '' },
);
if (response.status !== 200) {
  throw new Error('Making the account social failed (' + response.status + '): ' + response.body);
}
