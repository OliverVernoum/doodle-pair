// Just enough of the server for the app to open in the simulator.
const answers = { new_widget_key: 'key', is_paired: process.env.PAIRED === 'true', latest_drawing: { state: 'empty' } };
const user = { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', app_metadata: {}, user_metadata: {} };
const session = { access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 86400, user };
require('http')
  .createServer((request, response) => {
    const name = request.url.split('/').pop().split('?')[0];
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(name === 'signup' ? session : (answers[name] ?? null)));
  })
  .listen(8000);
