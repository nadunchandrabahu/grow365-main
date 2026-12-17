// A post written by another seed user while the app is open, as if from their phone (task 4.3):
// signs in to the local Supabase Auth API from the PC and calls create_group_post, so the flow
// can check the app shows it live (Realtime) without a refresh. Only ever talks to the local stack.
// Inputs (runScript env): SUPABASE_KEY (the local publishable key; `npm run e2e` passes it from
// .env as LOCAL_SUPABASE_KEY), EMAIL, PASSWORD (local seed values), GROUP_ID, BODY,
// KIND (optional: message, question or prayer; message when left out, 6.1i), PARENT_ID (optional:
// the post this one replies to, 6.1ap), SUPABASE_URL (optional). Output: output.groupPostId.
var base = typeof SUPABASE_URL === 'undefined' ? 'http://127.0.0.1:54321' : SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) {
  throw new Error('group-post.js only talks to the local Supabase stack');
}
if (typeof SUPABASE_KEY === 'undefined' || !/^sb_publishable_/.test(SUPABASE_KEY)) {
  throw new Error('No local publishable key: run the flows with `npm run e2e` (it reads .env)');
}
if (!/@test\.local$/.test(EMAIL)) {
  throw new Error('group-post.js only signs in as local seed users');
}

var signIn = http.post(base + '/auth/v1/token?grant_type=password', {
  headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
if (signIn.status !== 200) throw new Error('Seed sign-in failed with ' + signIn.status);
var token = json(signIn.body).access_token;

var post = http.post(base + '/rest/v1/rpc/create_group_post', {
  headers: {
    apikey: SUPABASE_KEY,
    Authorization: 'Bearer ' + token,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    p_group_id: GROUP_ID,
    p_kind: typeof KIND === 'undefined' ? 'message' : KIND,
    p_body: BODY,
    p_parent_id: typeof PARENT_ID === 'undefined' ? null : PARENT_ID,
  }),
});
if (post.status !== 200) throw new Error('create_group_post failed with ' + post.status);
output.groupPostId = json(post.body);
