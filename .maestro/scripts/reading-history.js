// Gives this flow's fresh e2e account a reading history (6.1aj): a finished read of the study on
// each of DAYS before its today, so the streak pages show more than the one day a flow can read.
// `npm run e2e` serves this on 127.0.0.1 behind a random token (STUDY_DATES_URL); it only accepts
// e2e.<n>@test.local accounts and only ever touches the local database.
// Inputs (runScript env): EMAIL, DAYS (e.g. "-9,-8,-7,-2,-1"), STUDY_DATES_URL.
if (
  typeof STUDY_DATES_URL === 'undefined' ||
  !/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]+$/.test(STUDY_DATES_URL)
) {
  throw new Error('No STUDY_DATES_URL: run the flows with `npm run e2e`');
}
var response = http.post(
  STUDY_DATES_URL +
    '/history?email=' +
    encodeURIComponent(EMAIL) +
    '&days=' +
    encodeURIComponent(DAYS),
  { body: '' },
);
if (response.status !== 200) {
  throw new Error(
    'Giving the account a reading history failed (' + response.status + '): ' + response.body,
  );
}
