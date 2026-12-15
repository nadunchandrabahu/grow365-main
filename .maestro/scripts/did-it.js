// Someone else says "Did it" while the app is open, as if from their phone (Lou's updates' "Did
// its today", 2026-12-15): signs in to the local Supabase Auth API from the PC, finds that
// person's study for today (home_studies) and calls record_practice with no note and no groups,
// then reads practice_totals, so the flow can check the app's number moved live (Realtime) to
// the same total. Only ever talks to the local stack.
// Inputs (runScript env): SUPABASE_KEY (the local publishable key; `npm run e2e` passes it from
// .env as LOCAL_SUPABASE_KEY), EMAIL, PASSWORD (local seed values), SUPABASE_URL (optional).
// Output: output.didItsToday (the total for the sayer's today, as text).
var base = typeof SUPABASE_URL === 'undefined' ? 'http://127.0.0.1:54321' : SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) {
  throw new Error('did-it.js only talks to the local Supabase stack');
}
if (typeof SUPABASE_KEY === 'undefined' || !/^sb_publishable_/.test(SUPABASE_KEY)) {
  throw new Error('No local publishable key: run the flows with `npm run e2e` (it reads .env)');
}
if (!/@test\.local$/.test(EMAIL)) {
  throw new Error('did-it.js only signs in as local seed users');
}

var signIn = http.post(base + '/auth/v1/token?grant_type=password', {
  headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
if (signIn.status !== 200) throw new Error('Seed sign-in failed with ' + signIn.status);
var headers = {
  apikey: SUPABASE_KEY,
  Authorization: 'Bearer ' + json(signIn.body).access_token,
  'Content-Type': 'application/json',
};

var studies = http.post(base + '/rest/v1/rpc/home_studies', { headers: headers, body: '{}' });
if (studies.status !== 200) throw new Error('home_studies failed with ' + studies.status);
var today = json(studies.body).filter(function (s) {
  return s.relative_day === 0;
})[0];
if (!today) throw new Error('No study today for ' + EMAIL);

var said = http.post(base + '/rest/v1/rpc/record_practice', {
  headers: headers,
  body: JSON.stringify({ p_study_id: today.id, p_note: '', p_group_ids: [] }),
});
if (said.status !== 200) throw new Error('record_practice failed with ' + said.status);

var totals = http.post(base + '/rest/v1/rpc/practice_totals', { headers: headers, body: '{}' });
if (totals.status !== 200) throw new Error('practice_totals failed with ' + totals.status);
var mine = json(totals.body).filter(function (d) {
  return d.is_today;
})[0];
output.didItsToday = String(mine.total);
