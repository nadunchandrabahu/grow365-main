// A second sign-in for the same account, as if on another phone (task 1.4), straight against
// the local Supabase Auth API from the PC. Only ever talks to the local stack.
// Inputs (runScript env): ACTION ('start' or 'check'), SUPABASE_KEY (the local publishable key;
// `npm run e2e` passes it from .env as LOCAL_SUPABASE_KEY), SUPABASE_URL (optional).
//   start: EMAIL, PASSWORD → output.otherRefreshToken
//   check: REFRESH_TOKEN → output.otherSessionStatus (the HTTP status of a refresh attempt:
//          200 means that session still works, 400 means it was signed out). On 200 the refresh
//          token rotates, so output.otherRefreshToken is updated for the next check.
var base = typeof SUPABASE_URL === 'undefined' ? 'http://127.0.0.1:54321' : SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) {
  throw new Error('other-session.js only talks to the local Supabase stack');
}
if (typeof SUPABASE_KEY === 'undefined' || !/^sb_publishable_/.test(SUPABASE_KEY)) {
  throw new Error('No local publishable key: run the flows with `npm run e2e` (it reads .env)');
}
var headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };

if (ACTION === 'start') {
  var signIn = http.post(base + '/auth/v1/token?grant_type=password', {
    headers: headers,
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (signIn.status !== 200) throw new Error('Second sign-in failed with ' + signIn.status);
  output.otherRefreshToken = json(signIn.body).refresh_token;
} else if (ACTION === 'check') {
  var refresh = http.post(base + '/auth/v1/token?grant_type=refresh_token', {
    headers: headers,
    body: JSON.stringify({ refresh_token: REFRESH_TOKEN }),
  });
  output.otherSessionStatus = String(refresh.status);
  if (refresh.status === 200) output.otherRefreshToken = json(refresh.body).refresh_token;
} else {
  throw new Error('ACTION must be start or check');
}
