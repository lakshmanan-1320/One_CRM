const masterDb = require('../src/infrastructure/masterDb');

async function check() {
  const { rows: agents } = await masterDb.query("SELECT * FROM tenant_call_agents");
  console.log('tenant_call_agents:', agents.map(a => ({
    agent_id: a.agent_id,
    user_id: a.user_id,
    tenant_id: a.tenant_id,
    agent_sid: a.agent_sid,
    agent_username: a.agent_username,
    has_token: !!a.refresh_token_encrypted,
    last_error: a.last_error
  })));

  const { rows: sessions } = await masterDb.query("SELECT * FROM call_agent_sessions");
  console.log('call_agent_sessions:', sessions);
}

check().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
