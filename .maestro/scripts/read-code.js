// Reads the newest 6-digit code sent to EMAIL from the local mail catcher (Mailpit, part of
// `npx supabase start`). Only ever talks to the local stack.
// Inputs (runScript env): EMAIL, SUBJECT (exact subject of the email to use), MAILPIT_URL.
// Result: output.code ('' if no matching email yet, so the flow's retry can try again).
var base = typeof MAILPIT_URL === 'undefined' ? 'http://127.0.0.1:54324' : MAILPIT_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) {
  throw new Error('read-code.js only reads the local mail catcher');
}
output.code = '';
var search = http.get(base + '/api/v1/search?query=' + encodeURIComponent('to:"' + EMAIL + '"'));
var messages = json(search.body).messages || [];
for (var i = 0; i < messages.length; i++) {
  // Newest first.
  if (messages[i].Subject !== SUBJECT) continue;
  var message = json(http.get(base + '/api/v1/message/' + messages[i].ID).body);
  var match = /\b(\d{6})\b/.exec(message.Text || '');
  if (match) {
    output.code = match[1];
    break;
  }
}
