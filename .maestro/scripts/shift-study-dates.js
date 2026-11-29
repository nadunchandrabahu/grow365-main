// Moves every local study date by DAYS (SPEC §11, task 3.3), so a flow can make time pass.
// `npm run e2e` serves this on 127.0.0.1 behind a random token (STUDY_DATES_URL) and moves the
// dates back when the run ends, even if the flow fails. Only ever the local database.
// Inputs (runScript env): DAYS (a whole number, e.g. -10, or 'reset' to move the dates back to
// where the run started), STUDY_DATES_URL (passed by npm run e2e).
if (
  typeof STUDY_DATES_URL === 'undefined' ||
  !/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]+$/.test(STUDY_DATES_URL)
) {
  throw new Error('No STUDY_DATES_URL: run the flows with `npm run e2e`');
}
var path = DAYS === 'reset' ? '/reset' : '/shift?days=' + encodeURIComponent(DAYS);
var response = http.post(STUDY_DATES_URL + path, { body: '' });
if (response.status !== 200) {
  throw new Error('Shifting the study dates failed (' + response.status + '): ' + response.body);
}
output.studyDateShift = json(response.body).net;
