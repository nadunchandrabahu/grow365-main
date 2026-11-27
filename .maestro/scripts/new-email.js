// Makes a unique local-only address for a sign-up flow, so runs never collide.
// Result: output.newEmail
output.newEmail = 'e2e.' + Date.now() + '@test.local';
